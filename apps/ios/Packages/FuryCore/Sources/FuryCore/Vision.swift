import Foundation

// Camera tracking: what the gym's cameras noted about an athlete who agreed to it.
// The cameras write sets on the server; the app only reads them, offers them to the log, and asks
// the athlete wherever the cameras were not sure.

// MARK: What the server sends

/// The wording an athlete agrees to, as the gym published it.
public struct VisionPolicy: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var title: String
    public var body: String
    public var version: Int

    public init(id: UUID, title: String, body: String, version: Int) {
        self.id = id
        self.title = title
        self.body = body
        self.version = version
    }
}

/// The published wording for each kind of agreement. A kind is missing until the gym publishes it.
public struct VisionPolicies: Codable, Hashable, Sendable {
    public var tracking: VisionPolicy?
    public var face: VisionPolicy?

    public init(tracking: VisionPolicy? = nil, face: VisionPolicy? = nil) {
        self.tracking = tracking
        self.face = face
    }
}

/// Today's visit as the cameras know it. It starts when the athlete scans in at the desk.
public struct VisionVisit: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var openedAt: Date
    /// False until a camera has picked the athlete up.
    public var following: Bool

    public init(id: UUID, openedAt: Date, following: Bool) {
        self.id = id
        self.openedAt = openedAt
        self.following = following
    }
}

/// An area of the gym floor a camera covers.
public struct VisionZone: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var name: String
    public var kind: String

    public init(id: UUID, name: String, kind: String) {
        self.id = id
        self.name = name
        self.kind = kind
    }
}

/// What `my_vision` returns: whether the gym offers camera tracking and where this athlete stands.
public struct VisionStatus: Codable, Hashable, Sendable {
    /// The gym has switched cameras on and published the wording to agree to.
    public var enabled: Bool
    public var retentionDays: Int
    public var policies: VisionPolicies
    /// The athlete has agreed to being tracked, and has not withdrawn.
    public var tracking: Bool
    /// The athlete has also agreed to being recognised from a photo.
    public var face: Bool
    public var hasPhoto: Bool
    public var session: VisionVisit?
    public var zones: [VisionZone]

    public init(enabled: Bool, retentionDays: Int, policies: VisionPolicies = VisionPolicies(), tracking: Bool = false, face: Bool = false,
                hasPhoto: Bool = false, session: VisionVisit? = nil, zones: [VisionZone] = []) {
        self.enabled = enabled
        self.retentionDays = retentionDays
        self.policies = policies
        self.tracking = tracking
        self.face = face
        self.hasPhoto = hasPhoto
        self.session = session
        self.zones = zones
    }

    /// Camera tracking is something this athlete can be offered.
    public var canOffer: Bool { enabled && policies.tracking != nil }
}

public enum VisionConsentKind: String, Codable, CaseIterable, Sendable {
    case tracking, face
}

public enum VisionSetStatus: String, UnknownTolerant, Hashable {
    case pending, used, dismissed, unknown
}

