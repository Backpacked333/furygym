import ActivityKit
import SwiftUI
import WidgetKit

@main
struct FuryCoWidgets: WidgetBundle {
    var body: some Widget {
        WorkoutLiveActivity()
    }
}

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            WorkoutActivityBanner(workout: context.attributes.workout, state: context.state)
                .activityBackgroundTint(.black)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let color = context.state.isRest ? WorkoutActivityBanner.green : WorkoutActivityBanner.red
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.state.label, systemImage: icon(context.state)).font(.subheadline.weight(.semibold)).foregroundStyle(color)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    WorkoutActivityTime(state: context.state).font(.title2.weight(.heavy))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(context.state.block).font(.headline).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: icon(context.state)).foregroundStyle(color)
            } compactTrailing: {
                WorkoutActivityTime(state: context.state).font(.caption.weight(.semibold)).frame(maxWidth: 52)
            } minimal: {
                Image(systemName: icon(context.state)).foregroundStyle(color)
            }
            .keylineTint(color)
        }
    }

    private func icon(_ state: WorkoutActivityAttributes.ContentState) -> String {
        state.isRest ? "pause.circle.fill" : state.end == nil ? "dumbbell.fill" : "timer"
    }
}
