import FuryCore
import SwiftUI

/// What follows a finished workout wherever it is shown: what the watch recorded, and sharing it.
struct FinishedWorkoutCards: View {
    let logID: UUID
    let day: DayDate
    /// False for an online program, which is not done in a class.
    let inClass: Bool
    @State private var effort: HealthEffort?

    var body: some View {
        // Each card brings its own gap, so one that is not shown leaves none.
        VStack(spacing: 0) {
            HealthCard(logID: logID, day: day, inClass: inClass, effort: $effort)
            ShareWorkoutCard(logID: logID, effort: effort)
        }
    }
}

/// The workout in Apple Health that belongs to a log.
private struct HealthCard: View {
    /// Missing only where a picture of the page is drawn without an account.
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.scenePhase) private var scenePhase
    let logID: UUID
    let day: DayDate
    let inClass: Bool
    @Binding var effort: HealthEffort?
    @State private var session: Health.Session?
    @State private var connecting = false
    @State private var error: String?

    private struct Reload: Equatable {
        let revision: Int?
        let active: Bool
    }

    var body: some View {
        // A stack rather than a group: an empty group has nothing for the task below to run on.
        VStack(spacing: 0) {
            Group {
                if let model, let user = model.backend.currentUserID {
                    if model.health.isOffered(to: user) {
                        offer(model, user)
                    } else if let session {
                        if let workout = session.workout {
                            HealthSummaryCard(workout: workout, effort: session.effort, timeZone: model.timeZone) {
                                Menu {
                                    ForEach(session.choices.filter { $0.id != workout.id }) { other in
                                        Button(label(other, model.timeZone)) { model.health.pick(other.id, for: logID, user: user) }
                                    }
                                    if workout.logID == nil { Button("Not this one", role: .destructive) { model.health.pick(HealthMatch.declined, for: logID, user: user) } }
                                } label: {
                                    Image(systemName: "ellipsis").font(.headline).foregroundStyle(FC.label2).frame(width: 44, height: 44).contentShape(Rectangle())
                                }
                                .accessibilityLabel("Change workout")
                            }
                        } else if case .choose(let workouts) = session.match {
                            FCard {
                                Eyebrow(text: "Apple Health", color: FC.red)
                                Text("Which one was this?").font(.headline)
                                ForEach(workouts) { workout in
                                    Button(label(workout, model.timeZone)) { model.health.pick(workout.id, for: logID, user: user) }.buttonStyle(.fc(.gray, size: .medium))
                                }
                            }
                        } else {
                            FCard {
                                Eyebrow(text: "Apple Health", color: FC.red)
                                Text("No workout found for this day").font(.headline)
                                Text("Record it with the Workout app on your Apple Watch and it appears here. If you did, check that Fury Co. may read workouts, heart rate and active energy in the Health app, under your picture, Apps.")
                                    .font(.footnote).foregroundStyle(FC.label2)
                            }
                        }
                    }
                }
            }
            .padding(.bottom, 14)
        }
        // Again on coming back to the app: the watch may have synced, or access been changed, meanwhile.
        .task(id: Reload(revision: model?.health.revision, active: scenePhase == .active)) { await load() }
    }

    private func offer(_ model: AppModel, _ user: UUID) -> some View {
        FCard {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Eyebrow(text: "Apple Health", color: FC.red)
                    Text("Train with an Apple Watch?").font(.headline)
                }
                Spacer()
                Button { model.health.declineOffer(user) } label: {
                    Image(systemName: "xmark").font(.footnote.weight(.bold)).foregroundStyle(FC.label2).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Hide")
            }
            Text("Connect Apple Health to see your heart rate and calories next to the workouts you log. They stay on this iPhone unless you share them.").font(.footnote).foregroundStyle(FC.label2)
            Button(connecting ? "Connecting…" : "Connect Apple Health") { Task { await connect(model, user) } }
                .buttonStyle(.fc(.tinted, size: .medium, fullWidth: false)).disabled(connecting)
            ErrorText(message: error)
        }
    }

    private func label(_ workout: HealthWorkout, _ timeZone: TimeZone) -> String {
        "\(workout.name) · \(DateText.time(workout.start, in: timeZone)) · \(SessionLength.label(Int(workout.end.timeIntervalSince(workout.start))))"
    }

    private func connect(_ model: AppModel, _ user: UUID) async {
        connecting = true
        defer { connecting = false }
        do {
            try await model.health.connect(user)
        } catch {
            self.error = "Apple Health could not be opened. Try again."
        }
    }

    private func load() async {
        guard scenePhase == .active, let model, let user = model.backend.currentUserID, model.health.isOn(for: user) else {
            if model?.health.isOn(for: model?.backend.currentUserID) != true { (session, effort) = (nil, nil) }
            return
        }
        var classes: [DateInterval] = []
        if inClass {
            let noon = day.noon(in: model.timeZone)
            // Only helps to tell two workouts apart, so it may fail.
            let around = (try? await model.backend.classes(from: noon.addingTimeInterval(-43_200), to: noon.addingTimeInterval(43_200))) ?? []
            classes = around.filter { [.booked, .attended].contains($0.myBookingStatus) && $0.endsAt > $0.startsAt }.map { DateInterval(start: $0.startsAt, end: $0.endsAt) }
        }
        let found = await model.health.session(for: logID, user: user, day: day, timeZone: model.timeZone, classes: classes)
        guard !Task.isCancelled else { return }
        (session, effort) = (found, found?.effort)
    }
}

