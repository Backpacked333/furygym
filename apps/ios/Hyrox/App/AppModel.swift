import Foundation
import HyroxCore
import Observation
import StoreKit
import Supabase
import SwiftUI

/// Session and account state shared by every screen.
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case loading
        case signedOut
        case signedIn
    }

    enum Tab: Hashable {
        case today, classes, train, progress, checkIn
    }

    /// Full-screen flows started from the welcome screen or from prompts inside the app.
    enum Flow: String, Identifiable {
        case joinGym, programs
        var id: String { rawValue }
    }

    /// Which root screen is showing.
    var tab: Tab = .today
    var flow: Flow?
    /// What is open in the two tabs a notification can lead to.
    var classesPath = NavigationPath()
    var progressPath = NavigationPath()
    /// Tapped before the account had loaded, or during a workout.
    private var waitingNotice: PushNotice?
    /// This phone's address with Apple, while it belongs to the signed-in athlete.
    private(set) var phoneToken: String?
    /// The latest try at telling the server so.
    private var registering: Task<Bool, Never>?
    /// How many notifications have been opened, to tell the latest from one still loading.
    private var opened = 0
    /// The classes they were booked into when last checked.
    private var bookedClasses: Set<UUID>?
    private var signingOut = false
    private var syncing: Task<Void, Never>?
    /// Set on the welcome screen so the right flow opens once the account exists.
    var intentAfterSignIn: Flow?

    let backend: Backend
    let drafts: FileDraftStore
    let health = Health()
    let whoop = Whoop()

    private(set) var phase: Phase = .loading
    private(set) var gym: Gym?
    private(set) var profile: Profile?
    private(set) var memberships: [Membership] = []
    private(set) var unsignedWaivers: [Waiver] = []
    private(set) var attendance = Attendance(visits: 0, visitsThisMonth: 0)
    private(set) var storefrontCountryCode: String?
    /// Set when the account data could not be loaded, so screens can offer a retry.
    private(set) var loadError: String?
    /// Bumped whenever something changed that other tabs should reload for (a booking, a log, a purchase).
    private(set) var revision = 0
    /// A web page shown in the in-app browser: Stripe Checkout or the billing portal.
    var browserPage: BrowserPage? { didSet { openWaitingNotice() } }
    /// A workout is being done or logged. It covers the screen, and leaving it is the athlete's choice.
    var isLogging = false { didSet { openWaitingNotice() } }
    /// Shown once after returning from a successful checkout.
    var purchaseNotice: String?

    init(config: AppConfig, options: SupabaseClientOptions = .init(auth: .init(emitLocalSessionAsInitialSession: true))) {
        backend = Backend(config: config, options: options)
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        drafts = FileDraftStore(directory: support.appendingPathComponent("LogDrafts", isDirectory: true))
        drafts.prune(olderThan: Date().addingTimeInterval(-30 * 86_400))
        if !drafts.all().contains(where: { $0.live != nil && $0.live?.finishedAt == nil }) { WorkoutAlerts.endAll() }
    }

    var timeZone: TimeZone { gym?.timeZone ?? .current }
    var today: DayDate { DayDate.today(in: timeZone) }
    var entitlements: Entitlements { Entitlements(memberships: memberships, today: today) }
    var milestone: Milestone { Milestone(visits: attendance.visits, every: gym?.milestoneVisits ?? 20) }
    var firstName: String? { profile?.fullName.split(separator: " ").first.map(String.init) }
    var initials: String {
        let parts = (profile?.fullName ?? "").split(separator: " ").prefix(2).compactMap { $0.first }
        return parts.isEmpty ? "?" : String(parts).uppercased()
    }
    var loadUnit: LoadUnit { profile?.loadUnit ?? .lb }
    var needsWaiver: Bool { !unsignedWaivers.isEmpty }

    var showsProgramPurchaseLink: Bool {
        PurchaseLinkPolicy.showsProgramPurchaseLink(storefrontCountryCode: storefrontCountryCode, gymAllows: gym?.iosProgramPurchaseLink ?? false)
    }

    /// Follows the auth session for the life of the app.
    func observeSession() async {
        for await (event, session) in backend.client.auth.authStateChanges {
            switch event {
            case .initialSession, .signedIn, .tokenRefreshed, .userUpdated:
                if let session, !session.isExpired {
                    if phase != .signedIn {
                        await refreshAccount()
                        phase = .signedIn
                        // Continue what the athlete picked on the welcome screen.
                        if let intent = intentAfterSignIn {
                            intentAfterSignIn = nil
                            if intent == .programs || !entitlements.hasFacilityAccess { flow = intent }
                        }
                        openWaitingNotice()
                        await Push.registerIfAllowed()
                        // Not waited for: signing out again must be noticed at once.
                        Task { await syncBookings() }
                    }
                } else if event == .initialSession {
                    // An expired session is normally renewed a moment later, so the tap waits for that.
                    if session == nil { waitingNotice = nil }
                    phase = .signedOut
                }
            case .signedOut, .userDeleted:
                clear()
                phase = .signedOut
            default:
                break
            }
        }
    }

    /// Loads the gym, profile, memberships and outstanding waivers.
    func refreshAccount() async {
        guard let userID = backend.currentUserID else { return }
        do {
            async let gym = backend.gym()
            async let profile = backend.profile(userID: userID)
            async let memberships = backend.memberships()
            async let waivers = backend.unsignedWaivers()
            async let attendance = backend.attendance()
            let account = try await (gym, profile, memberships, waivers)
            let visits = try? await attendance
            guard backend.currentUserID == userID, !Task.isCancelled else { return }
            self.gym = account.0
            self.profile = account.1
            self.memberships = account.2
            self.unsignedWaivers = account.3
            self.attendance = visits ?? self.attendance
            loadError = nil
        } catch {
            guard backend.currentUserID == userID, !Task.isCancelled else { return }
            loadError = Backend.message(for: error)
        }
        if storefrontCountryCode == nil {
            storefrontCountryCode = await Storefront.current?.countryCode
        }
    }

    func refreshBookingAccess() async throws {
        guard let userID = backend.currentUserID else {
            throw Backend.WebError(message: "Sign in to check your membership.")
        }
        do {
            async let memberships = backend.memberships()
            async let waivers = backend.unsignedWaivers()
            let access = try await (memberships, waivers)
            guard backend.currentUserID == userID, !Task.isCancelled else { throw CancellationError() }
            self.memberships = access.0
            unsignedWaivers = access.1
        } catch {
            if backend.currentUserID == userID, !Task.isCancelled, !(error is CancellationError) {
                memberships = []
            }
            throw error
        }
    }

    // MARK: Payments (handled on the web, returned to through hyroxgym:// links)

    /// Opens Stripe Checkout for a plan or program. Returns a message if it could not be started.
    func startCheckout(_ purchase: Backend.Purchase) async -> String? {
        do {
            browserPage = BrowserPage(url: try await backend.checkoutURL(for: purchase))
            return nil
        } catch {
            return Backend.message(for: error)
        }
    }

    func openBillingPortal() async -> String? {
        do {
            browserPage = BrowserPage(url: try await backend.billingPortalURL())
            return nil
        } catch {
            return Backend.message(for: error)
        }
    }

    /// Handles `hyroxgym://` links: closes the browser and picks up whatever was bought.
    func handle(url: URL) {
        guard let link = DeepLink(url: url) else { return }
        browserPage = nil
        switch link {
        case .checkoutSuccess:
            purchaseNotice = "Payment received. Your access is being switched on."
            Task { await refreshAfterPurchase() }
        case .checkoutCancelled, .authCallback:
            break
        }
    }

    /// The payment is confirmed to our server by Stripe a moment after the athlete returns, so
    /// look again a few times rather than showing stale access.
    func refreshAfterPurchase() async {
        for delay in [0.0, 2.0, 4.0, 8.0] {
            if delay > 0 { try? await Task.sleep(for: .seconds(delay)) }
            await refreshAccount()
            didChange()
        }
    }

    /// Call after anything that changes what other screens show.
    func didChange() {
        revision += 1
    }

    // MARK: Notifications from the gym

    /// Tells the server where to reach this athlete. The phone moves with whoever signed in last.
    func registerPhone(_ token: String) async {
        guard backend.currentUserID != nil else { return Push.stop() }
        // On the way out: iOS may hand over the address once more, which must not undo the removal.
        guard !signingOut else { return }
        phoneToken = token
        // Until this succeeds the phone may still be listed under whoever used it before. It is also
        // tried again whenever the app is opened, so a failure needs no message.
        for delay in [0.0, 10, 60] {
            if delay > 0 { try? await Task.sleep(for: .seconds(delay)) }
            guard phoneToken == token else { return }
            // One at a time, so that waiting for the last one in signOut() is waiting for all of them.
            let before = registering
            let attempt = Task {
                _ = await before?.value
                guard phoneToken == token else { return false }
                return (try? await backend.registerPhone(token: token, sandbox: Push.sandbox)) != nil
            }
            registering = attempt
            if await attempt.value { return }
        }
    }

    /// Opens what a tapped notification is about.
    func open(_ notice: PushNotice) {
        waitingNotice = notice
        openWaitingNotice()
    }

    private func openWaitingNotice() {
        guard let notice = waitingNotice, phase == .signedIn, !isLogging, browserPage == nil else { return }
        waitingNotice = nil
        Task { await show(notice) }
    }

    func show(_ notice: PushNotice) async {
        let userID = backend.currentUserID
        // Two taps in a row: the later one decides what is on screen, however slow the first was.
        opened += 1
        let turn = opened
        flow = nil
        switch notice.kind {
        case .waitlist, .cancelled:
            // Emptied first: a class left open must not pass for the one in the notification.
            tab = .classes
            classesPath = NavigationPath()
            let session = try? await backend.classSession(id: notice.id)
            guard backend.currentUserID == userID, turn == opened else { return }
            if let session { classesPath = NavigationPath([session]) }
        case .reply:
            tab = .progress
            progressPath = NavigationPath()
            let log = try? await backend.log(id: notice.id)
            guard backend.currentUserID == userID, turn == opened else { return }
            if let log { progressPath = NavigationPath([log]) }
        }
        await refreshAfterNotice()
    }

    /// Being given a place can use a class credit, and every tab shows bookings or replies.
    func refreshAfterNotice() async {
        await refreshAccount()
        didChange()
        await syncBookings()
    }

    /// Sets a reminder for every class they are booked into and drops the rest, as far ahead as booking
    /// opens. The gym may have given or taken away a place while the app was closed, so this also
    /// reloads the screens when their bookings are not what they were.
    func syncBookings() async {
        // One at a time, so that an older answer never undoes a newer one.
        let before = syncing
        let turn = Task {
            await before?.value
            await syncBookingsNow()
        }
        syncing = turn
        await turn.value
    }

    private func syncBookingsNow() async {
        guard let userID = backend.currentUserID, let gym else { return }
        let until = Date().addingTimeInterval(Double(gym.bookingWindowDays + 1) * 86_400)
        guard let classes = try? await backend.classes(from: Date(), to: until), backend.currentUserID == userID else { return }
        await Reminders.sync(with: classes, timeZone: timeZone)
        // Signed out meanwhile: the next athlete to use this phone must not get this one's reminders.
        guard backend.currentUserID == userID else {
            for session in classes { Reminders.cancel(for: session.id) }
            return
        }
        let now = Set(classes.filter { $0.myBookingStatus == .booked }.map(\.id))
        if let bookedClasses, bookedClasses != now { didChange() }
        bookedClasses = now
    }

    func signOut() async {
        signingOut = true
        defer { signingOut = false }
        // Pushes stop on the phone itself in clear(), so a slow connection must not hold this up.
        if let token = phoneToken {
            // Ends the retries, and lets a registration already on its way arrive first, so neither
            // puts the phone back after it was removed.
            phoneToken = nil
            let last = registering
            let userID = backend.currentUserID
            // Not simply cancelled after three seconds, because renewing a login ignores that.
            let (finished, finish) = AsyncStream.makeStream(of: Void.self)
            Task {
                _ = await last?.value
                // Too late once someone has signed in again: the phone is theirs by then.
                if backend.currentUserID == userID, phoneToken == nil { try? await backend.removePhone(token: token) }
                finish.finish()
            }
            Task { try? await Task.sleep(for: .seconds(3)); finish.finish() }
            for await _ in finished {}
        }
        await backend.signOut()
    }

    private func clear() {
        WorkoutAlerts.endAll()
        // The next athlete to use this phone must not see this one's notifications.
        Push.stop()
        phoneToken = nil
        waitingNotice = nil
        isLogging = false
        bookedClasses = nil
        classesPath = NavigationPath()
        progressPath = NavigationPath()
        profile = nil
        tab = .today
        flow = nil
        attendance = Attendance(visits: 0, visitsThisMonth: 0)
        memberships = []
        unsignedWaivers = []
        loadError = nil
    }
}

struct BrowserPage: Identifiable {
    let id = UUID()
    let url: URL
}
