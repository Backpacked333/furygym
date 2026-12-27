import HyroxCore
import SwiftUI

/// The small mark beside a number the gym's cameras put in the log.
struct CameraMark: View {
    var body: some View {
        Image(systemName: "video.fill")
            .font(.system(size: 9, weight: .bold))
            .foregroundStyle(FC.indigo)
            .accessibilityLabel("From the cameras")
    }
}

/// Offers what the cameras noted today to the log being filled in. Nothing goes in until the athlete
/// taps "Fill in", and nothing is saved until they save the log themselves.
struct SeenByCamerasCard: View {
    let workout: Workout
    /// What "Fill in" would do now.
    let fill: VisionFillResult
    /// How many sets the cameras noted today, whether or not they have a place in this log.
    let noted: Int
    /// How many are already in this log.
    let filled: Int
    let busy: Bool
    let fillIn: () -> Void
    let dismiss: () -> Void

    var body: some View {
        FCard {
            HStack {
                Eyebrow(text: "Seen by the cameras", color: FC.indigo)
                Spacer()
                Image(systemName: "video.fill").font(.footnote).foregroundStyle(FC.indigo).accessibilityHidden(true)
            }
            Text(summary).font(.subheadline)
            if !fill.isEmpty {
                Text("Fill in puts the reps and weights the cameras were sure of into the blocks below, each marked with a camera. Where they were not sure, the field is left for you. You can change any of it.")
                    .font(.footnote).foregroundStyle(FC.label2)
            }
            HStack(spacing: 10) {
                if !fill.isEmpty {
                    Button("Fill in", action: fillIn).buttonStyle(.fc(.filled, size: .medium, fullWidth: false))
                }
                if filled < noted {
                    Button(filled > 0 ? "Dismiss the rest" : "Dismiss", action: dismiss).buttonStyle(.fc(.gray, size: .medium, fullWidth: false))
                }
            }
            .disabled(busy)
        }
    }

    private var summary: String {
        if !fill.isEmpty {
            let count = fill.used.count
            let blocks = workout.items.filter { fill.items[$0.id] != nil }.map(\.title)
            return "The cameras noted \(count) \(count == 1 ? "set" : "sets") for this workout: \(blocks.joined(separator: ", "))."
        }
        if filled > 0 {
            return filled == noted
                ? "Filled in. Check the numbers, then save."
                : "Filled in. Check the numbers, then save. The other sets the cameras noted are listed below."
        }
        return "The cameras noted \(noted) \(noted == 1 ? "set" : "sets") today. None of them matches an empty block of this workout, so nothing is filled in. They are listed below."
    }
}

/// Everything the cameras noted today, in the order it happened, with the rest between sets.
/// Read-only: it shows, and the athlete decides what to type.
struct TrackedSessionCard: View {
    /// Missing only where a picture of the card is drawn without an account.
    @Environment(AppModel.self) private var model: AppModel?
    let sets: [VisionSet]
    /// The ones with no place in the log being filled in.
    let notInLog: Set<UUID>
    let unit: LoadUnit
    let timeZone: TimeZone
    /// Heart rate during each set and during the rest before it, keyed by the set. Passed in only
    /// to draw a picture of the card; otherwise it is read from Apple Health.
    var heart: [UUID: HeartRateReading] = [:]
    var restHeart: [UUID: HeartRateReading] = [:]
    var maxHeartRate: Int?

    @State private var readHeart: [UUID: HeartRateReading] = [:]
    @State private var readRestHeart: [UUID: HeartRateReading] = [:]

