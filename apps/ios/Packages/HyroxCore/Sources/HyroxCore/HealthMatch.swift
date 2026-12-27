import Foundation

/// A recorded workout: in Apple Health from a watch or another app, or from WHOOP.
public struct HealthWorkout: Hashable, Sendable, Identifiable {
    public let id: UUID
    public var name: String
    public var source: String
    public var start: Date
    public var end: Date
    /// False for a walk or a cool-down, which nobody logs here.
    public var isTraining: Bool
    /// Set on the ones this app saved: the log it belongs to.
    public var logID: UUID?

    public init(id: UUID, name: String, source: String, start: Date, end: Date, isTraining: Bool = true, logID: UUID? = nil) {
        (self.id, self.name, self.source, self.start, self.end, self.isTraining, self.logID) = (id, name, source, start, end, isTraining, logID)
    }

    /// Whether most of the shorter of the two is inside the other.
    public func covers(_ start: Date, _ end: Date) -> Bool {
        let shared = min(self.end, end).timeIntervalSince(max(self.start, start))
        let shorter = min(self.end.timeIntervalSince(self.start), end.timeIntervalSince(start))
        return shared > 0 && shared >= shorter / 2
    }
}

/// Finds which workout in Apple Health is the one that was logged. It is left open rather than guessed
/// when several could be, and the athlete picks.
public enum HealthMatch: Equatable, Sendable {
    case found(HealthWorkout)
    /// A watch recorded what this app had saved too. The app's own copy is no longer needed.
    case replaces(HealthWorkout, ours: UUID)
    case choose([HealthWorkout])
    case none

    /// Stands for "not that one" as the athlete's choice.
    public static let declined = UUID(uuid: (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))

    /// - Parameters:
    ///   - day: everything Apple Health has for the day of the log.
    ///   - chosen: what the athlete picked earlier, if they did.
    ///   - classes: the classes they were booked into that day.
    public static func find(_ day: [HealthWorkout], log: UUID, chosen: UUID?, classes: [DateInterval]) -> HealthMatch {
        if let pick = day.first(where: { $0.id == chosen }) { return .found(pick) }
        let others = choices(day)
        if chosen == declined { return others.isEmpty ? .none : .choose(others) }
        if let ours = day.first(where: { $0.logID == log }) {
            let same = others.filter { $0.isTraining && $0.covers(ours.start, ours.end) }
            if same.count == 1 { return .replaces(same[0], ours: ours.id) }
            return .found(ours)
        }
        let training = others.filter(\.isTraining)
        let inClass = training.filter { workout in classes.contains { workout.covers($0.start, $0.end) } }
        if inClass.count == 1 { return .found(inClass[0]) }
        if inClass.isEmpty, training.count == 1 { return .found(training[0]) }
        return others.isEmpty ? .none : .choose(others)
    }

    /// What the athlete can pick from: not what this app saved for a log.
    public static func choices(_ day: [HealthWorkout]) -> [HealthWorkout] {
        day.filter { $0.logID == nil }.sorted { $0.start < $1.start }
    }
}

/// How hard a session was, from the watch or WHOOP.
public struct HealthEffort: Hashable, Sendable {
    public enum Source: String, Codable, Hashable, Sendable {
        case apple, whoop
    }

    public var averageHeartRate: Int?
    public var maxHeartRate: Int?
    public var calories: Int?
    /// WHOOP's own measure, from 0 to 21.
    public var strain: Double?
    public var source: Source

    /// Nil when there is nothing to show. The limits are the server's.
    public init?(averageHeartRate: Double?, maxHeartRate: Double?, calories: Double?, strain: Double? = nil, source: Source = .apple) {
        func whole(_ value: Double?, _ range: ClosedRange<Int>) -> Int? {
            guard let value, value.isFinite, abs(value) < 100_000 else { return nil }
            let rounded = Int(value.rounded())
            return range.contains(rounded) ? rounded : nil
        }
        self.averageHeartRate = whole(averageHeartRate, 30...250)
        self.maxHeartRate = whole(maxHeartRate, 30...250)
        self.calories = whole(calories, 1...9999)
        self.strain = strain.flatMap { (0...21).contains($0) ? ($0 * 10).rounded() / 10 : nil }
        self.source = source
        if self.averageHeartRate == nil, self.maxHeartRate == nil, self.calories == nil, self.strain == nil { return nil }
    }

    /// "148 bpm average · 412 cal", as others see it on a shared workout. WHOOP's numbers always say so.
    public static func summary(heartRate: Int?, calories: Int?, strain: Double? = nil, source: Source? = nil) -> String? {
        let measured = [heartRate.map { "\($0) bpm average" }, calories.map { "\($0) cal" }].compactMap { $0 }
        let whoop = strain.map { "WHOOP strain " + String(format: "%.1f", $0) } ?? (source == .whoop && !measured.isEmpty ? "WHOOP" : nil)
        let parts = [whoop].compactMap { $0 } + measured
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    public var summary: String? { Self.summary(heartRate: averageHeartRate, calories: calories, strain: strain, source: source) }
}

extension LiveSession {
    /// When the athlete trained, if the app really knows: not when it was left open for hours, or
    /// started by mistake.
    public var trained: DateInterval? {
        guard let finishedAt, finishedAt > startedAt else { return nil }
        let length = finishedAt.timeIntervalSince(startedAt)
        return (60...Self.longestSession).contains(length) ? DateInterval(start: startedAt, end: finishedAt) : nil
    }
}
