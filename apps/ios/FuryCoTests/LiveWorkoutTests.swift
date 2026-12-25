import AVFoundation
import FuryCore
import SwiftUI
import XCTest
@testable import FuryCo

@MainActor
final class LiveWorkoutTests: XCTestCase {
    private let owner = UUID()
    private let squat = WorkoutItem(id: UUID(), position: 1, section: "Strength", title: "Back Squat", exerciseId: UUID(), prescription: "5 x 5 @ 75-80%",
                                    scaling: "Reduce load to keep every rep the same speed.", videoUrl: "https://example.com/squat", metrics: [.load, .reps, .rpe],
                                    targetSets: 5, targetReps: 5, targetPercentLow: 75, targetPercentHigh: 80, restSeconds: 150)
    private let circuit = WorkoutItem(id: UUID(), position: 2, section: "Main", title: "Work Capacity Circuit", prescription: "5 rounds for time:\n400m run\n15 push-ups\n10 pull-ups",
                                      metrics: [.time, .comments], timerKind: "for_time", timerSeconds: 1800)
    private let intervals = WorkoutItem(id: UUID(), position: 3, title: "Bike Sprints", prescription: "Hard efforts", metrics: [.rpe],
                                        timerKind: "intervals", timerSeconds: 40, timerRounds: 8, timerRestSeconds: 20)
    private let amrap = WorkoutItem(id: UUID(), position: 4, section: "Finisher", title: "8-Minute AMRAP", prescription: "10 kettlebell swings\n10 box jumps\n10 push-ups",
                                    metrics: [.reps], timerKind: "amrap", timerSeconds: 480)
    private lazy var workout = Workout(id: UUID(), title: "Squat Day", workoutItems: [squat, circuit, intervals, amrap])
    private let today = DayDate("2026-12-26")!
    private let drafts = MemoryDraftStore()

    private func controller(history: Bool = true, startedAgo: TimeInterval = 0) -> LiveWorkoutController {
        let samples = history ? [LiftSample(exerciseId: squat.exerciseId!, loadKg: 111.13, reps: 5, performedOn: DayDate("2026-12-12")!)] : []
        let draft = LogForm.newDraft(for: workout, ownerID: owner, enrollmentId: nil, performedOn: today, loadUnit: .lb)
        return LiveWorkoutController(workout: workout, draft: draft, last: LastPerformance.byExercise(samples), samples: samples, today: today,
                                     drafts: drafts, alerts: nil, now: Date().addingTimeInterval(-startedAgo))
    }

    func testEveryChangeIsSavedAndPickedUpAgain() throws {
        let first = controller()
        first.toggleSet(squat, 0)
        first.show(1)
        first.startClock(circuit)
        let saved = try XCTUnwrap(drafts.all().first)
        XCTAssertEqual(saved.items[squat.id]?.first?.reps, "5")
        XCTAssertFalse(saved.items[squat.id]?.first?.load.isEmpty ?? true)

        // As after a force-quit: a new controller from the saved file.
        let second = LiveWorkoutController(workout: workout, draft: saved, last: [:], samples: [], today: today, drafts: drafts, alerts: nil)
        XCTAssertEqual(second.blockIndex, 1)
        XCTAssertEqual(second.activeClock?.index, 1)
        XCTAssertTrue(second.draft.isSetDone(squat, 0))

        second.discard()
        second.toggleSet(squat, 1)
        second.tick(at: Date().addingTimeInterval(7200))
        XCTAssertTrue(drafts.all().isEmpty, "a late change must not bring a discarded workout back")
    }

    func testAClockThatRunsOutWhileThePhoneIsLockedIsSettled() {
        let live = controller()
        live.startClock(amrap)
        live.startClock(circuit)
        XCTAssertEqual(live.activeClock?.index, 3, "one clock at a time")
        live.tick(at: Date().addingTimeInterval(3600))
        XCTAssertNil(live.activeClock)
        XCTAssertTrue(live.draft.isBlockDone(amrap))
    }

    func testFinishingStopsTheClockAndGoingBackKeepsTheSession() {
        let live = controller(startedAgo: 1800)
        live.toggleSet(squat, 0)
        XCTAssertNotNil(live.rest)
        live.finish()
        XCTAssertNil(live.rest)
        XCTAssertEqual(Double(live.draft.durationSeconds ?? 0), 1800, accuracy: 2)
        live.resume()
        XCTAssertNil(live.draft.durationSeconds)
        XCTAssertEqual(drafts.all().first, live.draft, "leaving now must not reopen the results")
        XCTAssertTrue(live.draft.isSetDone(squat, 0))
    }

    func testAFinishedWorkoutReopensWithItsLengthKept() throws {
        let live = controller(startedAgo: 1800)
        live.toggleSet(squat, 0)
        live.finish()
        let saved = try XCTUnwrap(drafts.all().first)
        let later = LiveWorkoutController(workout: workout, draft: saved, last: [:], samples: [], today: today, drafts: drafts, alerts: nil, now: Date().addingTimeInterval(3600))
        XCTAssertNotNil(later.draft.live?.finishedAt)
        XCTAssertEqual(later.draft.durationSeconds, live.draft.durationSeconds)
    }

    func testEndingTheWorkoutOnlyRecordsATimeWhenThePieceWasCompleted() {
        let abandoned = running(1, for: 300)
        XCTAssertEqual(abandoned.openPiece?.id, circuit.id)
        abandoned.finish()
        XCTAssertEqual(abandoned.draft.items[circuit.id]?.first?.time ?? "", "")
        let completed = running(1, for: 300)
        completed.finish(completedAt: Date())
        XCTAssertEqual(completed.draft.items[circuit.id]?.first?.time.hasPrefix("5:00"), true)
        XCTAssertNil(running(3, for: 60).openPiece, "an AMRAP has no finishing time")
        XCTAssertNil(running(1, for: -5).openPiece, "still getting ready")
    }