/// One set the cameras noted (`vision_sets`). Every number is optional: a camera that could not
/// read the plates sends no load rather than a guess.
public struct VisionSet: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var sessionId: UUID?
    public var zoneId: UUID?
    public var exerciseId: UUID?
    public var exerciseKey: String
    public var startedAt: Date
    public var endedAt: Date
    public var reps: Int?
    public var loadKg: Double?
    public var distanceM: Double?
    public var exerciseConfidence: Double?
    public var repsConfidence: Double?
    public var loadConfidence: Double?
    public var status: VisionSetStatus

    public init(id: UUID, sessionId: UUID? = nil, zoneId: UUID? = nil, exerciseId: UUID? = nil, exerciseKey: String, startedAt: Date, endedAt: Date,
                reps: Int? = nil, loadKg: Double? = nil, distanceM: Double? = nil, exerciseConfidence: Double? = nil, repsConfidence: Double? = nil,
                loadConfidence: Double? = nil, status: VisionSetStatus = .pending) {
        self.id = id
        self.sessionId = sessionId
        self.zoneId = zoneId
        self.exerciseId = exerciseId
        self.exerciseKey = exerciseKey
        self.startedAt = startedAt
        self.endedAt = endedAt
        self.reps = reps
        self.loadKg = loadKg
        self.distanceM = distanceM
        self.exerciseConfidence = exerciseConfidence
        self.repsConfidence = repsConfidence
        self.loadConfidence = loadConfidence
        self.status = status
    }

    /// "back_squat" → "Back squat"
    public var name: String { VisionText.exerciseName(exerciseKey) }

    public var seconds: TimeInterval { max(endedAt.timeIntervalSince(startedAt), 0) }

    /// From the first to the last moment of the set, for reading heart rate.
    public var interval: DateInterval { DateInterval(start: startedAt, end: max(endedAt, startedAt)) }

    /// The reps, when the cameras were sure enough to put them in the log.
    public var sureReps: Int? {
        guard let reps, reps > 0, (repsConfidence ?? 0) >= VisionFill.repsConfidence else { return nil }
        return reps
    }

    /// The load, when the cameras were sure enough to put it in the log.
    public var sureLoadKg: Double? {
        guard let loadKg, loadKg > 0, (loadConfidence ?? 0) >= VisionFill.loadConfidence else { return nil }
        return loadKg
    }

    /// The cameras were sure enough which exercise this was to match it to a block of the workout.
    public var sureExercise: Bool { (exerciseConfidence ?? 0) >= VisionFill.exerciseConfidence }

    /// "5 × 225 lb", "5 reps", "500 m" or "" when the cameras noted no numbers.
    public func summary(unit: LoadUnit) -> String {
        var parts: [String] = []
        if let reps, let loadKg {
            parts.append("\(reps) × \(Format.load(TrainingMath.displayLoad(kilograms: loadKg, unit: unit), unit: unit.rawValue))")
        } else if let reps {
            parts.append(reps == 1 ? "1 rep" : "\(reps) reps")
        } else if let loadKg {
            parts.append(Format.load(TrainingMath.displayLoad(kilograms: loadKg, unit: unit), unit: unit.rawValue))
        }
        if let distanceM { parts.append(Format.distance(meters: distanceM)) }
        return parts.joined(separator: " · ")
    }
}

public enum VisionText {
    /// A readable name for the key the cameras use: "back_squat" → "Back squat".
    public static func exerciseName(_ key: String) -> String {
        let words = key.split(separator: "_").map(String.init)
        guard let first = words.first else { return "Exercise" }
        return ([first.prefix(1).uppercased() + first.dropFirst()] + words.dropFirst()).joined(separator: " ")
    }

    /// The key a workout block's title would have: "Back Squat" → "back_squat".
    public static func key(forTitle title: String) -> String {
        var key = ""
        var gap = false
        for character in title.lowercased() {
            if character.isASCII, character.isLetter || character.isNumber {
                if gap, !key.isEmpty { key.append("_") }
                key.append(character)
                gap = false
            } else {
                gap = true
            }
        }
        return key
    }
}

// MARK: Filling the log

/// A field of a set the cameras filled in.
public enum VisionField: String, Codable, CaseIterable, Sendable {
    case load, sets, reps, time, distance
}

/// What "Fill in" would put in the log, and what it leaves for the athlete.
public struct VisionFillResult: Equatable, Sendable {
    /// The sets to put in each workout block, in the order they were done.
    public var items: [UUID: [SetDraft]] = [:]
    /// For each set above, which fields the cameras supplied. Anything else in the set is the
    /// app's usual suggestion or blank, and is the athlete's to check.
    public var marks: [UUID: [Set<VisionField>]] = [:]
    /// The observed sets that went into `items`, to mark as used once the log is saved.
    public var used: [UUID] = []
    /// Observed sets with no place in the log: another exercise, one the cameras were not sure
    /// of, or a block the athlete has already filled in. Shown read-only.
    public var unmatched: [VisionSet] = []

