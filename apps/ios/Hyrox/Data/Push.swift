import HyroxCore
import UIKit
import UserNotifications

/// Notifications sent by the gym: a waitlist place opened, a class was cancelled, a coach replied.
@MainActor
enum Push {
    /// Builds run from Xcode are on Apple's test service; TestFlight and the App Store are not.
    #if DEBUG
    static let sandbox = true
    #else
    static let sandbox = false
    #endif

    /// Asks once; after that iOS answers with the athlete's earlier choice. Covers the phone's own
    /// reminders and timers as well.
    @discardableResult
    static func askPermission() async -> Bool {
        let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true
        if granted { UIApplication.shared.registerForRemoteNotifications() }
        return granted
    }

    static func isAllowed() async -> Bool {
        await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .authorized
    }

    /// Asks Apple for this phone's address, which arrives in `AppDelegate`. Never prompts.
    static func registerIfAllowed() async {
        if await isAllowed() { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// Stops this phone receiving anything, and clears what is on it, so the next athlete to use it
    /// sees none of this one's. Works without a connection.
    static func stop() {
        UIApplication.shared.unregisterForRemoteNotifications()
        let center = UNUserNotificationCenter.current()
        center.removeAllDeliveredNotifications()
        center.removeAllPendingNotificationRequests()
    }

    /// With the app open: show what the gym sent, and keep the phone's own reminders and timers
    /// silent, since the screen already shows them.
    static func presentation(for userInfo: [AnyHashable: Any]) -> UNNotificationPresentationOptions {
        PushNotice(userInfo: userInfo) == nil ? [] : [.banner, .list, .sound]
    }
}

/// Receives what iOS only reports to an app delegate, and passes it to the app's model.
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private var model: AppModel?
    /// A tap that opened the app arrives before there is a model to give it to.
    private var tapped: PushNotice?

    func attach(_ model: AppModel) {
        self.model = model
        if let tapped { model.open(tapped) }
        tapped = nil
    }

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        guard let model else { return }
        Task { await model.registerPhone(token) }
    }

    /// A cancelled class also wakes the app in the background, to drop the reminder set for it.
    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        if let notice = PushNotice(userInfo: userInfo), notice.kind == .cancelled { Reminders.cancel(for: notice.id) }
        completionHandler(.newData)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let options = Push.presentation(for: notification.request.content.userInfo)
        if !options.isEmpty, let model { Task { await model.refreshAfterNotice() } }
        completionHandler(options)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
           let notice = PushNotice(userInfo: response.notification.request.content.userInfo) {
            if let model { model.open(notice) } else { tapped = notice }
        }
        completionHandler()
    }
}