    func testTheLockScreenShowsTheMostUrgentThing() throws {
        let live = controller()
        XCTAssertEqual(WorkoutAlerts.state(live.draft, workout: workout)?.label, "In progress")
        live.toggleSet(squat, 0)
        let rest = try XCTUnwrap(WorkoutAlerts.state(live.draft, workout: workout))
        XCTAssertTrue(rest.isRest)
        XCTAssertEqual(rest.block, "A · Back Squat")
        XCTAssertEqual(rest.end, live.rest?.endsAt)
        live.show(1)
        XCTAssertEqual(WorkoutAlerts.state(live.draft, workout: workout)?.block, "A · Back Squat", "the rest is still the squat's")
        live.skipRest()
        live.startClock(intervals)
        let clock = try XCTUnwrap(WorkoutAlerts.state(live.draft, workout: workout))
        XCTAssertEqual(clock.block, "C · Bike Sprints")
        XCTAssertEqual(clock.end?.timeIntervalSince(clock.start), 460, "the whole block, because the app cannot change rounds while it is asleep")
        live.togglePause(intervals)
        XCTAssertNotNil(WorkoutAlerts.state(live.draft, workout: workout)?.frozen)
    }

    func testTonesAreValidSounds() throws {
        let player = try AVAudioPlayer(data: Tone.wav(frequency: 880, seconds: 0.25))
        XCTAssertEqual(player.duration, 0.25, accuracy: 0.01)
    }

    // MARK: Pictures

    func testScreensRender() async throws {
        let sets = controller(startedAgo: 1325)
        sets.toggleSet(squat, 0)
        sets.toggleSet(squat, 1)
        try await picture("1-sets-and-rest", screen(sets))

        let new = controller(history: false)
        try await picture("2-no-history", screen(new))

        try await picture("3-for-time", screen(running(1, for: 754)))
        try await picture("4-intervals-rest", screen(running(2, for: 168)))
        try await picture("5-amrap-get-ready", screen(running(3, for: -6)))

        let finished = running(3, for: 100)
        finished.tick(at: Date().addingTimeInterval(1000))
        try await picture("6-amrap-score", screen(finished))

        // Built the way the app builds them: from the form, and from the server's reply.
        var log = running(1, for: 1124).draft
        log.tier = .rx
        log.rpe = "8"
        for index in 0..<5 {
            log.items[squat.id]?[index].load = "245"
            log.items[squat.id]?[index].reps = "5"
        }
        log.stopClock(circuit, clock: WorkoutClock(item: circuit)!, now: Date())
        log.finishLive(now: Date())
        let result = try JSONCoding.decoder().decode(LogResult.self, from: Data("""
        {"log_id":"\(UUID())","prs":[{"title":"Back Squat 5RM","load_kg":111.13,"reps":5}]}
        """.utf8))
        try await picture("7-personal-record", after: 4, WorkoutCompleteView(result: CompletedWorkout(
            title: "Squat Day", result: result, submission: try LogForm.submission(from: log, workout: workout).get(), unit: .lb, weekStreak: 4
        ), done: {}, viewProgress: {}))

        let now = Date()
        try await picture("8-lock-screen", VStack(spacing: 20) {
            WorkoutActivityBanner(workout: "Squat Day", state: .init(block: "A · Back Squat", label: "Rest", isRest: true, start: now, end: now.addingTimeInterval(95)))
            WorkoutActivityBanner(workout: "Squat Day", state: .init(block: "B · Work Capacity Circuit", label: "For Time · Cap 30:00", start: now.addingTimeInterval(-754), end: now.addingTimeInterval(1046)))
            WorkoutActivityBanner(workout: "Squat Day", state: .init(block: "C · Bike Sprints", label: "In progress", start: now.addingTimeInterval(-3700)))
        }.frame(maxHeight: .infinity).background(Color(white: 0.12)))
    }

    /// A session whose clock for one block has been going for `seconds` (negative: getting ready).
    private func running(_ index: Int, for seconds: TimeInterval) -> LiveWorkoutController {
        let live = controller(startedAgo: 1500)
        var draft = live.draft
        draft.live?.blockIndex = index
        draft.startClock(workout.items[index], now: Date().addingTimeInterval(-seconds - WorkoutClock.leadIn))
        return LiveWorkoutController(workout: workout, draft: draft, last: [:], samples: [], today: today, drafts: drafts, alerts: nil)
    }

    private func screen(_ controller: LiveWorkoutController) -> some View {
        LiveWorkoutView(controller: controller, leave: {}, finish: { _ in }, discard: {})
    }

    /// Draws a screen in a real window, attaches it to the test report, and saves it where CI collects it.
    private func picture(_ name: String, after wait: Double = 1.2, _ view: some View) async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: view.preferredColorScheme(.dark).tint(FC.red))
        window.makeKeyAndVisible()
        try await Task.sleep(for: .seconds(wait))
        let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
        window.isHidden = true
        let png = try XCTUnwrap(image.pngData())
        XCTAssertGreaterThan(png.count, 20_000, "\(name) came out blank")
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let folder = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"] {
            let url = URL(fileURLWithPath: folder, isDirectory: true)
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            try png.write(to: url.appendingPathComponent("\(name).png"))
        }
    }
}
