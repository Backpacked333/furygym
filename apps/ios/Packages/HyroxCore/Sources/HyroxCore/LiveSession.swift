import Foundation

/// How the athlete did the workout: as written, or adjusted.
public enum WorkoutTier: String, UnknownTolerant {
    case rx, scaled, unknown

    public var label: String {
        switch self {
        case .rx: return "Rx"
        case .scaled: return "Scaled"
        case .unknown: return ""
        }
    }
}

/// Where an athlete is in a live workout. Kept inside the log draft, so one file on the phone holds
/// both what they have typed and what they were doing when the app was closed.
public struct LiveSession: Codable, Equatable, Sendable {
    /// For the "Resume workout" card, which has only the draft to go on.
    public var title: String
    public var startedAt: Date
    public var blockIndex = 0
    /// Sets ticked off, by block.
    public var completedSets: [UUID: Set<Int>] = [:]
    public var clocks: [UUID: ClockRun] = [:]
    public var rest: Rest?
    /// Set once the athlete has finished and only the check of the results is left.
    public var finishedAt: Date?

    public struct Rest: Codable, Equatable, Sendable {
        /// The block it belongs to: the athlete may look at another one meanwhile.
        public var itemID: UUID
        public var startedAt: Date
        public var endsAt: Date

        public func remaining(at now: Date) -> TimeInterval { max(endsAt.timeIntervalSince(now), 0) }
        public var length: TimeInterval { max(endsAt.timeIntervalSince(startedAt), 1) }
    }

    /// Longer than this and the app was left open, not trained with, so no length is recorded.
    public static let longestSession: TimeInterval = 4 * 3600
}

extension WorkoutItem {
    /// The coach's scaled version, when the athlete is doing that instead of what is written.
    public func scaledInstructions(for tier: WorkoutTier?) -> String? {
        guard tier == .scaled, let scaling, !scaling.isEmpty else { return nil }
        return scaling
    }
}

extension LogDraft {
    /// Begins a live workout, or picks up the one already under way. Blocks with a target number of
    /// sets get that many rows; the rows stay empty until each set is done.
    public mutating func startLive(workout: Workout, now: Date) {
        let resuming = live != nil
        if live == nil { live = LiveSession(title: workout.title, startedAt: now) }
        // Going back to a finished workout: the time since then was not training.
        if let finishedAt = live?.finishedAt {
            live?.startedAt.addTimeInterval(max(now.timeIntervalSince(finishedAt), 0))
            live?.finishedAt = nil
        }
        durationSeconds = nil
        for item in workout.items where LogForm.allowsMultipleSets(item) {
            let wanted = min(max(item.targetSets ?? 1, 1), 50)
            var sets = items[item.id] ?? []
            // On the way back in, sets the athlete removed stay removed.
            if !resuming || sets.isEmpty { while sets.count < wanted { sets.append(SetDraft()) } }
            items[item.id] = sets
            // Sets can also be removed while checking the results.
            live?.completedSets[item.id]?.formIntersection(sets.indices)
        }
        // The coach may have removed blocks since the session was started.
        let block = min(live?.blockIndex ?? 0, max(workout.items.count - 1, 0))
        live?.blockIndex = block
        updatedAt = now
    }

    /// What to put in a set the athlete ticks off without typing: the set before it, else the coach's
    /// target, else what they did last time.
    public func suggestedSet(for item: WorkoutItem, index: Int, target: LoadTarget?, last: LastPerformance?) -> SetDraft {
        var suggestion = SetDraft()
        let earlier = (items[item.id] ?? []).prefix(max(index, 0)).last { !$0.isEmpty }
        if item.metrics.contains(.load) {
            if let load = earlier?.load, !load.isEmpty {
                suggestion.load = load
            } else if let target, target.unit == loadUnit, item.scaledInstructions(for: tier) == nil {
                // The coach's percentage is for the workout as written, not for the scaled version.
                suggestion.load = Format.number(target.low)
            } else if let last, item.targetPercentLow == nil {
                // With a percentage but no max to work from, last time's weight would be a guess.
                suggestion.load = Format.number(TrainingMath.displayLoad(kilograms: last.loadKg, unit: loadUnit))
            }
        }
        if item.metrics.contains(.reps) {
            if let reps = item.targetReps {
                suggestion.reps = String(reps)
            } else if let reps = earlier?.reps, !reps.isEmpty {
                suggestion.reps = reps
            } else if let reps = last?.reps, item.metrics.contains(.load) {
                suggestion.reps = String(reps)
            }
        }
        return suggestion
    }

    public func isSetDone(_ item: WorkoutItem, _ index: Int) -> Bool {
        live?.completedSets[item.id]?.contains(index) ?? false
    }

