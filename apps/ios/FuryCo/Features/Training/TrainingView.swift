import FuryCore
import SwiftUI

/// Where a calendar entry leads: the workout, and which enrollment (if any) it is logged against.
struct WorkoutRoute: Hashable {
    let workoutID: UUID
    let enrollmentID: UUID?
    let title: String
    let date: DayDate
    /// Goes straight back into the live workout, from the card on Today.
    var resume = false
}

extension CalendarEntry {
    var route: WorkoutRoute { WorkoutRoute(workoutID: workoutId, enrollmentID: enrollmentId, title: title, date: calendarDate) }

    var subtitle: String {
        switch source {
        case .program:
            let place = [week.map { "Week \($0)" }, day.map { "Day \($0)" }].compactMap { $0 }.joined(separator: " · ")
            return [programName, place.isEmpty ? nil : place].compactMap { $0 }.joined(separator: " — ")
        default:
            return trackName ?? "Gym workout"
        }
    }

    /// "Strength" or "Selection · W3·D2"
    var eyebrow: String {
        let track = trackName ?? (source == .program ? "Program" : "Workout")
        if source == .program, let week, let day { return "\(track) · W\(week)·D\(day)" }
        return track
    }
}

/// One workout on the calendar. Locked program sessions are shown but cannot be opened.
struct EntryRow: View {
    let entry: CalendarEntry
    var highlighted = false
    var unlockLabel: String?

    var body: some View {
        if entry.locked {
            label.opacity(0.55)
        } else {
            NavigationLink(value: entry.route) { label }.buttonStyle(.plain)
        }
    }

    private var label: some View {
        let color = Color(hex: entry.trackColor)
        return HStack(spacing: 12) {
            Capsule().fill(color).frame(width: 3, height: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.locked ? (unlockLabel ?? entry.title) : entry.title).font(.headline).lineLimit(1)
                Text(entry.eyebrow).font(.footnote).foregroundStyle(FC.label2)
            }
            Spacer(minLength: 8)
            if entry.locked {
                Image(systemName: "lock.fill").foregroundStyle(FC.label3).accessibilityLabel("Locked")
            } else if entry.isCompleted {
                Image(systemName: "checkmark.circle.fill").font(.title3).foregroundStyle(FC.green).accessibilityLabel("Logged")
            } else {
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 58)
        .plane(16)
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(highlighted ? .white.opacity(0.7) : .clear, lineWidth: 1.5))
        .contentShape(Rectangle())
    }
}