/// Heart rate, calories and time, as the watch recorded them. Needs no backend, so tests can draw it.
struct HealthSummaryCard<Change: View>: View {
    let workout: HealthWorkout
    let effort: HealthEffort?
    let timeZone: TimeZone
    @ViewBuilder let change: Change

    var body: some View {
        FCard {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Eyebrow(text: "Apple Health", color: FC.red)
                    Text(workout.name).font(.headline)
                    Text("\(workout.logID == nil ? workout.source : "Saved by this app") · \(DateText.time(workout.start, in: timeZone))").font(.footnote).foregroundStyle(FC.label2)
                }
                Spacer()
                change
            }
            HStack(alignment: .top, spacing: 10) {
                tile("clock", FC.green, "\(max(1, Int((workout.end.timeIntervalSince(workout.start) / 60).rounded())))", "min")
                if let average = effort?.averageHeartRate { tile("heart.fill", FC.red, "\(average)", "bpm avg") }
                if let peak = effort?.maxHeartRate { tile("bolt.heart.fill", FC.red, "\(peak)", "bpm max") }
                if let calories = effort?.calories { tile("flame.fill", FC.orange, "\(calories)", "cal") }
            }
            if effort == nil { Text("No heart rate or calories were recorded with it.").font(.footnote).foregroundStyle(FC.label2) }
        }
    }

    private func tile(_ icon: String, _ color: Color, _ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: icon).font(.footnote).foregroundStyle(color)
            Text(value).font(.title3.bold().monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.caption).foregroundStyle(FC.label2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(FC.bg3, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// The switch in Settings.
struct HealthSettings: View {
    @Environment(AppModel.self) private var model
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        if Health.isAvailable, let user = model.backend.currentUserID {
            VStack(alignment: .leading, spacing: 10) {
                ListHeader(text: "Apple Health")
                ListGroup {
                    Toggle("Connect Apple Health", isOn: Binding(get: { model.health.isOn(for: user) }, set: { on in
                        if on { Task { await connect(user) } } else { model.health.disconnect(user) }
                    }))
                    .tint(FC.redFill).disabled(busy).padding(.horizontal, 16).frame(minHeight: 52)
                }
                Text("Shows heart rate and calories from your Apple Watch next to the workouts you log, and saves the ones you do with the live workout to Apple Health. What it reads stays on this iPhone unless you add it to a workout you share. Choose what it may read in the Health app, under your picture, Apps.")
                    .font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 16)
                ErrorText(message: error)
            }
        }
    }

    private func connect(_ user: UUID) async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await model.health.connect(user)
        } catch {
            self.error = "Apple Health could not be opened. Try again."
        }
    }
}