    /// Ticks off a set, filling whatever was left blank from the suggestion, and starts the rest.
    /// Returns false, changing nothing, when there is still nothing to record.
    @discardableResult
    public mutating func completeSet(_ item: WorkoutItem, index: Int, suggestion: SetDraft, now: Date) -> Bool {
        guard live != nil, var sets = items[item.id], sets.indices.contains(index) else { return false }
        if sets[index].load.isEmpty { sets[index].load = suggestion.load }
        if sets[index].reps.isEmpty { sets[index].reps = suggestion.reps }
        guard !sets[index].load.isEmpty || !sets[index].reps.isEmpty else { return false }
        items[item.id] = sets
        live?.completedSets[item.id, default: []].insert(index)
        let done = live?.completedSets[item.id] ?? []
        let allDone = sets.indices.allSatisfy(done.contains)
        // A clock already says when to work and when to rest.
        let clockRunning = live?.clocks[item.id].map { !$0.isStopped } ?? false
        if let seconds = item.restSeconds, seconds > 0, !allDone, !clockRunning {
            live?.rest = LiveSession.Rest(itemID: item.id, startedAt: now, endsAt: now.addingTimeInterval(Double(seconds)))
        } else {
            live?.rest = nil
        }
        updatedAt = now
        return true
    }

    /// Un-ticks a set. What was recorded is cleared too, so a set not done is never submitted.
    public mutating func reopenSet(_ item: WorkoutItem, index: Int, now: Date) {
        guard items[item.id]?.indices.contains(index) == true else { return }
        live?.completedSets[item.id]?.remove(index)
        items[item.id]?[index].load = ""
        items[item.id]?[index].reps = ""
        live?.rest = nil
        updatedAt = now
    }

    public mutating func addSet(_ item: WorkoutItem, now: Date) {
        items[item.id, default: []].append(SetDraft())
        updatedAt = now
    }

    public mutating func removeLastSet(_ item: WorkoutItem, now: Date) {
        guard let count = items[item.id]?.count, count > 1 else { return }
        items[item.id]?.removeLast()
        live?.completedSets[item.id]?.remove(count - 1)
        // It may have been the set they were resting for.
        if live?.rest?.itemID == item.id, isBlockDone(item) { live?.rest = nil }
        updatedAt = now
    }

    public mutating func extendRest(by seconds: TimeInterval, now: Date) {
        guard let rest = live?.rest, rest.endsAt > now else { return }
        live?.rest?.endsAt = rest.endsAt.addingTimeInterval(seconds)
        updatedAt = now
    }

    public mutating func startClock(_ item: WorkoutItem, now: Date) {
        live?.clocks[item.id] = ClockRun(now: now)
        live?.rest = nil
        updatedAt = now
    }

    /// Stops a block's clock. Finishing a For Time piece records the time; running into the cap does
    /// not, because the work was not finished and the cap would count as a result. Nor does stopping
    /// with `finished: false`.
    public mutating func stopClock(_ item: WorkoutItem, clock: WorkoutClock, now: Date, finished: Bool = true) {
        guard var run = live?.clocks[item.id], !run.isStopped else { return }
        run.stop(at: now, clock: clock)
        live?.clocks[item.id] = run
        let elapsed = run.elapsed(at: now)
        let capped = clock.total.map { elapsed >= $0 } ?? false
        if finished, clock.kind == .forTime, elapsed > 0, !capped, item.metrics.contains(.time) {
            if items[item.id]?.isEmpty ?? true { items[item.id] = [SetDraft()] }
            // To the tenth, rounded up: a time must never come out better than it was and take a record.
            items[item.id]?[0].time = Format.duration((elapsed * 10 - 0.001).rounded(.up) / 10)
        }
        updatedAt = now
    }

    /// Stops any clock that ran out while the app was closed.
    public mutating func settleClocks(workout: Workout, now: Date) {
        for item in workout.items {
            guard let clock = WorkoutClock(item: item), let run = live?.clocks[item.id], let end = run.endsAt(clock: clock), end <= now else { continue }
            stopClock(item, clock: clock, now: now)
        }
    }

    public func isBlockDone(_ item: WorkoutItem) -> Bool {
        if LogForm.allowsMultipleSets(item), WorkoutClock(item: item) == nil {
            let sets = items[item.id] ?? []
            return !sets.isEmpty && sets.indices.allSatisfy { isSetDone(item, $0) }
        }
        if let run = live?.clocks[item.id] { return run.isStopped }
        return items[item.id]?.contains { !$0.isEmpty } ?? false
    }

    /// Records how long the session took and moves on to checking the results.
    public mutating func finishLive(now: Date) {
        guard let live else { return }
        let length = now.timeIntervalSince(live.startedAt)
        durationSeconds = length > 0 && length <= LiveSession.longestSession ? Int(length.rounded()) : nil
        self.live?.rest = nil
        self.live?.finishedAt = now
        updatedAt = now
    }
}