/// One calendar for everything: gym workouts and online program days, by week, month or as a list.
struct TrainingView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var mode = 0
    @State private var weekStart: DayDate?
    @State private var monthOffset = 0
    @State private var selectedDay: DayDate?

    private var start: DayDate { weekStart ?? model.today.startOfWeek }
    private var monthFirst: DayDate {
        var year = model.today.year, month = model.today.month + monthOffset
        while month > 12 { month -= 12; year += 1 }
        while month < 1 { month += 12; year -= 1 }
        return DayDate(year: year, month: month, day: 1)
    }
    private var range: (DayDate, DayDate) {
        switch mode {
        case 1:
            let first = monthFirst.startOfWeek
            return (first, first.adding(days: 41))
        case 2: return (model.today, model.today.adding(days: 27))
        default: return (start, start.adding(days: 6))
        }
    }

    var body: some View {
        let (from, to) = range
        AsyncContent(reloadKey: model.revision &* 100_000 &+ from.dayNumber &* 3 &+ mode, load: { try await model.backend.calendar(from: from, to: to) }) { entries in
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        ScreenHeader(eyebrow: headerEyebrow, title: "Train") {
                            if mode != 2 {
                                HStack(spacing: 8) {
                                    GlassIconButton(systemName: "chevron.left", label: "Earlier") { step(-1) }
                                    GlassIconButton(systemName: "chevron.right", label: "Later") { step(1) }
                                }
                            }
                        }
                        .padding(.top, 8)
                        PillSegmented(options: ["Week", "Month", "List"], selection: $mode)

                        let byDay = Dictionary(grouping: entries, by: \.calendarDate)
                        switch mode {
                        case 1: monthGrid(byDay)
                        case 2: dayList(days: byDay.keys.sorted(), byDay: byDay)
                        default:
                            weekStrip(byDay) { day in withAnimation(reduceMotion ? nil : .snappy) { proxy.scrollTo(day, anchor: .top) } }
                            dayList(days: (0..<7).map { start.adding(days: $0) }, byDay: byDay)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
                }
                .screenBackground()
                .withTabBar()
            }
        }
        .navigationDestination(for: WorkoutRoute.self) { WorkoutDetailView(route: $0) }
        .navigationDestination(for: AccountRoute.self) { $0.destination }
        .toolbar(.hidden, for: .navigationBar)
    }

    private var headerEyebrow: String {
        switch mode {
        case 1: return DateText.monthYear(monthFirst, in: model.timeZone)
        case 2: return "Next 4 weeks"
        default: return start == model.today.startOfWeek ? "This week" : "Week of \(DateText.shortDay(start, in: model.timeZone))"
        }
    }

    private func step(_ by: Int) {
        if mode == 1 {
            monthOffset += by
            selectedDay = nil
        } else {
            weekStart = start.adding(days: 7 * by)
        }
    }

    private func sorted(_ entries: [CalendarEntry]) -> [CalendarEntry] {
        CalendarGrouping.byDay(entries).flatMap(\.entries)
    }

    private func unlockLabel(_ entry: CalendarEntry) -> String? {
        // Weekly unlock is the default rule; the server stays the authority on what is open.
        guard entry.locked, let week = entry.week, let day = entry.day else { return nil }
        let weekStart = entry.calendarDate.adding(days: -(day - 1))
        return weekStart > model.today ? "Week \(week) opens \(DateText.shortDay(weekStart, in: model.timeZone))" : "Locked"
    }

    /// The week at a glance: a mark for every session, green once logged. A day scrolls down to its workouts.
    private func weekStrip(_ byDay: [DayDate: [CalendarEntry]], open: @escaping (DayDate) -> Void) -> some View {
        let all = byDay.values.flatMap { $0 }
        let logged = all.filter(\.isCompleted).count
        return FCard(padding: 14, spacing: 12) {
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { offset in
                    let day = start.adding(days: offset)
                    let list = sorted(byDay[day] ?? [])
                    let isToday = day == model.today
                    Button { open(day) } label: {
                        VStack(spacing: 6) {
                            Text(DateText.weekdayInitial(day, in: model.timeZone)).font(.caption.weight(.semibold)).foregroundStyle(isToday ? FC.red : FC.label2)
                            Text("\(day.day)").font(FC.metric(20)).foregroundStyle(isToday ? FC.red : list.isEmpty ? FC.label3 : .white)
                            HStack(spacing: 2) {
                                ForEach(list.prefix(4)) { entry in
                                    RoundedRectangle(cornerRadius: 1).fill(entry.isCompleted ? FC.green : .white.opacity(0.28)).frame(width: 4, height: 12)
                                }
                            }
                            .transformEffect(CGAffineTransform(a: 1, b: 0, c: -0.25, d: 1, tx: 1.5, ty: 0))
                            .frame(height: 12)
                        }
                        .frame(maxWidth: .infinity)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(DateText.longDay(day, in: model.timeZone)), \(list.count) \(list.count == 1 ? "session" : "sessions"), \(list.filter(\.isCompleted).count) logged")
                }
            }
            if !all.isEmpty {
                Text("\(logged) of \(all.count) sessions logged \(start == model.today.startOfWeek ? "this week" : "that week")").font(.footnote).foregroundStyle(FC.label2)
            }
        }
    }

    @ViewBuilder private func dayList(days: [DayDate], byDay: [DayDate: [CalendarEntry]]) -> some View {
        if days.isEmpty {
            FCard { Text("Nothing on your calendar yet.").foregroundStyle(FC.label2) }
        }
        ForEach(days, id: \.self) { day in
            let isToday = day == model.today
            HStack(alignment: .top, spacing: 12) {
                VStack(spacing: 0) {
                    Text("\(day.day)").font(FC.metric(26)).foregroundStyle(isToday ? FC.red : .white)
                    Text(DateText.weekdayShort(day, in: model.timeZone)).font(.caption.weight(.semibold)).foregroundStyle(isToday ? FC.red : FC.label2)
                }
                .frame(width: 40)
                .padding(.top, 6)
                VStack(spacing: 8) {
                    let list = sorted(byDay[day] ?? [])
                    if list.isEmpty {
                        Text("Rest").font(.subheadline).foregroundStyle(FC.label3).frame(maxWidth: .infinity, minHeight: 58, alignment: .leading)
                    } else {
                        ForEach(list) { EntryRow(entry: $0, highlighted: isToday && !$0.isCompleted && !$0.locked, unlockLabel: unlockLabel($0)) }
                    }
                }
            }
            .id(day)
        }
    }

    private func monthGrid(_ byDay: [DayDate: [CalendarEntry]]) -> some View {
        let first = monthFirst.startOfWeek
        let shown = selectedDay ?? (monthFirst.month == model.today.month && monthFirst.year == model.today.year ? model.today : monthFirst)
        return VStack(alignment: .leading, spacing: 14) {
            FCard(padding: 12, spacing: 6) {
                HStack(spacing: 0) {
                    ForEach(["M", "T", "W", "T", "F", "S", "S"].indices, id: \.self) { index in
                        Text(["M", "T", "W", "T", "F", "S", "S"][index]).font(.caption2.weight(.bold)).foregroundStyle(FC.label2).frame(maxWidth: .infinity)
                    }
                }
                ForEach(0..<6, id: \.self) { week in
                    HStack(spacing: 0) {
                        ForEach(0..<7, id: \.self) { column in
                            let day = first.adding(days: week * 7 + column)
                            let inMonth = day.month == monthFirst.month
                            let entries = byDay[day] ?? []
                            Button { selectedDay = day } label: {
                                VStack(spacing: 3) {
                                    Text("\(day.day)")
                                        .font(FC.metric(18))
                                        .foregroundStyle(day == shown ? .black : day == model.today ? FC.red : inMonth ? .white : FC.label3)
                                        .frame(width: 34, height: 34)
                                        .background(day == shown ? Color.white : .clear, in: RoundedRectangle(cornerRadius: FC.controlRadius, style: .continuous))
                                    HStack(spacing: 2) {
                                        ForEach(entries.prefix(3)) { entry in
                                            Circle().fill(entry.isCompleted ? FC.green : Color(hex: entry.trackColor)).frame(width: 4, height: 4)
                                        }
                                    }
                                    .frame(height: 4)
                                }
                                .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(DateText.longDay(day, in: model.timeZone)), \(entries.count) sessions")
                        }
                    }
                }
            }
            Text(DateText.longDay(shown, in: model.timeZone)).font(.headline).padding(.horizontal, 4)
            let list = sorted(byDay[shown] ?? [])
            if list.isEmpty {
                Text("Rest day").font(.subheadline).foregroundStyle(FC.label2).padding(.horizontal, 4)
            } else {
                ForEach(list) { EntryRow(entry: $0, highlighted: shown == model.today && !$0.isCompleted && !$0.locked, unlockLabel: unlockLabel($0)) }
            }
        }
    }
}
