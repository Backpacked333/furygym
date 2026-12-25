import ActivityKit
import SwiftUI

/// What a live workout shows on the lock screen and in the Dynamic Island. Compiled into both the
/// app, which starts and updates it, and the widget extension, which draws it.
struct WorkoutActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// "B · Work Capacity Circuit"
        var block: String
        /// "AMRAP", "Rest", "In progress", "Paused"
        var label: String
        var isRest = false
        var start: Date
        /// Counts down to here; without it, counts up from `start`.
        var end: Date?
        /// A fixed time to show while a clock is paused.
        var frozen: String?
    }

    let workout: String
}

/// The running time. The system keeps it moving while the app is asleep.
struct WorkoutActivityTime: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        Group {
            if let frozen = state.frozen {
                Text(frozen)
            } else if let end = state.end {
                Text(timerInterval: state.start...max(end, state.start), countsDown: true)
            } else {
                // A count-up needs an end; a session is never this long.
                Text(timerInterval: state.start...state.start.addingTimeInterval(8 * 3600), countsDown: false)
            }
        }
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
}

/// The lock screen banner.
struct WorkoutActivityBanner: View {
    let workout: String
    let state: WorkoutActivityAttributes.ContentState

    static let red = Color(red: 1, green: 66 / 255, blue: 69 / 255)
    static let green = Color(red: 48 / 255, green: 209 / 255, blue: 88 / 255)

    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text(workout.uppercased()).font(.caption2.weight(.bold)).tracking(1).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
                Text(state.block).font(.headline).foregroundStyle(.white).lineLimit(2)
                Text(state.label).font(.subheadline.weight(.semibold)).foregroundStyle(state.isRest ? Self.green : Self.red)
            }
            Spacer(minLength: 8)
            WorkoutActivityTime(state: state)
                .font(.system(size: 40, weight: .heavy))
                .foregroundStyle(.white)
                .frame(maxWidth: 150, alignment: .trailing)
                .minimumScaleFactor(0.6)
                .lineLimit(1)
        }
        .padding(18)
    }
}
