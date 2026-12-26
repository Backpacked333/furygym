import FuryCore
import Supabase
import SwiftUI
import XCTest
@testable import FuryCo

@MainActor
final class PushTests: XCTestCase {
    private func model() -> AppModel {
        PushProtocol.requests = []
        PushProtocol.loginExpired = false
        PushProtocol.booked = false
        PushProtocol.athlete = 1
        PushProtocol.classQueries = []
        PushProtocol.slow = [:]
        let session = URLSessionConfiguration.ephemeral
        session.protocolClasses = [PushProtocol.self]
        let url = URL(string: "https://push-tests.invalid")!
        return AppModel(config: AppConfig(supabaseURL: url, supabaseAnonKey: "fixture", webBaseURL: url), options: .init(
            auth: .init(storage: TestAuthStorage(), autoRefreshToken: false, emitLocalSessionAsInitialSession: true),
            global: .init(session: URLSession(configuration: session))
        ))
    }

    private func eventually(_ what: String, _ condition: () -> Bool) async throws {
        // Generous: the first look at the App Store account can be slow on a new simulator.
        for _ in 0..<600 where !condition() { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertTrue(condition(), what)
    }

    /// Runs a test with the app following its session, as it does from launch.
    private func signedIn(_ body: (AppModel) async throws -> Void) async throws {
        let model = model()
        let session = Task { await model.observeSession() }
        defer { session.cancel() }
        try await model.backend.signIn(email: "athlete@example.invalid", password: "fixture")
        try await eventually("signed in") { model.phase == .signedIn }
        try await body(model)
    }

    func testATapOpensTheClassOrTheLog() async throws {
        try await signedIn { model in
            model.flow = .programs
            model.open(PushNotice(kind: .waitlist, id: PushProtocol.classID))
            try await eventually("the class is open") { model.tab == .classes && model.classesPath.count == 1 }
            XCTAssertNil(model.flow, "a flow left open would cover the class")

            let before = model.revision
            model.open(PushNotice(kind: .reply, id: PushProtocol.logID))
            try await eventually("the log is open") { model.tab == .progress && model.progressPath.count == 1 }
            try await eventually("other screens reload") { model.revision > before }
            XCTAssertEqual(model.classesPath.count, 1)
        }
    }

    func testSomethingThatIsGoneStillLeadsToTheRightTab() async throws {
        try await signedIn { model in
            await model.show(PushNotice(kind: .waitlist, id: PushProtocol.classID))
            XCTAssertEqual(model.classesPath.count, 1)
            await model.show(PushNotice(kind: .cancelled, id: UUID()))
            XCTAssertEqual(model.tab, .classes)
            XCTAssertEqual(model.classesPath.count, 0, "the class opened earlier must not pass for this one")
        }
    }

    func testATapDuringAWorkoutWaitsUntilItIsClosed() async throws {
        try await signedIn { model in
            model.isLogging = true
            model.open(PushNotice(kind: .reply, id: PushProtocol.logID))
            try await Task.sleep(for: .milliseconds(200))
            XCTAssertEqual(model.tab, .today)
            model.isLogging = false
            try await eventually("the log opens afterwards") { model.progressPath.count == 1 }
        }
    }

    func testATapThatLaunchesTheAppWaitsForTheAccount() async throws {
        let model = model()
        let delegate = AppDelegate()
        delegate.attach(model)
        model.open(PushNotice(kind: .waitlist, id: PushProtocol.classID))
        XCTAssertEqual(model.tab, .today)
        XCTAssertEqual(model.classesPath.count, 0)

        try await model.backend.signIn(email: "athlete@example.invalid", password: "fixture")
        let session = Task { await model.observeSession() }
        defer { session.cancel() }
        try await eventually("the class opens once signed in") { model.classesPath.count == 1 }
        XCTAssertEqual(model.tab, .classes)
    }

    /// A login lasts an hour, so this is how most taps on a notification start.
    func testATapSurvivesAnExpiredLogin() async throws {
        let model = model()
        PushProtocol.loginExpired = true
        try await model.backend.signIn(email: "athlete@example.invalid", password: "fixture")
        model.open(PushNotice(kind: .waitlist, id: PushProtocol.classID))
        let session = Task { await model.observeSession() }
        defer { session.cancel() }
        try await eventually("the first look finds an expired login") { model.phase != .loading }
        _ = try await model.backend.client.auth.refreshSession()
        try await eventually("the class opens once the login is renewed") { model.classesPath.count == 1 }
    }

    func testSigningOutGivesUpThePhoneAndWhatWasOpen() async throws {
        try await signedIn { model in
            await model.registerPhone("abc123")
            XCTAssertEqual(model.phoneToken, "abc123")
            let registered = try XCTUnwrap(PushProtocol.body(of: "/rest/v1/rpc/register_push_device"))
            XCTAssertEqual(registered["p_token"] as? String, "abc123")
            XCTAssertEqual(registered["p_sandbox"] as? Bool, true, "tests are a debug build")
            await model.show(PushNotice(kind: .reply, id: PushProtocol.logID))

            await model.signOut()
            try await eventually("signed out") { model.phase == .signedOut }
            XCTAssertEqual(PushProtocol.body(of: "/rest/v1/rpc/remove_push_device")?["p_token"] as? String, "abc123")
            XCTAssertNil(model.phoneToken)
            XCTAssertEqual(model.progressPath.count, 0, "the next athlete must not see this one's log")
        }
    }

    func testSigningOutWaitsForARegistrationOnItsWay() async throws {
        try await signedIn { model in
            PushProtocol.slow = ["register_push_device": 0.5]
            let registering = Task { await model.registerPhone("abc123") }
            try await eventually("on its way") { PushProtocol.body(of: "/rest/v1/rpc/register_push_device") != nil }
            await model.signOut()
            await registering.value
            let order = PushProtocol.requests.map(\.path).filter { $0.contains("push_device") }
            XCTAssertEqual(order.prefix(3), ["/rest/v1/rpc/register_push_device", "answered /rest/v1/rpc/register_push_device", "/rest/v1/rpc/remove_push_device"],
                           "arriving after the removal, it would put the phone back")
        }
    }

    /// iOS can hand over the phone's address again while the first registration is still running.
    func testSigningOutOutlastsTwoRegistrations() async throws {
        try await signedIn { model in
            PushProtocol.slow = ["register_push_device": 0.5]
            Task { await model.registerPhone("abc123") }
            try await eventually("on its way") { PushProtocol.body(of: "/rest/v1/rpc/register_push_device") != nil }
            Task { await model.registerPhone("abc123") }
            try await Task.sleep(for: .milliseconds(100))
            await model.signOut()
            try await Task.sleep(for: .seconds(1))
            let order = PushProtocol.requests.map(\.path).filter { $0.contains("push_device") }
            XCTAssertEqual(order, ["/rest/v1/rpc/register_push_device", "answered /rest/v1/rpc/register_push_device",
                                   "/rest/v1/rpc/remove_push_device", "answered /rest/v1/rpc/remove_push_device"])
        }
    }

    func testAnAddressArrivingDuringSignOutChangesNothing() async throws {
        try await signedIn { model in
            PushProtocol.slow = ["register_push_device": 1]
            Task { await model.registerPhone("abc123") }
            try await eventually("on its way") { PushProtocol.body(of: "/rest/v1/rpc/register_push_device") != nil }
            let leaving = Task { await model.signOut() }
            try await eventually("signing out") { model.phoneToken == nil }
            await model.registerPhone("abc123")
            await leaving.value
            let order = PushProtocol.requests.map(\.path).filter { $0.hasPrefix("/rest") && $0.contains("push_device") }
            XCTAssertEqual(order, ["/rest/v1/rpc/register_push_device", "/rest/v1/rpc/remove_push_device"])
        }
    }

    func testALateRemovalLeavesTheNextAthletesPhoneAlone() async throws {
        try await signedIn { model in
            PushProtocol.slow = ["register_push_device": 5]
            Task { await model.registerPhone("abc123") }
            try await eventually("on its way") { PushProtocol.body(of: "/rest/v1/rpc/register_push_device") != nil }
            await model.signOut()
            try await eventually("signed out") { model.phase == .signedOut }
            PushProtocol.athlete = 2
            try await model.backend.signIn(email: "next@example.invalid", password: "fixture")
            try await eventually("the first registration is through") { PushProtocol.requests.contains { $0.path == "answered /rest/v1/rpc/register_push_device" } }
            try await Task.sleep(for: .milliseconds(500))
            XCTAssertNil(PushProtocol.body(of: "/rest/v1/rpc/remove_push_device"), "by now the phone belongs to the next athlete")
        }
    }

    func testSigningOutIsNoticedDuringASlowBookingCheck() async throws {
        try await signedIn { model in
            await model.syncBookings()
            await model.signOut()
            try await eventually("signed out") { model.phase == .signedOut }
            PushProtocol.slow = ["starts_at=": 5]
            PushProtocol.classQueries = []
            PushProtocol.requests = []
            try await model.backend.signIn(email: "athlete@example.invalid", password: "fixture")
            try await eventually("checking the bookings") { !PushProtocol.classQueries.isEmpty }
            await model.signOut()
            try await eventually("signed out") { model.phase == .signedOut }
            XCTAssertFalse(PushProtocol.requests.contains { $0.path == "answered /rest/v1/class_session_overview" }, "it must not wait for the answer")
        }
    }

    func testBookingsAreCheckedOneAtATime() async throws {
        try await signedIn { model in
            await model.refreshAccount()
            await model.syncBookings()
            PushProtocol.requests = []
            PushProtocol.slow = ["starts_at=": 0.3]
            async let older: Void = model.syncBookings()
            async let newer: Void = model.syncBookings()
            _ = await (older, newer)
            let order = PushProtocol.requests.map(\.path).filter { $0.contains("class_session_overview") }
            // The app may be doing its own at the same time, which takes its turn as well.
            XCTAssertGreaterThanOrEqual(order.count, 4)
            XCTAssertTrue(order.enumerated().allSatisfy { $1.hasPrefix("answered") == ($0 % 2 == 1) }, "an older answer must not arrive after a newer one: \(order)")
        }
    }

    func testTheLaterOfTwoTapsDecidesWhatIsOpen() async throws {
        try await signedIn { model in
            PushProtocol.slow = [PushProtocol.classID.uuidString: 0.5]
            let first = Task { await model.show(PushNotice(kind: .waitlist, id: PushProtocol.classID)) }
            try await eventually("the first is loading") { model.tab == .classes }
            await model.show(PushNotice(kind: .cancelled, id: UUID()))
            await first.value
            XCTAssertEqual(model.classesPath.count, 0, "the slower, earlier tap must not come back on top")
        }
    }

    func testAPhoneIsNotRegisteredWithNobodySignedIn() async {
        let model = model()
        await model.registerPhone("abc123")
        XCTAssertNil(model.phoneToken)
        XCTAssertNil(PushProtocol.body(of: "/rest/v1/rpc/register_push_device"))
    }

    func testOnlyTheGymsNotificationsShowWhileTheAppIsOpen() {
        // The rest timer and class reminders carry nothing, and stay silent as they always have.
        XCTAssertEqual(Push.presentation(for: [:]), [])
        XCTAssertEqual(Push.presentation(for: ["kind": "reply", "id": PushProtocol.logID.uuidString]), [.banner, .list, .sound])
    }

    /// Given a place while the app was in the background, then opened from its icon rather than the alert.
    func testComingBackShowsAPlaceGivenMeanwhile() async throws {
        try await signedIn { model in
            await model.refreshAccount()
            await model.syncBookings()
            let before = model.revision
            await model.syncBookings()
            XCTAssertEqual(model.revision, before, "nothing changed, so nothing reloads")

            PushProtocol.booked = true
            await model.syncBookings()
            XCTAssertEqual(model.revision, before + 1)
            let asked = try XCTUnwrap(PushProtocol.classQueries.last)
            let until = try XCTUnwrap(asked.components(separatedBy: "starts_at=lt.").last?.prefix(10)).description
            XCTAssertGreaterThan(try XCTUnwrap(DayDate(until)), DayDate.today(in: .gmt).adding(days: 13), "as far ahead as booking opens")
        }
    }

    func testSwitchesRender() async throws {
        try await signedIn { model in
            try await picture("9-notification-switches", ScrollView { NotificationSettings().padding(16) }.background(FC.bg).environment(model))
        }
    }
}

/// Answers as the gym's server, and keeps what it was asked.
private final class PushProtocol: URLProtocol {
    static let classID = UUID(uuidString: "00000000-0000-4000-a000-0000000000c1")!
    static let logID = UUID(uuidString: "00000000-0000-4000-a000-0000000000d1")!
    static var loginExpired = false
    /// Whether the athlete has the place in the timetable.
    static var booked = false
    static var classQueries: [String] = []
    /// Who the next sign-in is.
    static var athlete = 1
    /// Answers that take a while: part of the address, and the seconds.
    static var slow: [String: Double] = [:]
    private static let lock = NSLock()
    private static var _requests: [(path: String, body: Data)] = []
    static var requests: [(path: String, body: Data)] {
        get { lock.withLock { _requests } }
        set { lock.withLock { _requests = newValue } }
    }

