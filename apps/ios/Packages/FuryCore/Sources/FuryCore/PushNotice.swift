import Foundation

/// A notification sent by the gym's server, as opposed to one the phone set for itself.
/// Written by apps/web/src/lib/push/message.ts.
public struct PushNotice: Equatable, Sendable {
    public enum Kind: String, Sendable {
        case waitlist, cancelled, reply
    }

    public let kind: Kind
    /// The class for `waitlist` and `cancelled`, the workout log for `reply`.
    public let id: UUID

    public init(kind: Kind, id: UUID) {
        self.kind = kind
        self.id = id
    }

    /// Nil for the phone's own reminders and timers, and for kinds this version does not know.
    public init?(userInfo: [AnyHashable: Any]) {
        guard let kind = (userInfo["kind"] as? String).flatMap(Kind.init(rawValue:)),
              let id = (userInfo["id"] as? String).flatMap(UUID.init(uuidString:))
        else { return nil }
        self.init(kind: kind, id: id)
    }
}

/// Which notifications the athlete wants. Stored with the account, so it follows them to a new phone.
public struct PushPreferences: Codable, Equatable, Sendable {
    public var pushWaitlist: Bool
    public var pushCancelled: Bool
    public var pushReplies: Bool

    public init(pushWaitlist: Bool = true, pushCancelled: Bool = true, pushReplies: Bool = true) {
        self.pushWaitlist = pushWaitlist
        self.pushCancelled = pushCancelled
        self.pushReplies = pushReplies
    }
}