    var body: some View {
        let timeline = VisionTimeline(sets: sets)
        let during = heart.merging(readHeart) { _, read in read }
        let resting = restHeart.merging(readRestHeart) { _, read in read }
        let maximum = maxHeartRate ?? model.flatMap { VisionEffort.estimatedMaxHeartRate(dateOfBirth: $0.profile?.dateOfBirth, today: $0.today) }
        FCard {
            Eyebrow(text: "Tracked session")
            HStack(spacing: 8) {
                tile("Work", Format.duration(timeline.workSeconds.rounded()))
                tile("Rest", Format.duration(timeline.restSeconds.rounded()))
                tile("Usual rest", timeline.averageRest.map { Format.duration($0.rounded()) } ?? "—")
            }
            ForEach(Array(timeline.entries.enumerated()), id: \.element.id) { index, entry in
                if let rest = entry.rest {
                    restRow(rest, recovery: VisionEffort.recovery(after: index > 0 ? during[timeline.entries[index - 1].id] : nil, rest: resting[entry.id]))
                } else if index > 0 {
                    FC.separator.frame(height: 0.5)
                }
                setRow(entry.observed, reading: during[entry.id], maximum: maximum)
            }
            if !notInLog.isEmpty {
                Text("Sets marked “Not in log” did not match an empty block of this workout, so they are not in your log. Type them in if you want to keep them.")
                    .font(.footnote).foregroundStyle(FC.label2)
            }
            if !during.isEmpty || !resting.isEmpty {
                Text(heartNote(estimated: maximum != nil)).font(.footnote).foregroundStyle(FC.label2)
            }
        }
        .task(id: sets.map(\.id)) { await read(timeline.entries) }
    }

    private func tile(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.headline.monospacedDigit())
            Text(label).font(.caption).foregroundStyle(FC.label2)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(FC.bg3, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private func setRow(_ set: VisionSet, reading: HeartRateReading?, maximum: Int?) -> some View {
        let numbers = set.summary(unit: unit)
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(set.name).font(.subheadline.weight(.semibold))
                Text([DateText.time(set.startedAt, in: timeZone), numbers.isEmpty ? nil : numbers, Format.duration(set.seconds.rounded())].compactMap { $0 }.joined(separator: " · "))
                    .font(.footnote.monospacedDigit()).foregroundStyle(FC.label2)
                if let reading {
                    Label(heartText(reading, maximum: maximum), systemImage: "heart.fill")
                        .font(.footnote.monospacedDigit()).foregroundStyle(FC.red)
                }
            }
            Spacer(minLength: 8)
            if notInLog.contains(set.id) { Chip(text: "Not in log", color: FC.orange) }
        }
    }

    private func heartNote(estimated: Bool) -> String {
        let note = "Heart rate is read from Apple Health on this phone and is not sent anywhere. A watch records it every few seconds only while a workout is running on it."
        return estimated ? note + " Percent of max is an estimate from your age." : note
    }

    private func heartText(_ reading: HeartRateReading, maximum: Int?) -> String {
        var text = "\(Int(reading.average.rounded())) avg · \(Int(reading.peak.rounded())) peak bpm"
        if let percent = VisionEffort.percent(heartRate: reading.peak, of: maximum) { text += " · about \(percent)% of max" }
        return text
    }

    private func restRow(_ rest: DateInterval, recovery: Int?) -> some View {
        var text = "Rest \(Format.duration(rest.duration.rounded()))"
        if let recovery { text += " · heart rate down \(recovery) bpm" }
        return HStack(spacing: 6) {
            Image(systemName: "pause.fill").font(.system(size: 9, weight: .bold))
            Text(text).font(.caption.monospacedDigit())
        }
        .foregroundStyle(FC.label3)
        .padding(.leading, 2)
        .accessibilityElement(children: .combine)
    }

    /// Read when shown and kept only while the card is on screen.
    private func read(_ entries: [VisionTimeline.Entry]) async {
        guard let model, let user = model.backend.currentUserID, model.health.isOn(for: user) else { return }
        for entry in entries {
            if Task.isCancelled { return }
            if let reading = await model.health.heartRate(during: entry.observed.interval, user: user) { readHeart[entry.id] = reading }
            if let rest = entry.rest, let reading = await model.health.heartRate(during: rest, user: user) { readRestHeart[entry.id] = reading }
        }
    }
}

