import FuryCore
import SwiftUI

/// The live workout from start to saved: the guided session, then a check of the results.
struct LiveWorkoutFlow: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    let route: WorkoutRoute
    let last: [UUID: LastPerformance]
    let onSaved: () -> Void

    @State private var controller: LiveWorkoutController
    @State private var reviewing: Bool

    init(controller: LiveWorkoutController, route: WorkoutRoute, last: [UUID: LastPerformance], onSaved: @escaping () -> Void) {
        _controller = State(initialValue: controller)
        _reviewing = State(initialValue: controller.draft.live?.finishedAt != nil)
        self.route = route
        self.last = last
        self.onSaved = onSaved
    }

    var body: some View {
        if reviewing {
            LogWorkoutView(workout: controller.workout, existing: nil, last: last, route: route, onBack: {
                controller.resume()
                reviewing = false
            }, onSaved: onSaved)
        } else {
            LiveWorkoutView(controller: controller, leave: { close() }, finish: { completedAt in
                controller.finish(completedAt: completedAt)
                reviewing = true
            }, discard: {
                controller.discard()
                close()
            })
        }
    }

    /// Today shows or hides its "Resume workout" card.
    private func close() {
        model.didChange()
        dismiss()
    }
}

/// One block at a time, with its sets, its clock and the weights to use.
struct LiveWorkoutView: View {
    let controller: LiveWorkoutController
    let leave: () -> Void
    /// With the moment a piece still being timed was completed, if it was.
    let finish: (Date?) -> Void
    let discard: () -> Void

    @Environment(\.openURL) private var openURL
    @State private var confirmClose = false
    @State private var asking: (item: WorkoutItem, at: Date)?

    var body: some View {
        let items = controller.workout.items
        VStack(spacing: 0) {
            header
            HStack(spacing: 5) {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    RoundedRectangle(cornerRadius: 2, style: .continuous)
                        .fill(index == controller.blockIndex ? FC.red : controller.draft.isBlockDone(item) ? FC.green : FC.fill)
                        .frame(height: 6)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 6)
            .accessibilityElement()
            .accessibilityLabel("Block \(controller.blockIndex + 1) of \(items.count)")

            TabView(selection: Binding(get: { controller.blockIndex }, set: { controller.show($0) })) {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    LiveBlockPage(controller: controller, index: index, item: item) { openURL($0) }.tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            footer(items)
        }
        .background(FC.bg.ignoresSafeArea())
        .task { await controller.run() }
        // The phone would otherwise lock in the middle of a set.
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        .confirmationDialog("Leave this workout?", isPresented: $confirmClose, titleVisibility: .visible) {
            Button("Leave and resume later", action: leave)
            Button("Discard workout", role: .destructive, action: discard)
            Button("Keep going", role: .cancel) {}
        } message: {
            Text("Your sets are saved on this phone. Discarding deletes them.")
        }
        .confirmationDialog("Did you complete \(asking?.item.title ?? "it")?", isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }),
                            titleVisibility: .visible, presenting: asking) { piece in
            Button("Yes, record my time") { finish(piece.at) }
            Button("No, finish without a time") { finish(nil) }
            Button("Keep going", role: .cancel) {}
        } message: { _ in
            Text("Its clock hasn’t been stopped.")
        }
    }

    private var header: some View {
        HStack {
            GlassIconButton(systemName: "xmark", label: "Leave workout") { confirmClose = true }
            Spacer()
            VStack(spacing: 1) {
                Text(controller.workout.title).font(.headline).lineLimit(1)
                SessionTime(controller: controller)
            }
            Spacer()
            Menu {
                if controller.workout.hasScaling {
                    Picker("How you’re doing it", selection: Binding(get: { controller.draft.tier ?? .rx }, set: { controller.setTier($0) })) {
                        Text("Rx").tag(WorkoutTier.rx)
                        Text("Scaled").tag(WorkoutTier.scaled)
                    }
                }
                SoundToggle(changed: controller.soundChanged)
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(GlassBackground(shape: Circle()))
            }
            .accessibilityLabel("Workout options")
        }
        .padding(.horizontal, 16)
        .frame(height: 58)
    }

    private func footer(_ items: [WorkoutItem]) -> some View {
        let index = controller.blockIndex
        let isLast = index >= items.count - 1
        let done = items.indices.contains(index) && controller.draft.isBlockDone(items[index])
        return VStack(spacing: 10) {
            if let rest = controller.rest {
                RestBar(controller: controller, rest: rest)
            } else if let active = controller.activeClock, active.index != index {
                Button { controller.show(active.index) } label: {
                    Label("\(items[active.index].title) clock is still going", systemImage: "timer").frame(maxWidth: .infinity)
                }
                .buttonStyle(.fc(.tinted))
            }
            if isLast {
                Button {
                    if let piece = controller.openPiece { asking = (piece, Date()) } else { finish(nil) }
                } label: { Label("Finish workout", systemImage: "flag.checkered") }
                    .buttonStyle(.fc(done || items.isEmpty ? .filled : .gray))
            } else {
                Button { withAnimation { controller.show(index + 1) } } label: {
                    Text("Next: \(items[index + 1].title)")
                }
                .buttonStyle(.fc(done ? .filled : .gray))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }
}

private struct SoundToggle: View {
    let changed: () -> Void
    @AppStorage(WorkoutAlerts.soundKey) private var sound = true
    var body: some View {
        Toggle("Timer sounds", systemImage: "speaker.wave.2.fill", isOn: Binding(get: { sound }, set: { sound = $0; changed() }))
    }
}

/// Reads the moving time on its own, so the rest of the screen is not redrawn with it.
private struct SessionTime: View {
    let controller: LiveWorkoutController

    var body: some View {
        let seconds = max(controller.now.timeIntervalSince(controller.draft.live?.startedAt ?? controller.now), 0)
        Text(Format.duration(seconds.rounded(.down))).font(.footnote.monospacedDigit()).foregroundStyle(FC.label2)
            .accessibilityLabel("Session time \(Format.duration(seconds.rounded(.down)))")
    }
}

private struct RestBar: View {
    let controller: LiveWorkoutController
    let rest: LiveSession.Rest

    var body: some View {
        let left = rest.remaining(at: controller.now)
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Eyebrow(text: "Rest", color: FC.green)
                Text(Format.duration(left.rounded(.up))).font(FC.metric(46)).contentTransition(.numericText(countsDown: true))
            }
            Spacer()
            Button("+15 s") { controller.extendRest() }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false)).accessibilityLabel("Add 15 seconds of rest")
            Button("Skip") { controller.skipRest() }.buttonStyle(.fc(.white, size: .medium, fullWidth: false)).accessibilityLabel("Skip rest")
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .background(alignment: .leading) {
            GeometryReader { proxy in
                FC.green.opacity(0.22).frame(width: proxy.size.width * min(left / rest.length, 1))
            }
        }
        .background(FC.bg2)
        .clipShape(RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
    }
}