    public init() {}

    public var isEmpty: Bool { used.isEmpty }

    /// The draft with the camera's sets in place. Blocks the cameras did not see are left alone.
    public func applied(to draft: LogDraft, now: Date = Date()) -> LogDraft {
        guard !items.isEmpty else { return draft }
        var next = draft
        for (id, sets) in items { next.items[id] = sets }
        next.cameraSets = (draft.cameraSets ?? []) + used
        next.updatedAt = now
        return next
    }
}

public enum VisionFill {
    // Starting points, to be tuned against what the pilot's cameras actually get right.

    /// Below this the reps are left blank for the athlete to type.
    public static let repsConfidence = 0.6
    /// Below this the load is not taken from the cameras. Plates are easy to misread, and a wrong
    /// weight in a log is worse than a blank, so this is the strictest of the three.
    public static let loadConfidence = 0.8
    /// Below this the set is not matched to a block at all.
    public static let exerciseConfidence = 0.6
    /// A gap longer than this between two sets is a break, not rest.
    public static let longestRest: TimeInterval = 600

    /// Offers the pending observed sets to today's workout.
    ///
    /// Sets already put into this draft are left out. A set belongs to a block when it is the
    /// same exercise. Reps come from the cameras when they were sure; load only when they were
    /// very sure, otherwise it is the app's usual suggestion and is not marked as seen. Blocks the
    /// athlete has already typed in, and benchmarks, whose scores go on a leaderboard, are never
    /// filled.
    public static func fill(workout: Workout, sets: [VisionSet], draft: LogDraft, targets: [UUID: LoadTarget] = [:],
                            last: [UUID: LastPerformance] = [:]) -> VisionFillResult {
        var result = VisionFillResult()
        let taken = Set(draft.cameraSets ?? [])
        let pending = sets.filter { $0.status == .pending && !taken.contains($0.id) }.sorted { $0.startedAt < $1.startedAt }
        let open = workout.items.filter { item in
            !item.recordedMetrics.isEmpty && !item.isBenchmark && (draft.items[item.id] ?? []).allSatisfy { $0.isEmpty }
        }

        // Which block each set belongs to. The same exercise in two blocks is taken in order: the
        // first block gets the sets its coach asked for, the next block the ones after.
        var assigned: [UUID: [VisionSet]] = [:]
        for set in pending {
            let candidates = set.sureExercise ? open.filter { matches($0, set) } : []
            guard let item = candidates.first(where: { item in
                guard let wanted = item.targetSets, item.id != candidates.last?.id else { return true }
                return (assigned[item.id]?.count ?? 0) < wanted
            }) else {
                result.unmatched.append(set)
                continue
            }
            assigned[item.id, default: []].append(set)
        }

        var working = draft
        for item in open {
            guard let observed = assigned[item.id], !observed.isEmpty else { continue }
            let previous = item.exerciseId.flatMap { last[$0] }
            var filled: [SetDraft] = []
            var marks: [Set<VisionField>] = []

            if LogForm.allowsMultipleSets(item) {
                working.items[item.id] = []
                for (index, set) in observed.enumerated() {
                    let suggestion = working.suggestedSet(for: item, index: index, target: targets[item.id], last: previous)
                    let (entry, seen) = entry(for: set, item: item, unit: draft.loadUnit, suggestion: suggestion)
                    working.items[item.id]?.append(entry)
                    filled.append(entry)
                    marks.append(seen)
                }
            } else if item.metrics.contains(.sets) {
                let (entry, seen) = summaryEntry(for: observed, item: item, unit: draft.loadUnit,
                                                 suggestion: working.suggestedSet(for: item, index: 0, target: targets[item.id], last: previous))
                filled = [entry]
                marks = [seen]
            } else if observed.count == 1, let (entry, seen) = singleEntry(for: observed[0], item: item) {
                filled = [entry]
                marks = [seen]
            } else {
                // Several sightings of a piece logged as one result: adding them up would be a guess.
                result.unmatched.append(contentsOf: observed)
                continue
            }
            result.items[item.id] = filled
            result.marks[item.id] = marks
            result.used.append(contentsOf: observed.map(\.id))
        }
        result.unmatched.sort { $0.startedAt < $1.startedAt }
        return result
    }