/// Today's cameras, on the Today page: nothing for anyone who has not agreed; otherwise where the
/// visit stands and a way to say "I'm here" or "stop".
struct CameraTodayCard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var status: VisionStatus?
    @State private var working = false
    @State private var error: String?
    /// The area the athlete last said they were at, until a camera has found them.
    @State private var asked: String?
    @State private var moving = false

    private struct Reload: Equatable {
        let revision: Int
        let active: Bool
    }

    private var isShown: Bool { status.map { $0.enabled && $0.tracking } ?? false }

    var body: some View {
        // A stack rather than a group: an empty group has nothing for the tasks below to run on.
        VStack(spacing: 0) {
            if let status, isShown { card(status) }
        }
        // The page puts a gap before every card. One that shows nothing gives it back.
        .padding(.top, isShown ? 0 : -16)
        .task(id: Reload(revision: model.revision, active: scenePhase == .active)) {
            guard scenePhase == .active else { return }
            await load()
        }
        // After "I'm at…", look again every few seconds for a minute to see whether a camera has them.
        .task(id: asked) {
            guard asked != nil else { return }
            for _ in 0..<12 {
                try? await Task.sleep(for: .seconds(5))
                if Task.isCancelled { return }
                await load()
                if status?.session?.following == true {
                    asked = nil
                    return
                }
            }
        }
    }

    @ViewBuilder private func card(_ status: VisionStatus) -> some View {
        FCard {
            HStack {
                Eyebrow(text: "Camera tracking", color: FC.indigo)
                Spacer()
                Image(systemName: "video.fill").font(.footnote).foregroundStyle(FC.indigo).accessibilityHidden(true)
            }
            if let visit = status.session {
                if visit.following && !moving {
                    Text("Cameras are following you").font(.headline)
                    Text("They note your sets as you train. Open your workout log afterwards to see them.").font(.footnote).foregroundStyle(FC.label2)
                    HStack(spacing: 10) {
                        if !status.zones.isEmpty {
                            Button("I moved") { moving = true }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false))
                        }
                        Button("Stop for today") { Task { await stop() } }.buttonStyle(.fc(.destructive, size: .medium, fullWidth: false))
                    }
                    .disabled(working)
                } else {
                    Text(visit.following ? "Where are you now?" : "Where are you?").font(.headline)
                    Text(prompt(following: visit.following, hasZones: !status.zones.isEmpty)).font(.footnote).foregroundStyle(FC.label2)
                    zoneButtons(status.zones)
                    HStack(spacing: 10) {
                        if visit.following {
                            Button("Never mind") { moving = false }.buttonStyle(.fc(.gray, size: .small, fullWidth: false))
                        }
                        Button("Stop for today") { Task { await stop() } }.buttonStyle(.fc(.destructive, size: .small, fullWidth: false))
                    }
                    .disabled(working)
                }
            } else {
                Text("Scan in to start").font(.headline)
                Text("Camera tracking starts when you scan your code at the front desk. Until then, nothing is noted.").font(.footnote).foregroundStyle(FC.label2)
            }
            ErrorText(message: error)
        }
    }

    private func prompt(following: Bool, hasZones: Bool) -> String {
        if let asked { return "Asked the camera at \(asked) to find you. Stay there for a moment." }
        if following { return "Say where you are now and the camera there will pick you up." }
        if hasZones { return "The cameras have not picked you up yet. Say where you are and the one there will look for you." }
        return "The cameras have not picked you up yet. They will when you step into an area they cover."
    }

    private func zoneButtons(_ zones: [VisionZone]) -> some View {
        // Two to a row: names such as "Rack 2" are short, and a row of many would not fit.
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(stride(from: 0, to: zones.count, by: 2)), id: \.self) { start in
                HStack(spacing: 8) {
                    zoneButton(zones[start])
                    if start + 1 < zones.count { zoneButton(zones[start + 1]) } else { Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                }
            }
        }
        .disabled(working)
    }

    private func zoneButton(_ zone: VisionZone) -> some View {
        Button { Task { await say(zone) } } label: {
            Text("I’m at \(zone.name)").frame(maxWidth: .infinity)
        }
        .buttonStyle(.fc(.gray, size: .medium))
    }

    private func load() async {
        guard let gym = model.gym?.id else { return }
        // A failure leaves what was there: this card is an extra, not something to show an error for.
        if let fresh = try? await model.backend.myVision(gymID: gym) { status = fresh }
    }

    private func say(_ zone: VisionZone) async {
        working = true
        error = nil
        defer { working = false }
        do {
            try await model.backend.requestVisionLink(zoneID: zone.id)
            Haptics.tap()
            asked = zone.name
            moving = false
            await load()
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func stop() async {
        working = true
        error = nil
        defer { working = false }
        do {
            try await model.backend.endVisionSession()
            asked = nil
            moving = false
            await load()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}