private struct LiveBlockPage: View {
    let controller: LiveWorkoutController
    let index: Int
    let item: WorkoutItem
    let openVideo: (URL) -> Void

    var body: some View {
        let clock = WorkoutClock(item: item)
        let metrics = item.recordedMetrics
        // An AMRAP or a piece for time has one score; an EMOM or intervals can still be logged by set.
        let bySet = LogForm.allowsMultipleSets(item) && (clock == nil || clock?.kind == .emom || clock?.kind == .intervals)
        let single = metrics.filter { ![.rpe, .comments].contains($0) }
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                title
                instructions
                if item.targetPercentLow != nil { targetCard }
                if let clock { ClockCard(controller: controller, item: item, clock: clock) }
                if bySet {
                    setsCard(metrics)
                } else if !single.isEmpty {
                    FCard {
                        Text(clock?.kind == .amrap ? "Your score" : "Your result").font(.headline)
                        ResultFields(metrics: single, unit: controller.draft.loadUnit, entry: entry(at: 0))
                    }
                }
            }
            .padding(16)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func entry(at index: Int) -> Binding<SetDraft> {
        Binding(
            get: {
                guard let sets = controller.draft.items[item.id], sets.indices.contains(index) else { return SetDraft() }
                return sets[index]
            },
            set: { controller.edit(item.id, index, $0) }
        )
    }