    static func matches(_ item: WorkoutItem, _ set: VisionSet) -> Bool {
        if let wanted = item.exerciseId, let seen = set.exerciseId { return wanted == seen }
        return VisionText.key(forTitle: item.title) == set.exerciseKey
    }

    /// One set of a block logged set by set.
    private static func entry(for set: VisionSet, item: WorkoutItem, unit: LoadUnit, suggestion: SetDraft) -> (SetDraft, Set<VisionField>) {
        var entry = SetDraft()
        var seen: Set<VisionField> = []
        if item.metrics.contains(.reps), let reps = set.sureReps {
            entry.reps = String(reps)
            seen.insert(.reps)
        }
        if item.metrics.contains(.load) {
            if let kilograms = set.sureLoadKg {
                entry.load = Format.number(TrainingMath.displayLoad(kilograms: kilograms, unit: unit))
                seen.insert(.load)
            } else {
                entry.load = suggestion.load
            }
        }
        if item.metrics.contains(.distance), let meters = set.distanceM, meters > 0 {
            entry.distance = Format.number(meters)
            entry.distanceUnit = .m
            seen.insert(.distance)
        }
        return (entry, seen)
    }

    /// A block logged as "sets × reps at a load" on one line. The count is what the cameras saw;
    /// reps and load are filled only when every set agreed.
    private static func summaryEntry(for observed: [VisionSet], item: WorkoutItem, unit: LoadUnit, suggestion: SetDraft) -> (SetDraft, Set<VisionField>) {
        var entry = SetDraft()
        var seen: Set<VisionField> = [.sets]
        entry.sets = String(observed.count)
        if item.metrics.contains(.reps) {
            let reps = observed.map(\.sureReps)
            if let first = reps[0], reps.allSatisfy({ $0 == first }) {
                entry.reps = String(first)
                seen.insert(.reps)
            }
        }
        if item.metrics.contains(.load) {
            let loads = observed.map { $0.sureLoadKg.map { TrainingMath.displayLoad(kilograms: $0, unit: unit) } }
            if let first = loads[0], loads.allSatisfy({ $0 == first }) {
                entry.load = Format.number(first)
                seen.insert(.load)
            } else {
                entry.load = suggestion.load
            }
        }
        return (entry, seen)
    }

    /// A piece logged as one result, such as a row for time. Nil when the cameras noted nothing it records.
    private static func singleEntry(for set: VisionSet, item: WorkoutItem) -> (SetDraft, Set<VisionField>)? {
        var entry = SetDraft()
        var seen: Set<VisionField> = []
        if item.metrics.contains(.time), set.seconds >= 1 {
            entry.time = Format.duration(set.seconds.rounded())
            seen.insert(.time)
        }
        if item.metrics.contains(.distance), let meters = set.distanceM, meters > 0 {
            entry.distance = Format.number(meters)
            entry.distanceUnit = .m
            seen.insert(.distance)
        }
        return seen.isEmpty ? nil : (entry, seen)
    }
}

// MARK: Work and rest

/// The observed sets in the order they happened, with the rest before each.
public struct VisionTimeline: Equatable, Sendable {
    public struct Entry: Equatable, Sendable, Identifiable {
        public let observed: VisionSet
        /// The gap since the set before, whatever it was. Nil for the first set and after a break.
        public let rest: DateInterval?
        /// The gap since the last set of the same exercise. Nil for the first, and after a break.
        public let restForExercise: TimeInterval?

        public var id: UUID { observed.id }
    }

