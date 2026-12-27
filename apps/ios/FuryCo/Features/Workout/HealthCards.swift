import FuryCore
import SwiftUI

/// What follows a finished workout wherever it is shown: what WHOOP or the watch recorded, and sharing it.
struct FinishedWorkoutCards: View {
    let logID: UUID
    let day: DayDate
    /// False for an online program, which is not done in a class.
    let inClass: Bool
    @State private var watch: HealthEffort?
    @State private var whoop: WhoopWorkout?

    var body: some View {
        // Each card brings its own gap, so one that is not shown leaves none.
        VStack(spacing: 0) {
            WhoopCard(logID: logID, day: day, inClass: inClass, workout: $whoop)
            HealthCard(logID: logID, day: day, inClass: inClass, hasWhoop: whoop != nil, effort: $watch)
            ShareWorkoutCard(logID: logID, effort: whoop?.effort ?? watch)
        }
    }
}

extension AppModel {
    /// The classes they were in that day, which tell two recorded workouts apart. It may fail: then the
    /// athlete is asked instead.
    func classTimes(on day: DayDate) async -> [DateInterval] {
        guard let hours = day.hours(in: timeZone) else { return [] }
        let around = (try? await backend.classes(from: hours.start, to: hours.end)) ?? []
        return around.filter { [.booked, .attended].contains($0.myBookingStatus) && $0.endsAt > $0.startsAt }.map { DateInterval(start: $0.startsAt, end: $0.endsAt) }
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
    /// WHOOP already shows this workout. The WHOOP app can also save its workouts in Apple Health, so
    /// only something a watch really recorded is worth a second card.
    let hasWhoop: Bool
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
                        if !model.whoop.isOn(for: user) { offer(model, user) }
                    } else if let session {
                        if let workout = session.workout {
                            if hasWhoop, workout.logID != nil || workout.source.localizedCaseInsensitiveContains("whoop") {
                                EmptyView()
                            } else {
                                HealthSummaryCard(workout: workout, effort: session.effort, timeZone: model.timeZone) {
                                    ChangeWorkoutMenu(choices: session.choices.filter { $0.id != workout.id }, canDecline: workout.logID == nil, timeZone: model.timeZone) { model.health.pick($0, for: logID, user: user) }
                                }
                            }
                        } else if hasWhoop {
                            EmptyView()
                        } else if case .choose(let workouts) = session.match {
                            ChooseWorkoutCard(brand: "Apple Health", workouts: workouts, timeZone: model.timeZone) { model.health.pick($0, for: logID, user: user) }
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
        let classes = inClass ? await model.classTimes(on: day) : []
        let found = await model.health.session(for: logID, user: user, day: day, timeZone: model.timeZone, classes: classes)
        guard !Task.isCancelled else { return }
        (session, effort) = (found, found?.effort)
    }
}

private func label(_ workout: HealthWorkout, _ timeZone: TimeZone) -> String {
    "\(workout.name) · \(DateText.time(workout.start, in: timeZone)) · \(length(workout))"
}

private func length(_ workout: HealthWorkout) -> String { SessionLength.label(Int(workout.end.timeIntervalSince(workout.start))) }

/// Asks which of the day's workouts was the one logged.
struct ChooseWorkoutCard: View {
    let brand: String
    let workouts: [HealthWorkout]
    let timeZone: TimeZone
    let pick: (UUID) -> Void

    var body: some View {
        FCard {
            Eyebrow(text: brand, color: brand == "WHOOP" ? FC.label2 : FC.red)
            Text("Which one was this?").font(.headline)
            ForEach(workouts) { workout in
                Button(label(workout, timeZone)) { pick(workout.id) }.buttonStyle(.fc(.gray, size: .medium))
            }
        }
    }
}

/// For when the wrong one was found.
struct ChangeWorkoutMenu: View {
    let choices: [HealthWorkout]
    let canDecline: Bool
    let timeZone: TimeZone
    let pick: (UUID) -> Void

    var body: some View {
        Menu {
            ForEach(choices) { other in Button(label(other, timeZone)) { pick(other.id) } }
            if canDecline { Button("Not this one", role: .destructive) { pick(HealthMatch.declined) } }
        } label: {
            Image(systemName: "ellipsis").font(.headline).foregroundStyle(FC.label2).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel("Change workout")
    }
}

/// Heart rate, calories and time, as WHOOP or the watch recorded them. Needs no backend, so tests can draw it.
struct HealthSummaryCard<Change: View>: View {
    let workout: HealthWorkout
    let effort: HealthEffort?
    let timeZone: TimeZone
    var brand = "Apple Health"
    /// Said when there are no numbers.
    var missing = "No heart rate or calories were recorded with it."
    @ViewBuilder let change: Change

    /// Strain takes the place of the time, which then goes under the name.
    private var subtitle: String {
        let time = DateText.time(workout.start, in: timeZone)
        if brand == "WHOOP" { return "\(time) · \(length(workout))" }
        return "\(workout.logID == nil ? workout.source : "Saved by this app") · \(time)"
    }

    var body: some View {
        FCard {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Eyebrow(text: brand, color: brand == "WHOOP" ? FC.label2 : FC.red)
                    Text(workout.name).font(.headline)
                    Text(subtitle).font(.footnote).foregroundStyle(FC.label2)
                }
                Spacer()
                change
            }
            HStack(alignment: .top, spacing: 10) {
                if let strain = effort?.strain {
                    tile("gauge.with.needle.fill", FC.indigo, String(format: "%.1f", strain), "strain")
                } else if brand != "WHOOP" {
                    tile("clock", FC.green, "\(max(1, Int((workout.end.timeIntervalSince(workout.start) / 60).rounded())))", "min")
                }
                if let average = effort?.averageHeartRate { tile("heart.fill", FC.red, "\(average)", "bpm avg") }
                if let peak = effort?.maxHeartRate { tile("bolt.heart.fill", FC.red, "\(peak)", "bpm max") }
                if let calories = effort?.calories { tile("flame.fill", FC.orange, "\(calories)", "cal") }
            }
            if effort == nil { Text(missing).font(.footnote).foregroundStyle(FC.label2) }
        }
    }

    private func tile(_ icon: String, _ color: Color, _ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: icon).font(.footnote).foregroundStyle(color).frame(height: 18)
            Text(value).font(.title3.bold().monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.caption).foregroundStyle(FC.label2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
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
