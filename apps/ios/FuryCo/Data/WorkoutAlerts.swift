import ActivityKit
import AVFoundation
import Foundation
import FuryCore
import UserNotifications

/// Everything a live workout does outside its own screen: sounds, haptics, the lock screen, and a
/// notification for when a rest or a clock ends while the app is in the background.
@MainActor
final class WorkoutAlerts {
    static let soundKey = "workoutSound"
    private static let restID = "live-workout-rest"
    private static let clockID = "live-workout-clock"

    private var activity: Activity<WorkoutActivityAttributes>?
    private var published: WorkoutActivityAttributes.ContentState?
    private var players: [WorkoutClock.Cue: AVAudioPlayer] = [:]

    func begin() {
        Task { _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) }
        // Plays over the athlete's music rather than stopping it.
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        for (cue, tone) in Self.tones where players[cue] == nil {
            players[cue] = try? AVAudioPlayer(data: Tone.wav(frequency: tone.frequency, seconds: tone.seconds))
            players[cue]?.prepareToPlay()
        }
    }

    func play(_ cue: WorkoutClock.Cue) {
        switch cue {
        case .tick: Haptics.tick()
        case .work, .rest: Haptics.strong()
        case .finish: Haptics.success()
        }
        guard Self.soundOn, let player = players[cue] else { return }
        player.currentTime = 0
        player.play()
    }

    private static var soundOn: Bool { UserDefaults.standard.object(forKey: soundKey) as? Bool ?? true }

    private static let tones: [WorkoutClock.Cue: (frequency: Double, seconds: Double)] = [
        .tick: (880, 0.12), .work: (1320, 0.45), .rest: (660, 0.45), .finish: (1320, 1.0),
    ]

    /// Brings the lock screen and the pending notifications in line with the session.
    func publish(_ draft: LogDraft, workout: Workout, now: Date = Date()) {
        guard let live = draft.live, let state = Self.state(draft, workout: workout) else { return }

        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [Self.restID, Self.clockID])
        if let rest = live.rest { notify(Self.restID, title: "Rest is over", body: state.block, at: rest.endsAt, now: now) }
        for item in workout.items {
            guard let clock = WorkoutClock(item: item), let end = live.clocks[item.id]?.endsAt(clock: clock) else { continue }
            notify(Self.clockID, title: "Time!", body: "\(item.title) · \(clock.name) is done.", at: end, now: now)
        }

        guard state != published else { return }
        let content = ActivityContent(state: state, staleDate: nil)
        if let activity {
            Task { await activity.update(content) }
        } else if ActivityAuthorizationInfo().areActivitiesEnabled {
            // One left over from before the app was closed would otherwise sit beside the new one.
            Self.endActivities()
            activity = try? Activity.request(attributes: WorkoutActivityAttributes(workout: workout.title), content: content)
        }
        published = state
    }

    private func notify(_ id: String, title: String, body: String, at date: Date, now: Date) {
        let delay = date.timeIntervalSince(now)
        guard delay > 0.5 else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = Self.soundOn ? .default : nil
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger), withCompletionHandler: nil)
    }

    func end() {
        activity = nil
        published = nil
        Self.endAll()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// Also used when there is no session on screen: after signing out, or when a log is saved from the form.
    static func endAll() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [restID, clockID])
        endActivities()
    }

    private static func endActivities() {
        for activity in Activity<WorkoutActivityAttributes>.activities {
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
        }
    }

    /// The one thing worth showing at a glance: a rest, else a clock in use, else the block and time so far.
    static func state(_ draft: LogDraft, workout: Workout) -> WorkoutActivityAttributes.ContentState? {
        guard let live = draft.live, !workout.items.isEmpty else { return nil }
        func name(_ index: Int) -> String { "\(BlockLetter.at(index)) · \(workout.items[index].title)" }
        let current = min(live.blockIndex, workout.items.count - 1)
        if let rest = live.rest {
            let resting = workout.items.firstIndex { $0.id == rest.itemID } ?? current
            return .init(block: name(resting), label: "Rest", isRest: true, start: rest.startedAt, end: rest.endsAt)
        }
        for (index, item) in workout.items.enumerated() {
            guard let clock = WorkoutClock(item: item), let run = live.clocks[item.id], !run.isStopped else { continue }
            if let pausedAt = run.pausedAt {
                let elapsed = max(run.elapsed(at: pausedAt), 0)
                return .init(block: name(index), label: "\(clock.name) · Paused", start: run.startedAt,
                             frozen: Format.duration((clock.total.map { $0 - elapsed } ?? elapsed).rounded()))
            }
            return .init(block: name(index), label: [clock.name, clock.detail].compactMap { $0 }.joined(separator: " · "), start: run.startedAt, end: run.endsAt(clock: clock))
        }
        return .init(block: name(current), label: "In progress", start: live.startedAt)
    }
}

enum BlockLetter {
    static func at(_ index: Int) -> String { String(UnicodeScalar(UInt8(65 + index % 26))) }
}

/// A short sine tone as a WAV file in memory, so the app ships no sound files.
enum Tone {
    static func wav(frequency: Double, seconds: Double, rate: Int = 44_100) -> Data {
        let count = Int(seconds * Double(rate))
        var data = Data()
        func append<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        data.append(contentsOf: Array("RIFF".utf8)); append(UInt32(36 + count * 2)); data.append(contentsOf: Array("WAVEfmt ".utf8))
        append(UInt32(16)); append(UInt16(1)); append(UInt16(1)); append(UInt32(rate)); append(UInt32(rate * 2)); append(UInt16(2)); append(UInt16(16))
        data.append(contentsOf: Array("data".utf8)); append(UInt32(count * 2))
        let fade = Double(rate) * 0.01
        for sample in 0..<count {
            // Fading the ends avoids a click.
            let envelope = min(1, Double(sample) / fade, Double(count - sample) / fade)
            append(Int16(sin(2 * .pi * frequency * Double(sample) / Double(rate)) * envelope * 0.6 * Double(Int16.max)))
        }
        return data
    }
}
