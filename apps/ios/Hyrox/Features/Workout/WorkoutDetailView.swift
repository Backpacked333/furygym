import HyroxCore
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
                            Text(detail.workout.title).font(.title.bold())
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

                    ForEach(Array(detail.workout.items.enumerated()), id: \.element.id) { index, item in
                        BlockCard(index: index, item: item, scaled: tier == 1, entries: detail.log?.entries.filter { $0.workoutItemId == item.id } ?? []) { url in openURL(url) }
                    }

                    if let notes = detail.workout.coachNotes, !notes.isEmpty {
                        FCard {
                            Eyebrow(text: "Coach notes", color: FC.red)
                            Text(notes).font(.subheadline)
                        }
                    }
                    if let log = detail.log {
                        logSummary(log)
                        FinishedWorkoutCards(logID: log.id, day: log.performedOn, inClass: log.enrollmentId == nil)
                    }
                    if detail.workout.isRanked {
                        ListGroup {
                            Button { showingLeaderboard = true } label: { ListRow(systemImage: "trophy.fill", iconColor: Color(hex: "#A98500"), title: "Leaderboard", isLast: true) }.buttonStyle(.plain)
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
                .background(FC.bg3, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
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

    private static let colors: [Color] = [FC.red, FC.red, FC.orange, FC.indigo, FC.green, FC.yellow]

    var body: some View {
        let color = Self.colors[index % Self.colors.count]
        let video = item.videoUrl.flatMap(URL.init(string:)).flatMap { $0.scheme?.hasPrefix("http") == true ? $0 : nil }
        FCard {
            HStack(alignment: .top, spacing: 12) {
                Text(String(UnicodeScalar(UInt8(65 + index % 26))))
                    .font(.headline.weight(.heavy))
                    .foregroundStyle(color)
                    .frame(width: 34, height: 34)
                    .background(color.opacity(0.2), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(.headline)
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
                Text(scaling).font(.body)
            } else if let prescription = item.prescription, !prescription.isEmpty {
                Text(prescription).font(.body)
            }
            if let notes = item.notes, !notes.isEmpty {
                Label(notes, systemImage: "chevron.right").font(.subheadline).foregroundStyle(FC.label2)
            }
            if !entries.isEmpty {
                FC.separator.frame(height: 0.5)
                ForEach(entries) { entry in
                    HStack {
                        Text(Format.summary(of: entry)).font(.footnote.monospacedDigit())
                        if entry.isPr { Chip(text: "PR", color: FC.yellow, systemImage: "medal.fill") }
                    }
                }
            } else if !item.recordedMetrics.isEmpty {
                HStack(spacing: 6) {
                    ForEach(item.recordedMetrics, id: \.self) { metric in
                        Text(metric.label).font(.caption.weight(.semibold)).padding(.horizontal, 10).frame(height: 24).background(FC.fill, in: Capsule())
                    }
                }
            }
        }
    }
}
