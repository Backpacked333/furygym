import Foundation

/// A workout as WHOOP scored it, passed on by our server. Shown and forgotten: WHOOP does not allow copies.
public struct WhoopWorkout: Decodable, Hashable, Sendable {
    public let id: UUID
    public var start: Date
    public var end: Date
    public var sport: String?
    /// WHOOP is still working out the numbers.
    public var pending: Bool
    public var strain: Double?
    public var averageHeartRate: Double?
    public var maxHeartRate: Double?
    public var calories: Double?

    private static let notTraining: Set<String> = ["walking", "dog walking", "hiking/rucking", "golf", "yoga", "meditation", "stretching", "commuting", "massage", "sauna", "ice bath", "sleep", "nap"]

    /// The same shape as a workout from Apple Health, so the same rules find which one was logged.
    public var workout: HealthWorkout {
        let name = sport?.trimmingCharacters(in: .whitespaces) ?? ""
        return HealthWorkout(
            id: id, name: name.isEmpty || name == "activity" ? "Workout" : name.prefix(1).uppercased() + name.dropFirst(), source: "WHOOP",
            start: start, end: end, isTraining: !Self.notTraining.contains(name.lowercased())
        )
    }

    public var effort: HealthEffort? {
        HealthEffort(averageHeartRate: averageHeartRate, maxHeartRate: maxHeartRate, calories: calories, strain: strain, source: .whoop)
    }
}

/// What our server answers about WHOOP. Each request fills in its own part.
public struct WhoopReply: Decodable, Sendable {
    /// Whether the gym has set WHOOP up at all.
    public var available: Bool?
    public var connected: Bool?
    public var url: String?
    public var workouts: [WhoopWorkout]?
    public var recovery: Int?
}

/// WHOOP's bands for a recovery score.
public enum RecoveryLevel: String, Sendable {
    case low, moderate, high

    public init(score: Int) { self = score >= 67 ? .high : score >= 34 ? .moderate : .low }
}

/// Signing in happens on WHOOP's own page, which comes back to the app with a one-time code.
public enum WhoopSignIn {
    public enum Problem: Error, Equatable {
        /// They chose not to allow it.
        case declined
        /// Not the answer to the question this phone asked.
        case unexpected
    }

    /// WHOOP asks for exactly eight characters.
    public static func newState() -> String {
        let letters = Array("ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789")
        var random = SystemRandomNumberGenerator()
        return String((0..<8).map { _ in letters.randomElement(using: &random)! })
    }

    /// The code in the address WHOOP came back with. `state` proves it belongs to this sign-in, so
    /// nobody can slip their own WHOOP account in.
    public static func code(from url: URL, state: String) throws -> String {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard value("state") == state else { throw Problem.unexpected }
        if value("error") == "access_denied" { throw Problem.declined }
        guard let code = value("code"), !code.isEmpty else { throw Problem.unexpected }
        return code
    }
}