    private var title: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(BlockLetter.at(index))
                .font(FC.brand(36))
                .foregroundStyle(FC.red)
                .frame(minWidth: 40, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title).font(FC.title(.title2))
                if let section = item.section, !section.isEmpty { Text(section).font(.subheadline).foregroundStyle(FC.label2) }
            }
            Spacer(minLength: 8)
            if let video = item.videoUrl.flatMap(URL.init(string:)), video.scheme?.hasPrefix("http") == true {
                Button { openVideo(video) } label: {
                    VideoThumb(photo: .matching(item.title, item.section))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Watch \(item.title) video")
            }
        }
    }

    @ViewBuilder private var instructions: some View {
        let scaling = item.scaledInstructions(for: controller.draft.tier)
        if let text = scaling ?? item.prescription, !text.isEmpty { Prescription(text: text) }
        if scaling != nil, let prescription = item.prescription, !prescription.isEmpty {
            Text("Rx: \(prescription)").font(.footnote).foregroundStyle(FC.label2)
        }
        if let notes = item.notes, !notes.isEmpty { Label(notes, systemImage: "chevron.right").font(.subheadline).foregroundStyle(FC.label2) }
    }

    @ViewBuilder private var targetCard: some View {
        let low = item.targetPercentLow ?? 0, high = max(item.targetPercentHigh ?? low, low)
        let percent = low == high ? "\(Format.number(low))%" : "\(Format.number(low))–\(Format.number(high))%"
        FCard(spacing: 6) {
            Eyebrow(text: "Working weight")
            if item.scaledInstructions(for: controller.draft.tier) != nil {
                Text("Your choice").font(FC.metric(34))
                Text("\(percent) of max is for Rx. Pick a weight that fits the scaling above.").font(.footnote).foregroundStyle(FC.label2)
            } else if let target = controller.targets[item.id] {
                Text(target.label).font(FC.metric(52))
                let best = Format.load(TrainingMath.displayLoad(kilograms: target.maxKg, unit: target.unit).rounded(), unit: target.unit.rawValue)
                Text("\(percent) of your estimated \(best) max").font(.footnote).foregroundStyle(FC.label2)
                if let plates = PlateLoad(load: target.low, unit: target.unit), !plates.perSide.isEmpty {
                    Label("Barbell: \(plates.label) each side for \(Format.number(target.low))", systemImage: "dumbbell.fill").font(.footnote)
                }
            } else {
                Text("\(percent) of max").font(FC.metric(34))
                Text("You haven’t logged this lift yet, so pick a weight by feel. Next time we’ll work it out.").font(.footnote).foregroundStyle(FC.label2)
            }
        }
    }

    private func setsCard(_ metrics: [Metric]) -> some View {
        let sets = controller.draft.items[item.id] ?? []
        let unit = controller.draft.loadUnit
        let current = sets.indices.first { !controller.draft.isSetDone(item, $0) }
        return FCard {
            HStack {
                Text("Sets").font(.headline)
                Spacer()
                if let last = controller.previous(item) { Text("Last time: \(last.label(unit: unit))").font(.footnote).foregroundStyle(FC.label2) }
            }
            ForEach(sets.indices, id: \.self) { index in
                LiveSetRow(number: index + 1, metrics: metrics, unit: unit, entry: entry(at: index), suggestion: controller.suggestion(item, index),
                           done: controller.draft.isSetDone(item, index), current: index == current) { controller.toggleSet(item, index) }
            }
            HStack {
                Button { controller.addSet(item) } label: { Label("Add set", systemImage: "plus") }
                    .buttonStyle(.fc(.gray, size: .small, fullWidth: false))
                if sets.count > 1 {
                    Button("Remove last") { controller.removeLastSet(item) }.buttonStyle(.fc(.destructive, size: .small, fullWidth: false))
                }
            }
        }
    }
}

/// One set: the suggested weight and reps are already there; tap the tick to record them, or a
/// number to change it first.
private struct LiveSetRow: View {
    let number: Int
    let metrics: [Metric]
    let unit: LoadUnit
    @Binding var entry: SetDraft
    let suggestion: SetDraft
    let done: Bool
    /// The set to do now: the only tick in red.
    let current: Bool
    let toggle: () -> Void

    private var ready: Bool { !entry.load.isEmpty || !entry.reps.isEmpty || !suggestion.load.isEmpty || !suggestion.reps.isEmpty }

