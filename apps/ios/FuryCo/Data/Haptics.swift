import UIKit

/// The taps the app gives. The system leaves them out when haptics are switched off in Settings.
@MainActor
enum Haptics {
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func tap() { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    static func tick() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func strong() { UIImpactFeedbackGenerator(style: .heavy).impactOccurred() }
}