    static func body(of path: String) -> [String: Any]? {
        requests.last { $0.path == path }.flatMap { try? JSONSerialization.jsonObject(with: $0.body) as? [String: Any] }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let url = request.url!
        Self.lock.withLock { Self._requests.append((url.path, Self.read(request))) }
        let query = url.query ?? ""
        let body: String
        switch url.path {
        case "/auth/v1/token":
            let expires = Date().timeIntervalSince1970 + (Self.loginExpired && query.contains("password") ? -60 : 3600)
            body = """
            {"access_token":"fixture-access-token","token_type":"bearer","expires_in":3600,"expires_at":\(expires),"refresh_token":"fixture-refresh-token","user":{"id":"00000000-0000-4000-a000-00000000000\(Self.athlete)","aud":"authenticated","role":"authenticated","app_metadata":{},"user_metadata":{},"created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}}
            """
        case "/rest/v1/class_session_overview" where query.lowercased().contains(Self.classID.uuidString.lowercased()):
            body = """
            [{"id":"\(Self.classID)","title":"CrossFit","starts_at":"2030-01-01T12:00:00+00:00","ends_at":"2030-01-01T13:00:00+00:00","capacity":10,"status":"scheduled","booked_count":10,"waitlist_count":0,"my_booking_status":"booked","my_class_cancelled":false}]
            """
        case "/rest/v1/class_session_overview" where query.contains("starts_at="):
            Self.lock.withLock { Self.classQueries.append(query) }
            body = """
            [{"id":"\(Self.classID)","title":"CrossFit","starts_at":"2030-01-01T12:00:00+00:00","ends_at":"2030-01-01T13:00:00+00:00","capacity":10,"status":"scheduled","booked_count":10,"waitlist_count":1,"my_booking_status":"\(Self.booked ? "booked" : "waitlisted")","my_class_cancelled":false}]
            """
        case "/rest/v1/gyms":
            body = """
            [{"id":"00000000-0000-4000-a000-0000000000f1","name":"Fury Co.","timezone":"America/Chicago","booking_window_days":14,"cancel_cutoff_minutes":60,"ios_program_purchase_link":true,"milestone_visits":20,"milestone_reward":null}]
            """
        case "/rest/v1/workout_logs" where query.lowercased().contains(Self.logID.uuidString.lowercased()):
            body = """
            [{"id":"\(Self.logID)","workout_id":"\(UUID())","performed_on":"2026-12-01","workouts":{"title":"Back Squat Day"},"workout_log_entries":[],"coach_feedback":[{"id":"\(UUID())","body":"Strong work.","created_at":"2026-12-02T10:00:00+00:00"}]}]
            """
        case "/rest/v1/profiles" where query.contains("push_waitlist"):
            body = #"[{"push_waitlist":true,"push_cancelled":true,"push_replies":false}]"#
        default: body = "[]"
        }
        let wait = Self.slow.first { url.absoluteString.lowercased().contains($0.key.lowercased()) }?.value ?? 0
        guard wait > 0 else { return answer(url, body) }
        DispatchQueue.global().asyncAfter(deadline: .now() + wait) { [self] in answer(url, body) }
    }

    private func answer(_ url: URL, _ body: String) {
        Self.lock.withLock { Self._requests.append(("answered " + url.path, Data())) }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    /// URLSession hands a protocol the body as a stream.
    private static func read(_ request: URLRequest) -> Data {
        guard let stream = request.httpBodyStream else { return request.httpBody ?? Data() }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 { data.append(contentsOf: buffer[0..<count]) }
        return data
    }
}