    public let entries: [Entry]
    /// Time spent under the bar or on the machine.
    public let workSeconds: TimeInterval
    /// Time between sets, leaving out breaks.
    public let restSeconds: TimeInterval

    public init(sets: [VisionSet]) {
        let ordered = sets.sorted { $0.startedAt < $1.startedAt }
        var entries: [Entry] = []
        var lastOfExercise: [String: VisionSet] = [:]
        var work: TimeInterval = 0
        var rest: TimeInterval = 0
        for (index, set) in ordered.enumerated() {
            let before = index > 0 ? VisionTimeline.gap(from: ordered[index - 1], to: set) : nil
            let same = lastOfExercise[set.exerciseKey].flatMap { VisionTimeline.gap(from: $0, to: set) }
            entries.append(Entry(observed: set, rest: before, restForExercise: same?.duration))
            lastOfExercise[set.exerciseKey] = set
            work += set.seconds
            rest += before?.duration ?? 0
        }
        self.entries = entries
        workSeconds = work
        restSeconds = rest
    }

    public var isEmpty: Bool { entries.isEmpty }

    /// The usual rest between sets of one exercise, or nil when it was done once.
    public func averageRest(for exerciseKey: String) -> TimeInterval? {
        let rests = entries.filter { $0.observed.exerciseKey == exerciseKey }.compactMap(\.restForExercise)
        return rests.isEmpty ? nil : rests.reduce(0, +) / Double(rests.count)
    }

    /// The usual rest between one set and the next, across the whole session.
    public var averageRest: TimeInterval? {
        let rests = entries.compactMap { $0.rest?.duration }
        return rests.isEmpty ? nil : rests.reduce(0, +) / Double(rests.count)
    }

    /// The time between two sets of the same visit, unless it was long enough to be a break.
    static func gap(from earlier: VisionSet, to later: VisionSet) -> DateInterval? {
        guard earlier.sessionId == later.sessionId else { return nil }
        let start = max(earlier.endedAt, earlier.startedAt)
        let seconds = later.startedAt.timeIntervalSince(start)
        guard seconds >= 0, seconds <= VisionFill.longestRest else { return nil }
        return DateInterval(start: start, end: later.startedAt)
    }
}

// MARK: Effort

/// Heart rate over a stretch of time, read from Apple Health on the phone and never sent anywhere.
public struct HeartRateReading: Equatable, Sendable {
    public let average: Double
    public let peak: Double
    public let low: Double

    public init?(average: Double?, peak: Double?, low: Double? = nil) {
        guard let average, average > 0 else { return nil }
        self.average = average
        self.peak = max(peak ?? average, average)
        self.low = min(low ?? average, average)
    }
}

public enum VisionEffort {
    /// The common rule of thumb, 220 minus age. It can be off by ten beats or more for one person,
    /// so anything built on it is shown as an estimate.
    public static func estimatedMaxHeartRate(dateOfBirth: DayDate?, today: DayDate) -> Int? {
        guard let dateOfBirth, dateOfBirth < today else { return nil }
        var age = today.year - dateOfBirth.year
        if (today.month, today.day) < (dateOfBirth.month, dateOfBirth.day) { age -= 1 }
        guard (10...100).contains(age) else { return nil }
        return 220 - age
    }

    /// Heart rate as a share of the estimated maximum, 0 to 100.
    public static func percent(heartRate: Double, of maximum: Int?) -> Int? {
        guard let maximum, maximum > 0, heartRate > 0 else { return nil }
        return min(Int((heartRate / Double(maximum) * 100).rounded()), 100)
    }

    /// How many beats the heart rate came down during a rest: the peak of the set before, less
    /// the lowest reading of the rest. Nil when either is missing or it did not come down.
    public static func recovery(after set: HeartRateReading?, rest: HeartRateReading?) -> Int? {
        guard let set, let rest else { return nil }
        let drop = Int((set.peak - rest.low).rounded())
        return drop > 0 ? drop : nil
    }
}