    var body: some View {
        HStack(spacing: 8) {
            Text("\(number)").font(FC.metric(24)).foregroundStyle(current ? .white : FC.label2).frame(width: 24)
            if metrics.contains(.load) { box($entry.load, hint: suggestion.load, unit: unit.rawValue, keyboard: .decimalPad, label: "Set \(number) load") }
            if metrics.contains(.reps) { box($entry.reps, hint: suggestion.reps, unit: "reps", keyboard: .numberPad, label: "Set \(number) reps") }
            Button(action: toggle) {
                Image(systemName: "checkmark")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(done ? .black : .white)
                    .frame(width: 58, height: 56)
                    .background(done ? FC.green : current && ready ? FC.redFill : FC.bg4, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(!done && !ready)
            .opacity(done || ready ? 1 : 0.4)
            .accessibilityLabel(done ? "Set \(number) done. Undo" : "Complete set \(number)")
        }
    }

    private func box(_ text: Binding<String>, hint: String, unit: String, keyboard: UIKeyboardType, label: String) -> some View {
        HStack(spacing: 4) {
            TextField("", text: text, prompt: Text(hint.isEmpty ? "—" : hint).foregroundStyle(.white.opacity(0.55)))
                .keyboardType(keyboard)
                .multilineTextAlignment(.center)
                .font(FC.metric(28))
                .accessibilityLabel(label)
                .accessibilityValue(text.wrappedValue.isEmpty ? (hint.isEmpty ? "Empty" : "Suggested \(hint)") : text.wrappedValue)
            Text(unit).font(.caption).foregroundStyle(FC.label2)
        }
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity, minHeight: 56)
        .background(done ? FC.green.opacity(0.14) : FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
    }
}

/// The block's clock: waiting, running or done.
private struct ClockCard: View {
    let controller: LiveWorkoutController
    let item: WorkoutItem
    let clock: WorkoutClock

    var body: some View {
        let run = controller.draft.live?.clocks[item.id]
        VStack(spacing: 16) {
            if let run, !run.isStopped {
                ClockFace(controller: controller, clock: clock, run: run)
                HStack(spacing: 10) {
                    Button { controller.togglePause(item) } label: { Label(run.isPaused ? "Resume" : "Pause", systemImage: run.isPaused ? "play.fill" : "pause.fill") }
                        .buttonStyle(.fc(.gray))
                    Button { controller.stopClock(item) } label: { Label(clock.kind == .forTime ? "Finished" : "Stop", systemImage: clock.kind == .forTime ? "flag.checkered" : "stop.fill") }
                        .buttonStyle(.fc(clock.kind == .forTime ? .filled : .gray))
                }
            } else {
                let reading = run.map { clock.reading(at: $0.elapsed(at: Date())) }
                VStack(spacing: 4) {
                    Eyebrow(text: run == nil ? clock.name : "\(clock.name) · Done", color: run == nil ? FC.red : FC.green)
                    Text(reading.map { Format.duration($0.elapsed.rounded(.down)) } ?? clock.detail ?? "Count up").font(FC.metric(60)).minimumScaleFactor(0.5).lineLimit(1)
                    if clock.kind == .forTime, reading?.phase == .finished { Text("Time cap reached").font(.footnote).foregroundStyle(FC.label2) }
                }
                Button { controller.startClock(item) } label: { Label(run == nil ? "Start clock" : "Run it again", systemImage: run == nil ? "play.fill" : "arrow.clockwise") }
                    .buttonStyle(.fc(run == nil ? .filled : .gray))
                    .disabled(controller.activeClock != nil)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }
}

private struct ClockFace: View {
    let controller: LiveWorkoutController
    let clock: WorkoutClock
    let run: ClockRun

    var body: some View {
        let reading = clock.reading(at: run.elapsed(at: controller.now))
        let color = reading.phase == .ready ? FC.yellow : reading.phase == .rest ? FC.green : FC.red
        // For Time counts up; everything else counts down what is left.
        let countsUp = clock.kind == .forTime && reading.phase != .ready
        Ring(progress: progress(reading), size: 252, lineWidth: 12, color: color) {
            VStack(spacing: 4) {
                Eyebrow(text: caption(reading), color: color)
                Text(countsUp ? Format.duration(reading.elapsed.rounded(.down)) : Format.duration(Double(reading.secondsLeft ?? 0)))
                    .font(FC.metric(86)).lineLimit(1).minimumScaleFactor(0.6)
                if clock.rounds > 1 { Text("Round \(reading.round) of \(clock.rounds)").font(.headline) }
                else if countsUp, let left = reading.secondsLeft { Text("\(Format.duration(Double(left))) to the cap").font(.footnote).foregroundStyle(FC.label2) }
            }
            .padding(.horizontal, 26)
        }
        .padding(.vertical, 10) // The ring's line is drawn half outside its size.
        .accessibilityElement(children: .combine)
    }

    private func caption(_ reading: WorkoutClock.Reading) -> String {
        if run.isPaused { return "Paused" }
        switch reading.phase {
        case .ready: return "Get ready"
        case .rest: return "Rest"
        case .finished: return "Done"
        case .work: return clock.kind == .intervals ? "Work" : clock.name
        }
    }

    private func progress(_ reading: WorkoutClock.Reading) -> Double {
        guard let left = reading.remaining else { return 1 }
        switch reading.phase {
        case .ready: return left / WorkoutClock.leadIn
        case .rest: return left / max(clock.rest, 1)
        case .work: return left / max(clock.seconds ?? 1, 1)
        case .finished: return 0
        }
    }
}
