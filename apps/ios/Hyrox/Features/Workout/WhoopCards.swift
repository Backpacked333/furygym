import AuthenticationServices
import HyroxCore
import SwiftUI

/// The WHOOP workout that belongs to a log. Shows nothing until they connect WHOOP in Settings.
struct WhoopCard: View {
    /// Missing only where a picture of the page is drawn without an account.
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.scenePhase) private var scenePhase
    let logID: UUID
    let day: DayDate
    let inClass: Bool
    @Binding var workout: WhoopWorkout?
    @State private var session: Whoop.Session?
    @State private var error: String?

    private struct Reload: Equatable {
        let revision: Int?
        let active: Bool
    }

    var body: some View {
        // A stack rather than a group: an empty group has nothing for the task below to run on.
        VStack(spacing: 0) {
            Group {
                if let model, let user = model.backend.currentUserID, model.whoop.isOn(for: user) {
                    if let session {
                        if let workout = session.workout {
                            HealthSummaryCard(
                                workout: workout.workout, effort: workout.effort, timeZone: model.timeZone, brand: "WHOOP",
                                missing: workout.pending ? "WHOOP is still working out the numbers. Come back in a few minutes." : "WHOOP did not score this one."
                            ) {
                                ChangeWorkoutMenu(choices: session.choices.filter { $0.id != workout.id }, canDecline: true, timeZone: model.timeZone) { model.whoop.pick($0, for: logID, user: user) }
                            }
                        } else if case .choose(let workouts) = session.match {
                            ChooseWorkoutCard(brand: "WHOOP", workouts: workouts, timeZone: model.timeZone) { model.whoop.pick($0, for: logID, user: user) }
                        } else {
                            FCard {
                                Eyebrow(text: "WHOOP", color: FC.label2)
                                Text("No workout found for this day").font(.headline)
                                Text("It appears here once WHOOP has it. That can take a few minutes after you finish.").font(.footnote).foregroundStyle(FC.label2)
                            }
                        }
                    } else if let error {
                        FCard {
                            Eyebrow(text: "WHOOP", color: FC.label2)
                            Text(error).font(.footnote).foregroundStyle(FC.label2)
                            Button("Try again") { Task { await load() } }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false))
                        }
                    }
                }
            }
            .padding(.bottom, 14)
        }
        // Again on coming back to the app: WHOOP may have scored it meanwhile.
        .task(id: Reload(revision: model?.whoop.revision, active: scenePhase == .active)) { await load() }
    }

    private func load() async {
        guard scenePhase == .active, let model else { return }
        await model.whoop.check(model.backend)
        guard model.whoop.isOn(for: model.backend.currentUserID) else {
            (session, workout, error) = (nil, nil, nil)
            return
        }
        do {
            let classes = inClass ? await model.classTimes(on: day) : []
            let found = try await model.whoop.session(model.backend, for: logID, day: day, timeZone: model.timeZone, classes: classes)
            guard !Task.isCancelled else { return }
            (session, workout, error) = (found, found?.workout, nil)
        } catch {
            guard !Task.isCancelled else { return }
            // What is already on the page stays.
            self.error = Backend.message(for: error)
        }
    }
}

/// Today's recovery on the home page, for the athlete alone. Shows nothing without WHOOP.
struct RecoveryCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var score: Int?

    private struct Reload: Equatable {
        let revision: Int
        let active: Bool
        let day: DayDate
    }

    private var isShown: Bool { score != nil && model.whoop.isOn(for: model.backend.currentUserID) }

    var body: some View {
        VStack(spacing: 0) {
            if let score, isShown { RecoveryRow(score: score) }
        }
        // Takes back the page's gap when there is nothing to show.
        .padding(.top, isShown ? 0 : -16)
        .task(id: Reload(revision: model.whoop.revision, active: scenePhase == .active, day: model.today)) {
            guard scenePhase == .active else { return }
            await model.whoop.check(model.backend)
            let found = await model.whoop.recovery(model.backend, today: model.today, timeZone: model.timeZone)
            if !Task.isCancelled { score = found }
        }
    }
}

/// Needs no backend, so tests can draw it.
struct RecoveryRow: View {
    let score: Int

    private var color: Color {
        switch RecoveryLevel(score: score) {
        case .high: FC.green
        case .moderate: FC.yellow
        case .low: FC.red
        }
    }

    var body: some View {
        HStack(spacing: 14) {
            ZStack {
                Circle().stroke(FC.bg4, lineWidth: 5)
                Circle().trim(from: 0, to: CGFloat(min(max(score, 0), 100)) / 100).stroke(color, style: StrokeStyle(lineWidth: 5, lineCap: .round)).rotationEffect(.degrees(-90))
                Image(systemName: "bolt.heart.fill").font(.footnote).foregroundStyle(color)
            }
            .frame(width: 44, height: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text("\(score)% recovery").font(.headline)
                Text("From WHOOP · only you see this").font(.footnote).foregroundStyle(FC.label2)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// The WHOOP section in Settings. Not there until the gym has set WHOOP up.
struct WhoopSettings: View {
    @Environment(AppModel.self) private var model
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    @State private var busy = false
    @State private var confirming = false
    @State private var error: String?

    var body: some View {
        VStack(spacing: 0) {
            if model.whoop.isAvailable(to: model.backend.currentUserID) {
                VStack(alignment: .leading, spacing: 10) {
                    ListHeader(text: "WHOOP")
                    ListGroup {
                        Toggle("Connect WHOOP", isOn: Binding(get: { model.whoop.isOn(for: model.backend.currentUserID) }, set: { on in
                            if on { Task { await connect() } } else { confirming = true }
                        }))
                        .tint(FC.redFill).disabled(busy).padding(.horizontal, 16).frame(minHeight: 52)
                    }
                    Text("Shows strain, heart rate and calories next to the workouts you log, and your recovery on the Today page. Only you see them, unless you add them to a workout you share. Recovery is never shared. The app reads them from WHOOP when needed and does not keep them.")
                        .font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 16)
                    ErrorText(message: error)
                }
                .padding(.top, 10)
            }
        }
        .task { await model.whoop.check(model.backend, force: true) }
        .confirmationDialog("Disconnect WHOOP?", isPresented: $confirming, titleVisibility: .visible) {
            Button("Disconnect", role: .destructive) { Task { await disconnect() } }
        } message: {
            Text("WHOOP numbers you added to shared workouts are removed too.")
        }
    }

    private func connect() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            // A private page: on a shared phone, the last athlete must not still be signed in to WHOOP.
            try await model.whoop.connect(model.backend) { page in
                try await webAuthenticationSession.authenticate(using: page, callbackURLScheme: DeepLink.scheme, preferredBrowserSession: .ephemeral)
            }
            Haptics.success()
        } catch let problem as ASWebAuthenticationSessionError where problem.code == .canceledLogin {
            // They closed the page.
        } catch WhoopSignIn.Problem.declined {
            // They said no on WHOOP's page.
        } catch is WhoopSignIn.Problem {
            self.error = "WHOOP did not complete the connection. Please try again."
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func disconnect() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await model.whoop.disconnect(model.backend)
            model.didChange()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}
