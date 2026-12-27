import Foundation

/// The signed-in member's place in the community.
public struct CommunityMe: Codable, Hashable, Sendable {
    public struct Person: Codable, Hashable, Sendable, Identifiable {
        public let id: UUID
        public var name: String
    }

    /// Whether their membership or program lets them take part at all.
    public var available: Bool
    public var joined: Bool
    /// How others see them, like "Alex R."
    public var name: String
    public var onLeaderboards: Bool
    public var onTv: Bool
    /// The gym has stopped them posting. They can still read.
    public var muted: Bool
    public var blocked: [Person]
}

/// A finished workout someone shared.
public struct CommunityPost: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var userId: UUID
    public var name: String
    public var isStaff: Bool
    public var isMine: Bool
    public var createdAt: Date
    public var caption: String?
    public var workoutTitle: String
    public var track: String?
    public var trackColor: String?
    public var performedOn: DayDate
    public var tier: WorkoutTier?
    public var durationSeconds: Int?
    /// From their watch or WHOOP, only when they chose to add it.
    public var heartRate: Int?
    public var calories: Int?
    public var strain: Double?
    public var effortFrom: HealthEffort.Source?
    public var prs: [LogResult.PR]
    /// The visit count, on the day it reached one the gym celebrates.
    public var milestone: Int?
    public var highFives: Int
    public var highFived: Bool
    public var comments: Int

    public var effort: String? { HealthEffort.summary(heartRate: heartRate, calories: calories, strain: strain, source: effortFrom) }

    /// The high-five as it will be once the server has it.
    public func highFived(_ on: Bool) -> CommunityPost {
        guard on != highFived else { return self }
        var post = self
        post.highFived = on
        post.highFives = max(0, highFives + (on ? 1 : -1))
        return post
    }

    /// Adds an older page. A post near the border can come back twice.
    public static func appending(_ older: [CommunityPost], to posts: [CommunityPost]) -> [CommunityPost] {
        let known = Set(posts.map(\.id))
        return posts + older.filter { !known.contains($0.id) }
    }
}

public struct CommunityComment: Codable, Hashable, Sendable, Identifiable {
    public let id: UUID
    public var userId: UUID
    public var name: String
    public var isStaff: Bool
    public var isMine: Bool
    public var canDelete: Bool
    public var createdAt: Date
    public var body: String
}

public struct CommunityThread: Codable, Hashable, Sendable {
    public var post: CommunityPost
    public var comments: [CommunityComment]
}

public enum ReportReason: String, CaseIterable, Sendable {
    case abuse, sexual, spam, privacy, other

    public var label: String {
        switch self {
        case .abuse: return "Bullying or abuse"
        case .sexual: return "Sexual content"
        case .spam: return "Spam"
        case .privacy: return "Shares something private"
        case .other: return "Something else"
        }
    }
}

/// What a block of a workout is ranked on.
public enum ScoreKind: String, UnknownTolerant {
    case time, load, distance, reps, unknown
}

/// One place on a workout's leaderboard.
public struct LeaderboardRow: Codable, Hashable, Sendable {
    public var itemId: UUID
    public var title: String
    public var score: ScoreKind
    public var tier: WorkoutTier?
    public var rank: Int
    public var userId: UUID
    public var name: String
    public var isMe: Bool
    public var value: Double

    public func result(in unit: LoadUnit) -> String {
        switch score {
        case .time: return Format.duration(value)
        case .load: return Format.load(TrainingMath.displayLoad(kilograms: value, unit: unit), unit: unit.rawValue)
        case .distance: return Format.distance(meters: value)
        case .reps, .unknown: return "\(Format.number(value)) reps"
        }
    }
}

public struct LeaderboardBlock: Hashable, Sendable, Identifiable {
    public let id: UUID
    public var title: String
    public var rows: [LeaderboardRow]

    /// Results in the order the server ranked them. One with neither Rx nor Scaled is ranked with Rx.
    public static func blocks(_ rows: [LeaderboardRow], scaled: Bool) -> [LeaderboardBlock] {
        var blocks: [LeaderboardBlock] = []
        for row in rows where (row.tier == .scaled) == scaled {
            if blocks.last?.id != row.itemId { blocks.append(LeaderboardBlock(id: row.itemId, title: row.title, rows: [])) }
            blocks[blocks.count - 1].rows.append(row)
        }
        return blocks
    }
}
