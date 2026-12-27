import HyroxCore
import SwiftUI

/// The logging screen. Its fields are generated from the metrics the coach chose for each block,
/// and everything typed is saved on the device until it has been submitted.
struct LogWorkoutView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    let workout: Workout
    let existing: WorkoutLog?
    let last: [UUID: LastPerformance]
    let route: WorkoutRoute
    /// The Rx/Scaled choice made on the workout page, for a new log.
    var tier: WorkoutTier?
    /// Set when this is the last step of a live workout: goes back to it.
    var onBack: (() -> Void)?
    let onSaved: () -> Void

    @State private var draft: LogDraft?
    @State private var restored = false
    @State private var saving = false
    @State private var error: String?
    @State private var completed: CompletedWorkout?
    /// What the gym's cameras noted today and the athlete has neither used nor dismissed. Empty for
    /// anyone who is not being tracked, and for a log being edited.
    @State private var seen: [VisionSet] = []
    /// What "Fill in" put in each block, and which fields of it came from the cameras, to mark them.
    @State private var cameraFilled: [UUID: [SetDraft]] = [:]
    @State private var cameraMarks: [UUID: [Set<VisionField>]] = [:]
    @State private var camerasBusy = false

    var body: some View {
        if let completed {
            WorkoutCompleteView(result: completed, done: { dismiss() }, viewProgress: {
                dismiss()
                model.tab = .progress
            })
        } else {
            form
        }
    }

    private var form: some View {
        VStack(spacing: 0) {
            HStack {
                if let onBack {
                    GlassIconButton(systemName: "chevron.left", label: "Back to workout", action: onBack)
                } else {
                    GlassIconButton(systemName: "xmark", label: "Close") { dismiss() }
                }
                Spacer()
                VStack(spacing: 1) {
                    Text(onBack == nil ? "Log results" : "Check your results").font(.headline)
                    Text(workout.title).font(.caption).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer()
                Button(saving ? "Saving" : "Save") { Task { await submit() } }
                    .buttonStyle(.fc(.glass, size: .medium, fullWidth: false))
                    .disabled(saving || draft == nil)
            }
            .padding(.horizontal, 16)
            .frame(height: 54)

            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if restored && onBack == nil {
                        Label("Picked up where you left off.", systemImage: "arrow.uturn.backward.circle").font(.footnote).foregroundStyle(FC.label2)
                    }
                    if let draft {
                        let offer = cameraOffer(draft)
                        if let offer {
                            SeenByCamerasCard(workout: workout, fill: offer, noted: seen.count, filled: filledFromCameras(draft), busy: camerasBusy,
                                              fillIn: { fillFromCameras(offer) }, dismiss: { Task { await dismissSeen() } })
                        }
                        ForEach(Array(workout.items.enumerated()), id: \.element.id) { index, item in
                            if let sets = draft.items[item.id] { blockCard(index: index, item: item, sets: sets) }
                        }
                        sessionCard
                        if let offer {
                            TrackedSessionCard(sets: seen, notInLog: Set(offer.unmatched.map(\.id)), unit: draft.loadUnit, timeZone: model.timeZone)
                        }
                    }
                    ErrorText(message: error)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .scrollDismissesKeyboard(.interactively)
            .bottomBar {
                Button { Task { await submit() } } label: { Label(saving ? "Saving…" : "Finish & save", systemImage: "checkmark") }
                    .buttonStyle(.fcFilled)
                    .disabled(saving || draft == nil)
            }
        }
        .background(FC.bg.ignoresSafeArea())
        .onAppear(perform: prepare)
        .task { await loadSeen() }
        .onChange(of: draft) { _, newValue in
            // Saved as you type, so a dropped connection or a phone call loses nothing.
            if let newValue, newValue.hasContent, newValue.ownerID == model.backend.currentUserID { model.drafts.save(newValue) }
        }
    }

    // MARK: Setup

    private func prepare() {
        guard draft == nil, let start = model.draft(for: workout, existing: existing, route: route, tier: tier) else { return }
        draft = start.draft
        restored = start.restored
    }

    private func setBinding(_ itemID: UUID, _ index: Int) -> Binding<SetDraft> {
        Binding(
            get: {
                guard let sets = draft?.items[itemID], sets.indices.contains(index) else { return SetDraft() }
                return sets[index]
            },
            set: { newValue in
                guard var sets = draft?.items[itemID], sets.indices.contains(index) else { return }
                sets[index] = newValue
                draft?.items[itemID] = sets
                draft?.updatedAt = Date()
            }
        )
    }

    // MARK: Cameras

    private func loadSeen() async {
        // The cameras' notes are of today's visit, and a log already saved has had its chance at them.
        guard existing == nil else { return }
        let today = (try? await model.backend.visionSets(on: model.today, in: model.timeZone)) ?? []
        seen = today.filter { $0.status == .pending }
    }

    /// What "Fill in" would do, or nil when the cameras noted nothing for this day.
    private func cameraOffer(_ draft: LogDraft) -> VisionFillResult? {
        guard !seen.isEmpty, draft.performedOn == model.today else { return nil }
        return VisionFill.fill(workout: workout, sets: seen, draft: draft, last: last)
    }

    /// How many of the sets the cameras noted are already in this log.
    private func filledFromCameras(_ draft: LogDraft) -> Int {
        let kept = Set(draft.cameraSets ?? [])
        return seen.filter { kept.contains($0.id) }.count
    }

    /// The line under a block the cameras filled in, saying what the marks mean.
    private func cameraNote(_ item: WorkoutItem, multiple: Bool) -> String? {
        guard cameraMarks[item.id] != nil else { return nil }
        if multiple {
            return "Marked numbers are from the cameras. A weight without a mark is your usual one, and a blank is one they could not read. Check them."
        }
        return VisionField.allCases.contains { fromCamera($0, item.id, 0) } ? "Filled in from the cameras. Check the numbers." : nil
    }

    private func fillFromCameras(_ offer: VisionFillResult) {
        guard let current = draft, !offer.isEmpty else { return }
        draft = offer.applied(to: current)
        for (id, sets) in offer.items { cameraFilled[id] = sets }
        for (id, marks) in offer.marks { cameraMarks[id] = marks }
        Haptics.tap()
    }

    /// Puts away what the cameras noted and is not in this log, so it is not offered again.
    private func dismissSeen() async {
        let kept = Set(draft?.cameraSets ?? [])
        let ids = seen.map(\.id).filter { !kept.contains($0) }
        camerasBusy = true
        defer { camerasBusy = false }
        do {
            try await model.backend.setVisionSetsStatus(ids: ids, status: .dismissed)
            seen.removeAll { ids.contains($0.id) }
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    /// True while a field still holds the number the cameras put there. Typing over it removes the mark.
    private func fromCamera(_ field: VisionField, _ itemID: UUID, _ index: Int) -> Bool {
        guard let marks = cameraMarks[itemID], marks.indices.contains(index), marks[index].contains(field),
              let filled = cameraFilled[itemID], filled.indices.contains(index),
              let now = draft?.items[itemID], now.indices.contains(index) else { return false }
        switch field {
        case .load: return now[index].load == filled[index].load
        case .sets: return now[index].sets == filled[index].sets
        case .reps: return now[index].reps == filled[index].reps
        case .time: return now[index].time == filled[index].time
        case .distance: return now[index].distance == filled[index].distance
        }
    }

    // MARK: Blocks

    private func blockCard(index: Int, item: WorkoutItem, sets: [SetDraft]) -> some View {
        let metrics = item.recordedMetrics
        let multiple = LogForm.allowsMultipleSets(item)
        let unit = draft?.loadUnit ?? .lb
        let letter = String(UnicodeScalar(UInt8(65 + index % 26)))
        return FCard {
            HStack(alignment: .firstTextBaseline) {
                Text("\(letter) · \(item.title)").font(.headline)
                Spacer()
                if item.isBenchmark {
                    Chip(text: "Benchmark", color: FC.orange)
                } else if let exerciseID = item.exerciseId, let previous = last[exerciseID] {
                    Text("Last: \(previous.label(unit: unit))").font(.footnote).foregroundStyle(FC.label2)
                }
            }

            if multiple {
                HStack(spacing: 8) {
                    Text("SET").frame(width: 34)
                    if metrics.contains(.load) { Text("LOAD").frame(maxWidth: .infinity) }
                    if metrics.contains(.reps) { Text("REPS").frame(maxWidth: .infinity) }
                    Color.clear.frame(width: 28)
                }
                .font(.caption2.weight(.bold))
                .foregroundStyle(FC.label2)
                ForEach(sets.indices, id: \.self) { setIndex in
                    let entry = setBinding(item.id, setIndex)
                    let filled = !entry.wrappedValue.isEmpty
                    HStack(spacing: 8) {
                        Text("\(setIndex + 1)").font(.headline.monospacedDigit()).foregroundStyle(FC.label2).frame(width: 34)
                        if metrics.contains(.load) {
                            LogCell(text: entry.load, unit: unit.rawValue, keyboard: .decimalPad, label: "Set \(setIndex + 1) load", fromCamera: fromCamera(.load, item.id, setIndex))
                        }
                        if metrics.contains(.reps) {
                            LogCell(text: entry.reps, unit: nil, keyboard: .numberPad, label: "Set \(setIndex + 1) reps", fromCamera: fromCamera(.reps, item.id, setIndex))
                        }
                        Image(systemName: filled ? "checkmark.circle.fill" : "circle")
                            .font(.title3)
                            .foregroundStyle(filled ? FC.green : FC.label3)
                            .frame(width: 28)
                            .accessibilityHidden(true)
                    }
                }
                HStack {
                    Button {
                        // A new set starts from the previous one: most sets repeat the same load and reps.
                        var next = SetDraft()
                        if let previous = sets.last {
                            next.load = previous.load
                            next.reps = previous.reps
                        }
                        draft?.items[item.id]?.append(next)
                    } label: { Label("Add set", systemImage: "plus") }
                    .buttonStyle(.fc(.gray, size: .small, fullWidth: false))
                    if sets.count > 1 {
                        Button("Remove last") { draft?.items[item.id]?.removeLast() }
                            .buttonStyle(.fc(.destructive, size: .small, fullWidth: false))
                    }
                }
            } else {
                let entry = setBinding(item.id, 0)
                ResultFields(metrics: metrics, unit: unit, entry: entry)
            }
            if let note = cameraNote(item, multiple: multiple) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    CameraMark()
                    Text(note).font(.footnote).foregroundStyle(FC.label2)
                }
            }

            if metrics.contains(.rpe) {
                let top = setBinding(item.id, max(sets.count - 1, 0))
                RPEPicker(title: multiple ? "RPE · top set" : "RPE", value: top.rpe)
            }
            if metrics.contains(.comments) {
                let first = setBinding(item.id, 0)
                TextField("How did it feel? Notes for your coach", text: first.comments, axis: .vertical)
                    .lineLimit(2...4)
                    .padding(12)
                    .background(FC.bg3, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
    }

    private var sessionCard: some View {
        FCard {
            Text("Session").font(.headline)
            DatePicker("Date", selection: performedOnBinding, in: ...Date(), displayedComponents: .date)
                .environment(\.timeZone, model.timeZone)
            if workout.items.contains(where: { $0.recordedMetrics.contains(.load) }) {
                Picker("Load unit", selection: Binding(get: { draft?.loadUnit ?? .lb }, set: { draft?.loadUnit = $0 })) {
                    ForEach(LoadUnit.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
            }
            if workout.hasScaling || draft?.tier != nil {
                VStack(alignment: .leading, spacing: 8) {
                    Text("How you did it").font(.footnote.weight(.semibold)).foregroundStyle(FC.label2)
                    PillSegmented(options: ["Rx", "Scaled"], selection: Binding(
                        get: { draft?.tier == .rx ? 0 : draft?.tier == .scaled ? 1 : -1 },
                        set: { draft?.tier = $0 == 0 ? .rx : .scaled }
                    ))
                }
            }
            if let seconds = draft?.durationSeconds {
                HStack {
                    Text("Session length")
                    Spacer()
                    Text(SessionLength.label(seconds)).foregroundStyle(FC.label2)
                }
            }
            RPEPicker(title: "Overall RPE", value: Binding(get: { draft?.rpe ?? "" }, set: { draft?.rpe = $0 }))
            TextField("Notes for you and your coach", text: Binding(get: { draft?.notes ?? "" }, set: { draft?.notes = $0 }), axis: .vertical)
                .lineLimit(2...6)
                .padding(12)
                .background(FC.bg3, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
    }

    private var performedOnBinding: Binding<Date> {
        Binding(
            get: { (draft?.performedOn ?? model.today).noon(in: model.timeZone) },
            set: { draft?.performedOn = DayDate($0, in: model.timeZone) }
        )
    }

    // MARK: Submit

    private func submit() async {
        guard let draft else { return }
        guard draft.ownerID == model.backend.currentUserID else {
            error = "Your account changed. Close this workout and reopen it before logging."
            return
        }
        error = nil
        let submission: LogSubmission
        switch LogForm.submission(from: draft, workout: workout) {
        case .success(let value): submission = value
        case .failure(let failure):
            error = failure.description
            return
        }

        saving = true
        defer { saving = false }
        do {
            let saved = try await model.backend.submitLog(workoutID: workout.id, enrollmentID: route.enrollmentID, performedOn: draft.performedOn, submission: submission)
            model.drafts.delete(key: draft.key)
            // The log is saved either way. If this fails, the same sets are offered again next time.
            if let used = draft.cameraSets, !used.isEmpty { try? await model.backend.setVisionSetsStatus(ids: used, status: .used) }
            if draft.live != nil { WorkoutAlerts.endAll() }
            if saved.prs.isEmpty { Haptics.success() } else { Haptics.strong() }
            // Only when it was done now and with the app following along: otherwise the time is not known.
            if let trained = draft.live?.trained, draft.performedOn == DayDate(trained.end, in: model.timeZone) {
                await model.health.save(log: saved.logId, title: workout.title, trained: trained, for: draft.ownerID)
            }
            onSaved()
            let logs = (try? await model.backend.recentLogs(limit: 60)) ?? []
            completed = CompletedWorkout(
                title: workout.title, result: saved, submission: submission, unit: draft.loadUnit,
                weekStreak: WeeklyActivity.weekStreak(loggedDays: logs.map(\.performedOn), today: model.today),
                day: draft.performedOn, inClass: route.enrollmentID == nil
            )
        } catch {
            // The draft stays on the device, so nothing typed is lost.
            self.error = "\(Backend.message(for: error)) Your entries are saved on this phone."
        }
    }
}

/// The boxes for a block that is recorded once: a time, a distance, a score. Shared by the form and
/// the live workout.
struct ResultFields: View {
    let metrics: [Metric]
    let unit: LoadUnit
    @Binding var entry: SetDraft

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Not a lazy grid: when the keyboard shrinks the live workout's pages, a lazy one makes its
            // cells again, and the field just tapped loses the keyboard.
            let fields = Self.fields.filter(metrics.contains)
            ForEach(Array(stride(from: 0, to: fields.count, by: 2)), id: \.self) { start in
                HStack(spacing: 10) {
                    cell(fields[start])
                    if start + 1 < fields.count { cell(fields[start + 1]) } else { Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                }
            }
            if metrics.contains(.distance) {
                Picker("Distance unit", selection: $entry.distanceUnit) {
                    ForEach(DistanceUnit.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
            }
            if metrics.contains(.pace) {
                Picker("Pace per", selection: $entry.paceUnit) {
                    ForEach(["500m", "km", "mile"], id: \.self) { Text("per \($0)").tag($0) }
                }
                .pickerStyle(.segmented)
            }
            if metrics.contains(.splits) { splits }
        }
    }

    private static let fields: [Metric] = [.load, .sets, .reps, .time, .distance, .pace]

    @ViewBuilder private func cell(_ metric: Metric) -> some View {
        switch metric {
        case .load: LabeledCell(label: "Load", text: $entry.load, unit: unit.rawValue, placeholder: "0", keyboard: .decimalPad)
        case .sets: LabeledCell(label: "Sets", text: $entry.sets, unit: nil, placeholder: "0", keyboard: .numberPad)
        case .reps: LabeledCell(label: "Reps", text: $entry.reps, unit: nil, placeholder: "0", keyboard: .numberPad)
        case .time: LabeledCell(label: "Time", text: $entry.time, unit: "min", placeholder: "mm:ss", keyboard: .numbersAndPunctuation)
        case .distance: LabeledCell(label: "Distance", text: $entry.distance, unit: entry.distanceUnit.rawValue, placeholder: "0", keyboard: .decimalPad)
        case .pace: LabeledCell(label: "Pace / \(entry.paceUnit)", text: $entry.pace, unit: nil, placeholder: "mm:ss", keyboard: .numbersAndPunctuation)
        default: EmptyView()
        }
    }

    private var splits: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Splits").font(.footnote.weight(.semibold)).foregroundStyle(FC.label2)
            ForEach(entry.splits.indices, id: \.self) { index in
                LogCell(
                    text: Binding(
                        get: { entry.splits.indices.contains(index) ? entry.splits[index] : "" },
                        set: { if entry.splits.indices.contains(index) { entry.splits[index] = $0 } }
                    ),
                    unit: "#\(index + 1)", keyboard: .numbersAndPunctuation, label: "Split \(index + 1)", placeholder: "mm:ss"
                )
            }
            Button { entry.splits.append("") } label: { Label("Add split", systemImage: "plus") }
                .buttonStyle(.fc(.gray, size: .small, fullWidth: false))
        }
    }
}

/// A compact numeric cell in the set table.
private struct LogCell: View {
    @Binding var text: String
    let unit: String?
    let keyboard: UIKeyboardType
    let label: String
    var placeholder = "—"
    /// The number in the field was put there by the gym's cameras and has not been changed.
    var fromCamera = false

    var body: some View {
        HStack(spacing: 4) {
            if fromCamera { CameraMark() }
            TextField(placeholder, text: $text)
                .keyboardType(keyboard)
                .multilineTextAlignment(.center)
                .font(.headline.monospacedDigit())
                .accessibilityLabel(label)
            if let unit { Text(unit).font(.footnote).foregroundStyle(FC.label2) }
        }
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity, minHeight: 44)
        .background(FC.bg3, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

private struct LabeledCell: View {
    let label: String
    @Binding var text: String
    let unit: String?
    let placeholder: String
    let keyboard: UIKeyboardType

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.footnote.weight(.semibold)).foregroundStyle(FC.label2)
            HStack {
                TextField(placeholder, text: $text).keyboardType(keyboard).font(.body.monospacedDigit()).accessibilityLabel(label)
                if let unit { Text(unit).foregroundStyle(FC.label2) }
            }
            .padding(.horizontal, 14)
            .frame(height: 48)
            .background(FC.bg3, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .frame(maxWidth: .infinity)
    }
}

/// Ten RPE chips; tapping the selected one clears it.
private struct RPEPicker: View {
    let title: String
    @Binding var value: String

    private static let words = [6: "Moderate", 7: "Solid", 8: "Hard", 9: "Very hard", 10: "Max"]

    var body: some View {
        let selected = Int(value)
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title).font(.footnote.weight(.semibold)).foregroundStyle(FC.label2)
                Spacer()
                if let selected { Text([String(selected), Self.words[selected]].compactMap { $0 }.joined(separator: " · ")).font(.footnote.weight(.semibold)).foregroundStyle(FC.red) }
            }
            HStack(spacing: 4) {
                ForEach(1...10, id: \.self) { number in
                    Button { value = selected == number ? "" : String(number) } label: {
                        Text("\(number)")
                            .font(.footnote.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 34)
                            .background(selected == number ? FC.redFill : FC.bg3, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("RPE \(number)")
                    .accessibilityAddTraits(selected == number ? .isSelected : [])
                }
            }
        }
    }
}

/// What the workout-complete screen shows.
struct CompletedWorkout: Identifiable {
    let id = UUID()
    let title: String
    let result: LogResult
    let submission: LogSubmission
    let unit: LoadUnit
    let weekStreak: Int
    let day: DayDate
    let inClass: Bool

    var volume: Double { TrainingMath.volume(of: submission.entries) }
    var time: Double? { submission.entries.compactMap(\.timeSeconds).max() }
    var averageRPE: Double? {
        let values = submission.entries.compactMap(\.rpe) + (submission.rpe.map { [$0] } ?? [])
        return values.isEmpty ? nil : values.reduce(0, +) / Double(values.count)
    }
    var headlinePR: LogResult.PR? { result.prs.first }
}

enum SessionLength {
    static func label(_ seconds: Int) -> String { "\(max(1, Int((Double(seconds) / 60).rounded()))) min" }
}

extension Workout {
    var hasScaling: Bool { items.contains { !($0.scaling ?? "").isEmpty } }
}

extension AppModel {
    /// What the athlete was typing for this workout, else their saved log, else an empty one.
    func draft(for workout: Workout, existing: WorkoutLog?, route: WorkoutRoute, tier: WorkoutTier?) -> (draft: LogDraft, restored: Bool)? {
        guard let ownerID = backend.currentUserID else { return nil }
        let key = LogDraft.key(ownerID: ownerID, workoutId: workout.id, enrollmentId: route.enrollmentID)
        if let saved = drafts.load(key: key), saved.hasContent {
            var restored = saved
            if existing == nil, restored.tier == nil { restored.tier = tier }
            return (restored, true)
        }
        if let existing { return (LogForm.draft(from: existing, ownerID: ownerID, workout: workout, loadUnit: loadUnit), false) }
        // Gym workouts are logged on their own date; program sessions on the day they were done.
        let performedOn = route.enrollmentID == nil ? min(route.date, today) : today
        var draft = LogForm.newDraft(for: workout, ownerID: ownerID, enrollmentId: route.enrollmentID, performedOn: performedOn, loadUnit: loadUnit)
        draft.tier = tier
        return (draft, false)
    }
}

struct WorkoutCompleteView: View {
    let result: CompletedWorkout
    let done: () -> Void
    let viewProgress: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Numbers roll up from zero once the screen is showing.
    @State private var revealed = false

    var body: some View {
        let pr = result.headlinePR
        ScrollView {
            VStack(spacing: 18) {
                HStack {
                    Spacer()
                    Button("Done", action: done).buttonStyle(.fc(.glass, size: .medium, fullWidth: false))
                }
                Image(systemName: pr == nil ? "checkmark" : "medal.fill")
                    .font(.system(size: 38, weight: .bold))
                    .foregroundStyle(pr == nil ? FC.green : FC.yellow)
                    .frame(width: 88, height: 88)
                    .background((pr == nil ? FC.green : FC.yellow).opacity(0.2), in: Circle())
                    .scaleEffect(revealed || reduceMotion ? 1 : 0.4)
                    .padding(.top, 12)
                Eyebrow(text: pr == nil ? "Workout complete" : result.result.prs.count == 1 ? "New personal record" : "\(result.result.prs.count) new personal records", color: pr == nil ? FC.green : FC.yellow)

                if let pr {
                    headline(pr)
                    Text(pr.title).font(.body).foregroundStyle(FC.label2)
                } else {
                    Text(result.title).font(.title.bold()).multilineTextAlignment(.center)
                }

                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 10)], spacing: 10) {
                    if let seconds = result.submission.durationSeconds { tile("Session", String(shown(Double(max(1, seconds / 60)))), "min") }
                    if result.volume > 0 { tile("Volume", String(shown(result.volume)), result.unit.rawValue) }
                    if let time = result.time { tile("Time", Format.duration(time), "min") }
                    if let rpe = result.averageRPE { tile("RPE", Format.number((rpe * 10).rounded() / 10), "avg") }
                }

                ListGroup {
                    if let pr, let kg = pr.loadKg {
                        ListRow(systemImage: "chart.line.uptrend.xyaxis", iconColor: FC.green, title: "Est. 1RM",
                                value: Format.load(TrainingMath.displayLoad(kilograms: TrainingMath.estimatedOneRepMax(load: kg, reps: pr.reps), unit: result.unit), unit: result.unit.rawValue), showChevron: false)
                    }
                    ListRow(systemImage: "flame.fill", iconColor: FC.redFill, title: "Week streak", value: result.weekStreak == 1 ? "1 week" : "\(result.weekStreak) weeks", showChevron: false)
                    ListRow(systemImage: "bubble.left.and.bubble.right.fill", title: "Coach review", subtitle: "Feedback appears on this workout when your coach replies", showChevron: false, isLast: true)
                }

                FinishedWorkoutCards(logID: result.result.logId, day: result.day, inClass: result.inClass)

                Button("View progress", action: viewProgress).buttonStyle(.fcFilled)
            }
            .padding(16)
        }
        .background(
            ZStack {
                FC.bg
                RadialGradient(colors: [(pr == nil ? FC.green : FC.yellow).opacity(0.22), .clear], center: .top, startRadius: 0, endRadius: 360)
            }
            .ignoresSafeArea()
        )
        .overlay { if pr != nil && !reduceMotion { ConfettiBurst().allowsHitTesting(false).ignoresSafeArea() } }
        .onAppear { withAnimation(reduceMotion ? nil : .spring(duration: 0.9, bounce: 0.3)) { revealed = true } }
    }

    private func shown(_ value: Double) -> Int { revealed || reduceMotion ? Int(value.rounded()) : 0 }

    @ViewBuilder private func headline(_ pr: LogResult.PR) -> some View {
        if let time = pr.timeSeconds {
            Text(Format.duration(time)).font(FC.metric(56))
        } else if let kg = pr.loadKg {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(revealed || reduceMotion ? Format.number(TrainingMath.displayLoad(kilograms: kg, unit: result.unit)) : "0").font(FC.metric(56)).contentTransition(.numericText())
                Text("\(result.unit.rawValue)\(pr.reps.map { " × \($0)" } ?? "")").font(.title2.weight(.semibold)).foregroundStyle(FC.label2)
            }
        } else if let reps = pr.reps {
            Text("\(reps) reps").font(FC.metric(56))
        }
    }

    private func tile(_ label: String, _ value: String, _ unit: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.footnote).foregroundStyle(FC.label2)
            Text(value).font(FC.metric(22)).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.6)
            Text(unit).font(.footnote).foregroundStyle(FC.label2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

/// A short burst of confetti for a personal record.
private struct ConfettiBurst: View {
    private struct Piece {
        let angle: Double, speed: Double, spin: Double, size: CGFloat, color: Color
    }

    private static let length = 2.6
    @State private var start = Date()
    @State private var pieces: [Piece] = (0..<70).map { _ in
        Piece(angle: .random(in: -.pi * 0.95 ... -.pi * 0.05), speed: .random(in: 260...620), spin: .random(in: -9...9),
              size: .random(in: 6...11), color: [FC.yellow, FC.red, FC.orange, .white, FC.green].randomElement()!)
    }

    var body: some View {
        TimelineView(.animation) { context in
            Canvas { canvas, size in
                let t = context.date.timeIntervalSince(start)
                guard t < Self.length else { return }
                canvas.opacity = min(1, (Self.length - t) * 1.5)
                for piece in pieces {
                    var layer = canvas
                    layer.translateBy(x: size.width / 2 + cos(piece.angle) * piece.speed * t * 0.7,
                                      y: 170 + sin(piece.angle) * piece.speed * t + 420 * t * t)
                    layer.rotate(by: .radians(piece.spin * t))
                    layer.fill(Path(CGRect(x: -piece.size / 2, y: -piece.size / 4, width: piece.size, height: piece.size / 2)), with: .color(piece.color))
                }
            }
        }
        .accessibilityHidden(true)
    }
}
