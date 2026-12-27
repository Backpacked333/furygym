import Foundation
import HyroxCore
import Observation

/// Runs one live workout: keeps the time, saves every change to the phone, and tells `alerts`
/// what happened. The rules themselves are in HyroxCore.
@MainActor
@Observable
final class LiveWorkoutController {
    let workout: Workout
    let last: [UUID: LastPerformance]
    private(set) var draft: LogDraft
    /// Moves about ten times a second while something is being timed. Only small views read it.
    private(set) var now: Date
    private(set) var targets: [UUID: LoadTarget] = [:]

    @ObservationIgnored private let samples: [LiftSample]
    @ObservationIgnored private let today: DayDate
    @ObservationIgnored private let drafts: any DraftStore
    @ObservationIgnored private let alerts: WorkoutAlerts?
    /// Once discarded, a late tick must not write the draft back.
    @ObservationIgnored private var discarded = false

    init(workout: Workout, draft: LogDraft, last: [UUID: LastPerformance], samples: [LiftSample], today: DayDate,
         drafts: any DraftStore, alerts: WorkoutAlerts?, now: Date = Date()) {
        self.workout = workout
        self.last = last
        self.samples = samples
        self.today = today
        self.drafts = drafts
        self.alerts = alerts
        self.now = now
        var started = draft
        // A finished workout goes straight to the check of its results, with its length kept.
        if draft.live?.finishedAt == nil {
            started.startLive(workout: workout, now: now)
            started.settleClocks(workout: workout, now: now)
        }
        if let rest = started.live?.rest, rest.endsAt <= now { started.live?.rest = nil }
        self.draft = started
        workOutTargets()
        drafts.save(started)
    }

    private func workOutTargets() {
        targets = workout.items.reduce(into: [:]) { result, item in
            result[item.id] = LoadTarget(item: item, samples: samples, unit: draft.loadUnit, today: today)
        }
    }

    // MARK: Reading

    var blockIndex: Int { draft.live?.blockIndex ?? 0 }
    var rest: LiveSession.Rest? { draft.live?.rest }

    /// The block whose clock is in use, running or paused.
    var activeClock: (index: Int, clock: WorkoutClock, run: ClockRun)? {
        for (index, item) in workout.items.enumerated() {
            if let run = draft.live?.clocks[item.id], !run.isStopped, let clock = WorkoutClock(item: item) { return (index, clock, run) }
        }
        return nil
    }

    /// A piece for time still being timed. Ending the workout does not say whether it was completed.
    var openPiece: WorkoutItem? {
        guard let active = activeClock, active.clock.kind == .forTime, active.run.elapsed(at: Date()) > 0 else { return nil }
        let item = workout.items[active.index]
        return item.metrics.contains(.time) ? item : nil
    }

    func previous(_ item: WorkoutItem) -> LastPerformance? { item.exerciseId.flatMap { last[$0] } }

    func suggestion(_ item: WorkoutItem, _ index: Int) -> SetDraft {
        draft.suggestedSet(for: item, index: index, target: targets[item.id], last: previous(item))
    }

    // MARK: Time

    /// Keeps time until the screen goes away.
    func run() async {
        alerts?.begin()
        alerts?.publish(draft, workout: workout)
        while !Task.isCancelled {
            tick(at: Date())
            let busy = rest != nil || activeClock?.run.isRunning == true
            try? await Task.sleep(for: .milliseconds(busy ? 100 : 500))
        }
    }

    func tick(at date: Date) {
        let before = now
        now = date
        // After the phone has been locked, catch up quietly: the notification already said so.
        let live = date.timeIntervalSince(before) < 1.5

        if let rest = draft.live?.rest {
            let left = Int(rest.remaining(at: date).rounded(.up))
            if left == 0 {
                if live { alerts?.play(.work) }
                change { $0.live?.rest = nil }
            } else if live, left <= 3, left != Int(rest.remaining(at: before).rounded(.up)) {
                alerts?.play(.tick)
            }
        }
        if let active = activeClock, active.run.isRunning {
            let reading = active.clock.reading(at: active.run.elapsed(at: date))
            if live, let cue = WorkoutClock.cue(from: active.clock.reading(at: active.run.elapsed(at: before)), to: reading) { alerts?.play(cue) }
            if reading.phase == .finished { change { $0.settleClocks(workout: workout, now: date) } }
        }
    }

    // MARK: Changing

    private func change(_ edit: (inout LogDraft) -> Void) {
        guard !discarded else { return }
        // Edits a copy: `edit` may read `draft` through this object while it runs.
        var next = draft
        edit(&next)
        next.updatedAt = Date()
        draft = next
        drafts.save(next)
        alerts?.publish(draft, workout: workout)
    }

    func show(_ index: Int) {
        guard workout.items.indices.contains(index), index != blockIndex else { return }
        change { $0.live?.blockIndex = index }
    }

    func edit(_ itemID: UUID, _ index: Int, _ value: SetDraft) {
        guard !discarded, let sets = draft.items[itemID], sets.indices.contains(index), sets[index] != value else { return }
        // Typing changes nothing on the lock screen, so this only saves.
        draft.items[itemID]?[index] = value
        draft.updatedAt = Date()
        drafts.save(draft)
    }

    func toggleSet(_ item: WorkoutItem, _ index: Int) {
        if draft.isSetDone(item, index) {
            change { $0.reopenSet(item, index: index, now: Date()) }
            Haptics.tick()
        } else {
            var done = false
            let suggestion = self.suggestion(item, index)
            change { done = $0.completeSet(item, index: index, suggestion: suggestion, now: Date()) }
            if done { Haptics.tap() }
        }
    }

    func addSet(_ item: WorkoutItem) { change { $0.addSet(item, now: Date()) } }
    func removeLastSet(_ item: WorkoutItem) { change { $0.removeLastSet(item, now: Date()) } }
    func extendRest() { change { $0.extendRest(by: 15, now: Date()) } }
    func skipRest() { change { $0.live?.rest = nil } }

    func startClock(_ item: WorkoutItem) {
        guard activeClock == nil else { return }
        Haptics.tap()
        change { $0.startClock(item, now: Date()) }
    }

    func togglePause(_ item: WorkoutItem) {
        Haptics.tick()
        change {
            if $0.live?.clocks[item.id]?.isPaused == true { $0.live?.clocks[item.id]?.resume(at: Date()) } else { $0.live?.clocks[item.id]?.pause(at: Date()) }
        }
    }

    func stopClock(_ item: WorkoutItem) {
        guard let clock = WorkoutClock(item: item) else { return }
        Haptics.success()
        change { $0.stopClock(item, clock: clock, now: Date()) }
    }

    func setTier(_ tier: WorkoutTier) { change { $0.tier = tier } }

    /// Pending notifications carry their own sound, so they are made again.
    func soundChanged() { alerts?.publish(draft, workout: workout) }

    // MARK: Ending

    /// `completedAt` is when a piece still being timed was completed; without it, no time is recorded.
    func finish(completedAt: Date? = nil) {
        Haptics.success()
        change { draft in
            if let active = activeClock {
                draft.stopClock(workout.items[active.index], clock: active.clock, now: completedAt ?? Date(), finished: completedAt != nil)
            }
            draft.finishLive(now: Date())
        }
        alerts?.end()
    }

    /// Back from the review, where the results may have been changed.
    func resume() {
        guard var saved = drafts.load(key: draft.key) else { return }
        saved.startLive(workout: workout, now: Date())
        draft = saved
        drafts.save(saved)
        workOutTargets()
    }

    func discard() {
        discarded = true
        alerts?.end()
        drafts.delete(key: draft.key)
    }
}
