import Foundation

/// The clock a coach set on a block. Everything it shows is worked out from how long it has been
/// running, never counted tick by tick, so it is still right after the phone has been locked.
public struct WorkoutClock: Hashable, Sendable {
    public enum Kind: String, Sendable {
        case amrap, emom, forTime = "for_time", intervals
    }

    /// Seconds of "get ready" before the clock starts.
    public static let leadIn: TimeInterval = 10

    public let kind: Kind
    /// AMRAP: the whole piece. For Time: the cap, if any. EMOM: one interval. Intervals: the work.
    public let seconds: TimeInterval?
    public let rounds: Int
    public let rest: TimeInterval

    public init(kind: Kind, seconds: TimeInterval?, rounds: Int = 1, rest: TimeInterval = 0) {
        self.kind = kind
        self.seconds = seconds
        self.rounds = max(rounds, 1)
        self.rest = max(rest, 0)
    }

    /// Nil when the block has no clock, or one this version of the app does not know.
    public init?(item: WorkoutItem) {
        guard let kind = item.timerKind.flatMap(Kind.init(rawValue:)) else { return nil }
        if kind != .forTime && (item.timerSeconds ?? 0) <= 0 { return nil }
        self.init(kind: kind, seconds: item.timerSeconds.map(Double.init), rounds: item.timerRounds ?? 1, rest: Double(item.timerRestSeconds ?? 0))
    }

    /// How long the clock runs, or nil for a For Time with no cap. The last rest is not waited out.
    public var total: TimeInterval? {
        guard let seconds else { return nil }
        switch kind {
        case .amrap, .forTime: return seconds
        case .emom: return seconds * Double(rounds)
        case .intervals: return (seconds + rest) * Double(rounds) - rest
        }
    }

    public var name: String {
        switch kind {
        case .amrap: return "AMRAP"
        case .emom: return "EMOM"
        case .forTime: return "For Time"
        case .intervals: return "Intervals"
        }
    }

    /// "12:00", "10 × 1:00", "8 × 0:40 / 0:20 rest", "Cap 20:00"
    public var detail: String? {
        guard let seconds else { return nil }
        let length = Format.duration(seconds)
        switch kind {
        case .amrap: return length
        case .forTime: return "Cap \(length)"
        case .emom: return "\(rounds) × \(length)"
        case .intervals: return "\(rounds) × \(length)" + (rest > 0 ? " / \(Format.duration(rest)) rest" : "")
        }
    }

    public struct Reading: Equatable, Sendable {
        public enum Phase: Equatable, Sendable { case ready, work, rest, finished }
        public let phase: Phase
        /// The current round, from 1.
        public let round: Int
        /// Seconds left in this phase; nil when nothing is counting down.
        public let remaining: TimeInterval?
        /// Seconds since the clock started; zero while getting ready.
        public let elapsed: TimeInterval

        /// Whole seconds left as a countdown shows them: 0.4 s left still reads 1.
        public var secondsLeft: Int? { remaining.map { Int($0.rounded(.up)) } }
    }

    /// What the clock shows `elapsed` seconds after its start; negative while getting ready.
    public func reading(at elapsed: TimeInterval) -> Reading {
        if elapsed < 0 { return Reading(phase: .ready, round: 1, remaining: -elapsed, elapsed: 0) }
        if let total, elapsed >= total { return Reading(phase: .finished, round: rounds, remaining: 0, elapsed: total) }
        guard let seconds else { return Reading(phase: .work, round: 1, remaining: nil, elapsed: elapsed) }
        switch kind {
        case .amrap, .forTime:
            return Reading(phase: .work, round: 1, remaining: seconds - elapsed, elapsed: elapsed)
        case .emom, .intervals:
            let cycle = seconds + (kind == .intervals ? rest : 0)
            let index = min(Int(elapsed / cycle), rounds - 1)
            let into = elapsed - Double(index) * cycle
            return into < seconds
                ? Reading(phase: .work, round: index + 1, remaining: seconds - into, elapsed: elapsed)
                : Reading(phase: .rest, round: index + 1, remaining: cycle - into, elapsed: elapsed)
        }
    }

    /// A sound and tap to give when the clock moves from one reading to the next.
    public enum Cue: Equatable, Sendable { case tick, work, rest, finish }

    public static func cue(from old: Reading, to new: Reading) -> Cue? {
        if old.phase != new.phase || old.round != new.round {
            switch new.phase {
            case .work: return .work
            case .rest: return .rest
            case .finished: return .finish
            case .ready: return nil
            }
        }
        guard let left = new.secondsLeft, left != old.secondsLeft, (1...3).contains(left) else { return nil }
        return .tick
    }
}

/// One use of a clock: when it was started, paused and stopped.
public struct ClockRun: Codable, Equatable, Sendable {
    public private(set) var startedAt: Date
    public private(set) var pausedAt: Date?
    /// Set when the athlete stops the clock or it runs out: the seconds it had been running.
    public private(set) var stoppedElapsed: TimeInterval?

    /// Starts with the lead-in, so work begins `leadIn` seconds after `now`.
    public init(now: Date) {
        startedAt = now.addingTimeInterval(WorkoutClock.leadIn)
    }

    public var isPaused: Bool { pausedAt != nil && stoppedElapsed == nil }
    public var isStopped: Bool { stoppedElapsed != nil }
    public var isRunning: Bool { !isPaused && !isStopped }

    /// Negative while getting ready.
    public func elapsed(at now: Date) -> TimeInterval {
        stoppedElapsed ?? (pausedAt ?? now).timeIntervalSince(startedAt)
    }

    public mutating func pause(at now: Date) {
        if isRunning { pausedAt = now }
    }

    public mutating func resume(at now: Date) {
        guard isPaused, let pausedAt else { return }
        startedAt = startedAt.addingTimeInterval(max(now.timeIntervalSince(pausedAt), 0))
        self.pausedAt = nil
    }

    public mutating func stop(at now: Date, clock: WorkoutClock) {
        guard !isStopped else { return }
        stoppedElapsed = min(max(elapsed(at: now), 0), clock.total ?? .infinity)
        pausedAt = nil
    }

    /// When a running clock will run out; nil if it is not running or has no end.
    public func endsAt(clock: WorkoutClock) -> Date? {
        guard isRunning, let total = clock.total else { return nil }
        return startedAt.addingTimeInterval(total)
    }
}
