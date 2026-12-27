import FuryCore
import SwiftUI

/// A workout as the coach wrote it: lettered blocks, scaling, movement notes and video, with the
/// athlete's own log and coach feedback once it is done.
struct WorkoutDetailView: View {
    struct Detail {
        var workout: Workout
        var log: WorkoutLog?
        var last: [UUID: LastPerformance]
        var samples: [LiftSample]
    }

    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    let route: WorkoutRoute

    @State private var logging: Detail?
    @State private var live: LiveWorkoutController?
    @State private var resumed = false
    @State private var reload = 0
    @State private var tier = 0
    @State private var showingLeaderboard = false

    var body: some View {
        AsyncContent(reloadKey: reload, load: load) { detail in
            let hasScaling = detail.workout.hasScaling
            let session = draft(detail)?.live
            let inProgress = session != nil
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ZStack(alignment: .bottomLeading) {
                        HeroBackdrop(photo: .matching(detail.workout.title, detail.workout.items.first?.title)).frame(height: 320)
                        VStack(alignment: .leading, spacing: 8) {
                            Text(detail.workout.title).font(FC.title(.largeTitle)).accessibilityAddTraits(.isHeader)
                            Text(DateText.longDay(route.date, in: model.timeZone)).font(.subheadline).foregroundStyle(FC.label2)
                        }
                        .padding(.horizontal, 20)
                        .padding(.bottom, 8)
                    }
                    .padding(.horizontal, -16)

                    if let description = detail.workout.description, !description.isEmpty {
                        Text(description).font(.subheadline).foregroundStyle(FC.label2).padding(.horizontal, 4)
                    }
                    if hasScaling { PillSegmented(options: ["Rx", "Scaled"], selection: $tier) }

                    // One sheet, as on the whiteboard, with a rule between the blocks.
                    VStack(spacing: 1) {
                        ForEach(Array(detail.workout.items.enumerated()), id: \.element.id) { index, item in
                            BlockCard(index: index, item: item, scaled: tier == 1, entries: detail.log?.entries.filter { $0.workoutItemId == item.id } ?? []) { url in openURL(url) }
                        }
                    }
                    .background(FC.separator)
                    .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))

                    if let notes = detail.workout.coachNotes, !notes.isEmpty {
                        FCard {
                            Eyebrow(text: "Coach notes")
                            Text(notes).font(.subheadline)
                        }
                    }
                    if let log = detail.log {
                        logSummary(log)
                        FinishedWorkoutCards(logID: log.id, day: log.performedOn, inClass: log.enrollmentId == nil)
                    }
                    if detail.workout.isRanked {
                        ListGroup {
                            Button { showingLeaderboard = true } label: { ListRow(systemImage: "trophy.fill", title: "Leaderboard", isLast: true) }.buttonStyle(.plain)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .ignoresSafeArea(edges: .top)
            .screenBackground()
            .bottomBar {
                if detail.log == nil {
                    Button { start(detail) } label: { Label(session?.finishedAt != nil ? "Check and save results" : inProgress ? "Resume workout" : "Start workout", systemImage: session?.finishedAt != nil ? "checkmark" : "play.fill") }
                        .buttonStyle(.fcFilled)
                    Button("Just log results") { logging = detail }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(FC.label2)
                        .frame(minHeight: 34)
                } else {
                    Button { logging = detail } label: { Label("Edit your log", systemImage: "pencil") }.buttonStyle(.fcFilled)
                }
            }
            .onAppear {
                if detail.log?.tier == .scaled { tier = 1 }
                if route.resume, !resumed, inProgress, detail.log == nil { start(detail) }
                resumed = true
            }
        }
        .navigationBarBackButtonHidden()
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { GlassIconButton(systemName: "chevron.left", label: "Back") { dismiss() } }
        }
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: isLogging) { _, now in model.isLogging = now }
        .sheet(isPresented: $showingLeaderboard) { LeaderboardSheet(workoutID: route.workoutID, title: route.title, scaled: tier == 1) }
        .fullScreenCover(isPresented: Binding(get: { logging != nil }, set: { if !$0 { logging = nil } })) {
            if let detail = logging {
                LogWorkoutView(workout: detail.workout, existing: detail.log, last: detail.last, route: route, tier: chosenTier(detail), onSaved: { saved() })
            }
        }
        .fullScreenCover(isPresented: Binding(get: { live != nil }, set: { if !$0 { live = nil } })) {
            if let live { LiveWorkoutFlow(controller: live, route: route, last: live.last, onSaved: { saved() }) }
        }
    }

    private var isLogging: Bool { logging != nil || live != nil }

    private func saved() {
        reload += 1
        model.didChange()
    }

    private func chosenTier(_ detail: Detail) -> WorkoutTier? {
        detail.workout.hasScaling ? (tier == 1 ? .scaled : .rx) : nil
    }

    private func draft(_ detail: Detail) -> LogDraft? {
        model.draft(for: detail.workout, existing: detail.log, route: route, tier: chosenTier(detail))?.draft
    }

    private func start(_ detail: Detail) {
        guard let draft = self.draft(detail) else { return }
        Haptics.tap()
        live = LiveWorkoutController(workout: detail.workout, draft: draft, last: detail.last, samples: detail.samples, today: model.today,
                                     drafts: model.drafts, alerts: WorkoutAlerts())
    }

    private func load() async throws -> Detail {
        guard let workout = try await model.backend.workout(id: route.workoutID) else {
            throw Backend.WebError(message: ServerMessage.friendly("workout_locked"))
        }
        async let log = model.backend.log(workoutID: route.workoutID, enrollmentID: route.enrollmentID)
        async let samples = model.backend.allLiftSamples()
        let lifts = (try? await samples) ?? []
        return Detail(workout: workout, log: try await log, last: LastPerformance.byExercise(lifts), samples: lifts)
    }

    private func logSummary(_ log: WorkoutLog) -> some View {
        FCard {
            HStack {
                Eyebrow(text: "Your log", color: FC.green)
                Spacer()
                if log.prCount > 0 { Chip(text: log.prCount == 1 ? "PR" : "\(log.prCount) PRs", color: FC.yellow, systemImage: "medal.fill") }
            }
            Text("Logged \(DateText.day(log.performedOn, in: model.timeZone))\(log.tier.map { $0 == .unknown ? "" : " · \($0.label)" } ?? "")\(log.durationSeconds.map { " · \(SessionLength.label($0))" } ?? "")\(log.rpe.map { " · RPE \(Format.number($0))" } ?? "")").font(.subheadline)
            if let notes = log.notes, !notes.isEmpty { Text("“\(notes)”").font(.footnote).italic().foregroundStyle(FC.label2) }
            ForEach(log.coachFeedback) { feedback in
                VStack(alignment: .leading, spacing: 4) {
                    Chip(text: "Coach feedback", color: FC.red)
                    Text(feedback.body).font(.subheadline)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
            }
        }
    }
}

