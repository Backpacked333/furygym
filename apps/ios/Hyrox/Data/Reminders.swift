import Foundation
import HyroxCore
import UserNotifications

/// Local reminders an hour before a booked class. These are scheduled on the device, so they work
/// without a connection. What the gym itself sends is in Push.swift.
enum Reminders {
    private static func identifier(_ sessionID: UUID) -> String { "class-\(sessionID.uuidString)" }

    /// After booking: asks for permission if the athlete has not been asked yet.
    static func schedule(for session: ClassSession, timeZone: TimeZone) async {
        guard await Push.askPermission() else { return }
        await add(session, timeZone: timeZone)
    }

    /// Brings the reminders in line with what the athlete is booked on now. They may have been given
    /// a place from the waitlist, or been taken off a class, while the app was closed. Never prompts.
    static func sync(with sessions: [ClassSession], timeZone: TimeZone) async {
        for session in sessions where session.myBookingStatus != .booked { cancel(for: session.id) }
        guard await Push.isAllowed() else { return }
        for session in sessions where session.myBookingStatus == .booked { await add(session, timeZone: timeZone) }
    }

    private static func add(_ session: ClassSession, timeZone: TimeZone) async {
        let fireDate = session.startsAt.addingTimeInterval(-3600)
        guard fireDate > Date() else { return }

        let content = UNMutableNotificationContent()
        content.title = session.title
        content.body = "Starts at \(DateText.time(session.startsAt, in: timeZone)). See you there."
        content.sound = .default

        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        var components = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fireDate)
        components.timeZone = timeZone
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: identifier(session.id), content: content, trigger: trigger))
    }

    static func cancel(for sessionID: UUID) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [identifier(sessionID)])
    }
}