/// One lettered block of a workout.
private struct BlockCard: View {
    let index: Int
    let item: WorkoutItem
    let scaled: Bool
    let entries: [LogEntry]
    let openVideo: (URL) -> Void

    var body: some View {
        let video = item.videoUrl.flatMap(URL.init(string:)).flatMap { $0.scheme?.hasPrefix("http") == true ? $0 : nil }
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                Text(BlockLetter.at(index)).font(FC.brand(28)).foregroundStyle(FC.red).frame(width: 34, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(FC.title(.title3))
                    if let section = item.section, !section.isEmpty { Text(section).font(.footnote).foregroundStyle(FC.label2) }
                }
                Spacer(minLength: 8)
                if let video {
                    Button { openVideo(video) } label: {
                        VideoThumb(photo: .matching(item.title, item.section))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Watch \(item.title) video")
                }
            }
            if scaled, let scaling = item.scaling, !scaling.isEmpty {
                Prescription(text: scaling)
            } else if let prescription = item.prescription, !prescription.isEmpty {
                Prescription(text: prescription)
            }
            if let notes = item.notes, !notes.isEmpty {
                Label(notes, systemImage: "chevron.right").font(.subheadline).foregroundStyle(FC.label2)
            }
            if !entries.isEmpty {
                FC.separator.frame(height: 0.5)
                ForEach(entries) { entry in
                    HStack {
                        Text(Format.summary(of: entry)).font(FC.score(.headline))
                        if entry.isPr { Chip(text: "PR", color: FC.yellow, systemImage: "medal.fill") }
                    }
                }
            } else if !item.recordedMetrics.isEmpty {
                HStack(spacing: 6) {
                    ForEach(item.recordedMetrics, id: \.self) { metric in
                        Text(metric.label).font(.caption.weight(.semibold)).padding(.horizontal, 10).frame(height: 24).background(FC.fill, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(FC.bg2)
    }
}

/// What to do, set to be read from the floor: the first line like a score, the rest as text.
struct Prescription: View {
    let text: String

    var body: some View {
        let parts = text.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: true).map { $0.trimmingCharacters(in: .whitespaces) }
        let lead = parts.first ?? ""
        VStack(alignment: .leading, spacing: 4) {
            Text(lead).font(FC.score(lead.count > 44 ? .title3 : .title)).fixedSize(horizontal: false, vertical: true)
            if parts.count > 1 { Text(parts[1]).font(.body).lineSpacing(3) }
        }
        .accessibilityElement(children: .combine)
    }
}

/// A workout in a few lines: each block's letter, its name and the heart of what it asks.
struct BlockLines: View {
    let items: [WorkoutItem]
    var color: Color = FC.red

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(BlockLetter.at(index)).font(FC.brand(15)).foregroundStyle(color).frame(width: 20, alignment: .leading)
                    Text(item.title).font(.subheadline.weight(.semibold)).lineLimit(1).layoutPriority(1)
                    Spacer(minLength: 8)
                    Text(lead(item)).font(FC.score(.subheadline)).foregroundStyle(FC.label2).lineLimit(1)
                }
                .padding(.vertical, 9)
                .overlay(alignment: .top) { if index > 0 { FC.separator.frame(height: 1) } }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func lead(_ item: WorkoutItem) -> String {
        (item.prescription ?? "").split(separator: "\n").first.map(String.init) ?? ""
    }
}
