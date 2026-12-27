import XCTest
@testable import HyroxCore

private func uuid(_ n: Int) -> UUID { UUID(uuidString: String(format: "00000000-0000-4000-8000-%012d", n))! }
private func d(_ text: String) -> DayDate { DayDate(text)! }

final class WorkoutClockTests: XCTestCase {
    private func item(_ kind: String?, seconds: Int? = nil, rounds: Int? = nil, rest: Int? = nil) -> WorkoutItem {
        WorkoutItem(id: uuid(1), title: "Block", metrics: [], timerKind: kind, timerSeconds: seconds, timerRounds: rounds, timerRestSeconds: rest)
    }

    private func check(_ clock: WorkoutClock, at elapsed: TimeInterval, _ phase: WorkoutClock.Reading.Phase, round: Int = 1, left: Int?, line: UInt = #line) {
        let reading = clock.reading(at: elapsed)
        XCTAssertEqual(reading.phase, phase, line: line)
        XCTAssertEqual(reading.round, round, line: line)
        XCTAssertEqual(reading.secondsLeft, left, line: line)
    }

    func testOnlyClocksWithWhatTheyNeedAreRun() {
        XCTAssertNil(WorkoutClock(item: item(nil)))
        XCTAssertNil(WorkoutClock(item: item("tabata", seconds: 20)), "a kind added later must not break older apps")
        XCTAssertNil(WorkoutClock(item: item("amrap")))
        XCTAssertNotNil(WorkoutClock(item: item("for_time")))
    }

    func testAMRAPCountsDownToItsEnd() {
        let clock = WorkoutClock(item: item("amrap", seconds: 480))!
        check(clock, at: -10, .ready, left: 10)
        check(clock, at: -0.2, .ready, left: 1)
        check(clock, at: 0, .work, left: 480)
        check(clock, at: 479.6, .work, left: 1)
        check(clock, at: 480, .finished, left: 0)
        check(clock, at: 90_000, .finished, left: 0)
        XCTAssertEqual(clock.reading(at: 90_000).elapsed, 480, "never counts past the end")
        XCTAssertEqual(clock.detail, "8:00")
    }

    func testEMOMStartsARoundEveryInterval() {
        let clock = WorkoutClock(item: item("emom", seconds: 60, rounds: 10))!
        XCTAssertEqual(clock.total, 600)
        check(clock, at: 59.9, .work, round: 1, left: 1)
        check(clock, at: 60, .work, round: 2, left: 60)
        check(clock, at: 599, .work, round: 10, left: 1)
        check(clock, at: 600, .finished, round: 10, left: 0)
        XCTAssertEqual(clock.detail, "10 × 1:00")
    }

    func testIntervalsAlternateAndSkipTheLastRest() {
        let clock = WorkoutClock(item: item("intervals", seconds: 40, rounds: 3, rest: 20))!
        XCTAssertEqual(clock.total, 160)
        check(clock, at: 39, .work, round: 1, left: 1)
        check(clock, at: 40, .rest, round: 1, left: 20)
        check(clock, at: 60, .work, round: 2, left: 40)
        check(clock, at: 159, .work, round: 3, left: 1)
        check(clock, at: 160, .finished, round: 3, left: 0)
        XCTAssertEqual(clock.detail, "3 × 0:40 / 0:20 rest")
    }

    func testForTimeCountsUpWithOrWithoutACap() {
        let open = WorkoutClock(item: item("for_time"))!
        XCTAssertNil(open.total)
        check(open, at: 5000, .work, left: nil)
        XCTAssertEqual(open.reading(at: 5000).elapsed, 5000)
        let capped = WorkoutClock(item: item("for_time", seconds: 1200))!
        check(capped, at: 1199, .work, left: 1)
        check(capped, at: 1200, .finished, left: 0)
    }

    func testCuesTickTheLastThreeSecondsAndMarkEachChange() {
        let clock = WorkoutClock(item: item("intervals", seconds: 5, rounds: 2, rest: 5))!
        var cues: [WorkoutClock.Cue] = []
        var last = clock.reading(at: -4)
        for tenth in -39...160 {
            let next = clock.reading(at: Double(tenth) / 10)
            if let cue = WorkoutClock.cue(from: last, to: next) { cues.append(cue) }
            last = next
        }
        let countdown: [WorkoutClock.Cue] = [.tick, .tick, .tick]
        XCTAssertEqual(cues, countdown + [.work] + countdown + [.rest] + countdown + [.work] + countdown + [.finish])
    }

    func testARunSurvivesALongSuspendAndAPause() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        let clock = WorkoutClock(item: item("emom", seconds: 60, rounds: 10))!
        var run = ClockRun(now: start)
        XCTAssertEqual(clock.reading(at: run.elapsed(at: start)).secondsLeft, 10)
        XCTAssertEqual(run.endsAt(clock: clock), start.addingTimeInterval(610))

        // Locked for five minutes: the round is still right.
        XCTAssertEqual(clock.reading(at: run.elapsed(at: start.addingTimeInterval(310))).round, 6)

        run.pause(at: start.addingTimeInterval(100))
        run.pause(at: start.addingTimeInterval(200))
        XCTAssertNil(run.endsAt(clock: clock))
        XCTAssertEqual(run.elapsed(at: start.addingTimeInterval(5000)), 90)
        run.resume(at: start.addingTimeInterval(400))
        XCTAssertEqual(run.elapsed(at: start.addingTimeInterval(410)), 100)
        XCTAssertEqual(run.endsAt(clock: clock), start.addingTimeInterval(910))

        run.stop(at: start.addingTimeInterval(5000), clock: clock)
        XCTAssertEqual(run.elapsed(at: start.addingTimeInterval(9999)), 600)
        run.resume(at: start.addingTimeInterval(9999))
        XCTAssertTrue(run.isStopped)
    }
}

final class LoadTargetTests: XCTestCase {
    let squat = WorkoutItem(id: uuid(1), title: "Squat", exerciseId: uuid(101), metrics: [.load, .reps], targetPercentLow: 75, targetPercentHigh: 80)
    let today = d("2026-12-26")

    private func sample(_ kg: Double, _ reps: Int?, _ day: String, exercise: Int = 101) -> LiftSample {
        LiftSample(exerciseId: uuid(exercise), loadKg: kg, reps: reps, performedOn: d(day))
    }

    func testAPercentageBecomesALoadableWeight() throws {
        // 100 kg for 5 is an estimated max of 116.7 kg.
        let samples = [sample(100, 5, "2026-12-01"), sample(200, 1, "2026-12-01", exercise: 102)]
        let kg = try XCTUnwrap(LoadTarget(item: squat, samples: samples, unit: .kg, today: today))
        XCTAssertEqual([kg.low, kg.high], [87.5, 92.5])
        XCTAssertEqual(kg.label, "87.5–92.5 kg")
        let lb = try XCTUnwrap(LoadTarget(item: squat, samples: samples, unit: .lb, today: today))
        XCTAssertEqual([lb.low, lb.high], [195, 205])
        XCTAssertEqual(lb.label, "195–205 lb")
    }

    func testRecentLiftsWinOverOldOnesUnlessThereAreNone() {
        let old = sample(150, 1, "2025-01-01"), recent = sample(100, 1, "2026-12-01")
        XCTAssertEqual(LoadTarget.estimatedMaxKg(exerciseId: uuid(101), samples: [old, recent], today: today)!, 100, accuracy: 0.01)
        XCTAssertEqual(LoadTarget.estimatedMaxKg(exerciseId: uuid(101), samples: [old], today: today)!, 150, accuracy: 0.01)
    }

    func testNothingIsInventedWithoutHistoryOrAPercentage() {
        XCTAssertNil(LoadTarget(item: squat, samples: [], unit: .lb, today: today))
        var plain = squat
        plain.targetPercentLow = nil
        XCTAssertNil(LoadTarget(item: plain, samples: [sample(100, 5, "2026-12-01")], unit: .lb, today: today))
        plain = squat
        plain.exerciseId = nil
        XCTAssertNil(LoadTarget(item: plain, samples: [sample(100, 5, "2026-12-01")], unit: .lb, today: today))
    }

    func testPlatesPerSide() {
        XCTAssertEqual(PlateLoad(load: 225, unit: .lb)?.label, "2 × 45")
        XCTAssertEqual(PlateLoad(load: 190, unit: .lb)?.label, "45 + 25 + 2.5")
        XCTAssertEqual(PlateLoad(load: 45, unit: .lb)?.perSide, [])
        XCTAssertNil(PlateLoad(load: 40, unit: .lb), "lighter than the bar")
        XCTAssertEqual(PlateLoad(load: 92.5, unit: .kg)?.label, "25 + 10 + 1.25")
        XCTAssertEqual(PlateLoad(load: 226, unit: .lb)?.short, 1)
    }
}

final class LiveSessionTests: XCTestCase {
    let squat = WorkoutItem(id: uuid(1), position: 1, title: "Back Squat", exerciseId: uuid(101), metrics: [.load, .reps, .rpe], targetSets: 3, targetReps: 5, restSeconds: 120)
    let circuit = WorkoutItem(id: uuid(2), position: 2, title: "Circuit", metrics: [.time], timerKind: "for_time", timerSeconds: 1200)
    let amrap = WorkoutItem(id: uuid(3), position: 3, title: "AMRAP", metrics: [.reps], timerKind: "amrap", timerSeconds: 480)
    let coolDown = WorkoutItem(id: uuid(4), position: 4, title: "Cool down", metrics: [])
    lazy var workout = Workout(id: uuid(9), title: "Test Day", workoutItems: [squat, circuit, amrap, coolDown])
    let start = Date(timeIntervalSince1970: 1_800_000_000)
    func at(_ seconds: TimeInterval) -> Date { start.addingTimeInterval(seconds) }

    private func started() -> LogDraft {
        var draft = LogForm.newDraft(for: workout, ownerID: uuid(7), enrollmentId: nil, performedOn: d("2026-12-26"), loadUnit: .lb, now: start)
        draft.startLive(workout: workout, now: start)
        return draft
    }

    private func target() -> LoadTarget {
        var item = squat
        item.targetPercentLow = 75
        return LoadTarget(item: item, samples: [LiftSample(exerciseId: uuid(101), loadKg: 100, reps: 5, performedOn: d("2026-12-01"))], unit: .lb, today: d("2026-12-26"))!
    }

    func testStartingLaysOutTheSetsAndKeepsWhatWasTyped() {
        var draft = LogForm.newDraft(for: workout, ownerID: uuid(7), enrollmentId: nil, performedOn: d("2026-12-26"), loadUnit: .lb, now: start)
        draft.items[squat.id]![0].load = "135"
        draft.startLive(workout: workout, now: start)
        XCTAssertEqual(draft.items[squat.id]?.count, 3)
        XCTAssertEqual(draft.items[squat.id]?.first?.load, "135")
        XCTAssertEqual(draft.items[amrap.id]?.count, 1)
        XCTAssertTrue(draft.hasContent, "a started session is offered again even before anything is logged")

        draft.live?.blockIndex = 2
        draft.startLive(workout: workout, now: at(600))
        XCTAssertEqual(draft.live?.startedAt, start, "starting again resumes")
        XCTAssertEqual(draft.live?.blockIndex, 2)
        XCTAssertEqual(draft.items[squat.id]?.count, 3)
    }

    func testOneTapFillsASetAndStartsTheRest() {
        var draft = started()
        let first = draft.suggestedSet(for: squat, index: 0, target: target(), last: nil)
        XCTAssertEqual([first.load, first.reps], ["195", "5"])
        XCTAssertTrue(draft.completeSet(squat, index: 0, suggestion: first, now: at(60)))
        XCTAssertEqual(draft.live?.rest?.endsAt, at(180))
        draft.extendRest(by: 15, now: at(70))
        XCTAssertEqual(draft.live?.rest?.remaining(at: at(70)), 125)

        // The athlete goes heavier; the next set follows them, not the original target.
        draft.items[squat.id]![1].load = "205"
        draft.completeSet(squat, index: 1, suggestion: draft.suggestedSet(for: squat, index: 1, target: target(), last: nil), now: at(200))
        XCTAssertEqual(draft.items[squat.id]?[1].reps, "5")
        XCTAssertEqual(draft.suggestedSet(for: squat, index: 2, target: target(), last: nil).load, "205")
        XCTAssertFalse(draft.isBlockDone(squat))

        draft.completeSet(squat, index: 2, suggestion: draft.suggestedSet(for: squat, index: 2, target: target(), last: nil), now: at(400))
        XCTAssertNil(draft.live?.rest, "no rest after the last set")
        XCTAssertTrue(draft.isBlockDone(squat))
    }

    func testTheRxWeightIsNotSuggestedForTheScaledVersion() {
        var item = squat
        item.targetPercentLow = 75
        var draft = started()
        draft.tier = .scaled
        let last = LastPerformance(loadKg: 100, reps: 3, performedOn: d("2026-12-01"))
        XCTAssertEqual(draft.suggestedSet(for: item, index: 0, target: target(), last: last).load, "195", "no scaled version was written")
        item.scaling = "Use a lighter bar."
        XCTAssertEqual(draft.suggestedSet(for: item, index: 0, target: target(), last: last).load, "")
        draft.items[item.id]![0].load = "95"
        XCTAssertEqual(draft.suggestedSet(for: item, index: 1, target: target(), last: last).load, "95", "what they chose still carries on")
        draft.tier = .rx
        draft.items[item.id]![0].load = ""
        XCTAssertEqual(draft.suggestedSet(for: item, index: 0, target: target(), last: last).load, "195")
    }

    func testARemovedSetStaysRemovedAndEndsItsRest() {
        var draft = started()
        let suggestion = draft.suggestedSet(for: squat, index: 0, target: target(), last: nil)
        draft.completeSet(squat, index: 0, suggestion: suggestion, now: at(60))
        draft.completeSet(squat, index: 1, suggestion: suggestion, now: at(200))
        XCTAssertEqual(draft.live?.rest?.itemID, squat.id)
        draft.removeLastSet(squat, now: at(210))
        XCTAssertNil(draft.live?.rest, "nothing left to rest for")
        XCTAssertTrue(draft.isBlockDone(squat))

        draft.startLive(workout: workout, now: at(600))
        XCTAssertEqual(draft.items[squat.id]?.count, 2)
        XCTAssertTrue(draft.isBlockDone(squat))

        // Removed while checking the results, then added again: a new set is not already ticked.
        draft.items[squat.id]?.removeLast()
        draft.startLive(workout: workout, now: at(700))
        draft.addSet(squat, now: at(710))
        XCTAssertFalse(draft.isSetDone(squat, 1))
    }

    func testNoRestCountdownWhileTheBlocksClockIsRunning() {
        var draft = started()
        draft.startClock(squat, now: at(0))
        XCTAssertTrue(draft.completeSet(squat, index: 0, suggestion: draft.suggestedSet(for: squat, index: 0, target: target(), last: nil), now: at(30)))
        XCTAssertNil(draft.live?.rest)
    }

    func testWithNothingToGoOnTheAthleteTypesTheWeight() {
        var draft = started()
        let last = LastPerformance(loadKg: 100, reps: 3, performedOn: d("2026-12-01"))
        XCTAssertEqual(draft.suggestedSet(for: squat, index: 0, target: nil, last: last).load, "220.5")
        var percent = squat
        percent.targetPercentLow = 80
        XCTAssertEqual(draft.suggestedSet(for: percent, index: 0, target: nil, last: nil).load, "")
        XCTAssertFalse(draft.completeSet(amrap, index: 0, suggestion: SetDraft(), now: at(10)))
        XCTAssertFalse(draft.isSetDone(amrap, 0))
    }

    func testSetsThatWereNotDoneAreNotSubmitted() throws {
        var draft = started()
        let suggestion = draft.suggestedSet(for: squat, index: 0, target: target(), last: nil)
        draft.completeSet(squat, index: 0, suggestion: suggestion, now: at(60))
        draft.completeSet(squat, index: 1, suggestion: suggestion, now: at(200))
        draft.reopenSet(squat, index: 1, now: at(210))
        XCTAssertNil(draft.live?.rest)
        let submission = try LogForm.submission(from: draft, workout: workout).get()
        XCTAssertEqual(submission.entries.map(\.load), [195])

        draft.addSet(squat, now: at(220))
        XCTAssertEqual(draft.items[squat.id]?.count, 4)
        draft.completeSet(squat, index: 3, suggestion: suggestion, now: at(230))
        draft.removeLastSet(squat, now: at(240))
        XCTAssertEqual(draft.items[squat.id]?.count, 3)
        XCTAssertFalse(draft.isSetDone(squat, 3))
    }

    func testForTimeRecordsTheFinishButNotTheCap() {
        let clock = WorkoutClock(item: circuit)!
        var draft = started()
        draft.startClock(circuit, now: at(0))
        draft.stopClock(circuit, clock: clock, now: at(10 + 754.4))
        XCTAssertEqual(draft.items[circuit.id]?.first?.time, "12:34.4")
        XCTAssertTrue(draft.isBlockDone(circuit))

        // Rounded up, so 60.42 does not become 60.4 and beat a 60.41.
        var close = started()
        close.startClock(circuit, now: at(0))
        close.stopClock(circuit, clock: clock, now: at(70.42))
        XCTAssertEqual(close.items[circuit.id]?.first?.time, "1:00.5")

        var abandoned = started()
        abandoned.startClock(circuit, now: at(0))
        abandoned.stopClock(circuit, clock: clock, now: at(200), finished: false)
        XCTAssertEqual(abandoned.items[circuit.id]?.first?.time, "", "ending the workout early is not a result")
        XCTAssertEqual(abandoned.live?.clocks[circuit.id]?.isStopped, true)

        var early = started()
        early.startClock(circuit, now: at(0))
        early.stopClock(circuit, clock: clock, now: at(5))
        XCTAssertEqual(early.items[circuit.id]?.first?.time, "", "stopped before it began")

        var capped = started()
        capped.startClock(circuit, now: at(0))
        capped.settleClocks(workout: workout, now: at(600))
        XCTAssertEqual(capped.live?.clocks[circuit.id]?.isStopped, false)
        capped.settleClocks(workout: workout, now: at(9000))
        XCTAssertEqual(capped.live?.clocks[circuit.id]?.isStopped, true)
        XCTAssertEqual(capped.items[circuit.id]?.first?.time, "", "the cap is not a finishing time")
    }

    func testGoingBackToAFinishedWorkoutDoesNotCountTheTimeAway() {
        var draft = started()
        draft.finishLive(now: at(2700))
        XCTAssertEqual(draft.live?.finishedAt, at(2700))
        draft.startLive(workout: workout, now: at(6300))
        XCTAssertNil(draft.live?.finishedAt)
        draft.finishLive(now: at(6360))
        XCTAssertEqual(draft.durationSeconds, 2760)
    }

    func testFinishingRecordsTheLengthUnlessItWasLeftOpen() throws {
        var draft = started()
        draft.tier = .scaled
        draft.completeSet(squat, index: 0, suggestion: draft.suggestedSet(for: squat, index: 0, target: target(), last: nil), now: at(60))
        draft.finishLive(now: at(2710))
        let submission = try LogForm.submission(from: draft, workout: workout).get()
        XCTAssertEqual(submission.tier, .scaled)
        XCTAssertEqual(submission.durationSeconds, 2710)
        draft.finishLive(now: at(20 * 3600))
        XCTAssertNil(draft.durationSeconds)
    }

    func testASessionSurvivesRelaunch() throws {
        var draft = started()
        draft.tier = .rx
        draft.live?.blockIndex = 1
        draft.completeSet(squat, index: 0, suggestion: draft.suggestedSet(for: squat, index: 0, target: target(), last: nil), now: at(60))
        draft.startClock(circuit, now: at(100))
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        FileDraftStore(directory: folder).save(draft)
        XCTAssertEqual(FileDraftStore(directory: folder).all(), [draft])
    }

    func testDraftsAndRowsFromBeforeLiveWorkoutsStillLoad() throws {
        let draft = LogForm.newDraft(for: workout, ownerID: uuid(7), enrollmentId: nil, performedOn: d("2026-12-26"), loadUnit: .lb, now: start)
        let json = String(decoding: try JSONEncoder().encode(draft), as: UTF8.self)
        XCTAssertFalse(json.contains("live") || json.contains("tier") || json.contains("duration"), "the same file the earlier app wrote")
        let restored = try JSONDecoder().decode(LogDraft.self, from: Data(json.utf8))
        XCTAssertNil(restored.live)
        XCTAssertFalse(restored.hasContent)

        let log = """
        {"id":"\(uuid(20))","workout_id":"\(uuid(9))","performed_on":"2026-12-01","workout_log_entries":[],"coach_feedback":[]}
        """
        XCTAssertNil(try JSONCoding.decoder().decode(WorkoutLog.self, from: Data(log.utf8)).tier)
    }

    func testClocksAndTargetsAreReadFromTheServersRow() throws {
        let json = """
        {"id":"\(uuid(1))","position":1,"title":"Squat","metrics":["load"],"timer_kind":"intervals","timer_seconds":40,"timer_rounds":8,"timer_rest_seconds":20,
         "target_sets":5,"target_reps":3,"target_percent_low":77.5,"target_percent_high":80.0,"rest_seconds":120}
        """
        let item = try JSONCoding.decoder().decode(WorkoutItem.self, from: Data(json.utf8))
        XCTAssertEqual(WorkoutClock(item: item), WorkoutClock(kind: .intervals, seconds: 40, rounds: 8, rest: 20))
        XCTAssertEqual([item.targetSets, item.targetReps, item.restSeconds], [5, 3, 120])
        XCTAssertEqual([item.targetPercentLow, item.targetPercentHigh], [77.5, 80])
    }

    func testEditingALogSendsBackItsTierAndLength() throws {
        let json = """
        {"id":"\(uuid(20))","workout_id":"\(uuid(9))","performed_on":"2026-12-01","notes":"Good","tier":"scaled","duration_seconds":1800,"workout_log_entries":[],"coach_feedback":[]}
        """
        let log = try JSONCoding.decoder().decode(WorkoutLog.self, from: Data(json.utf8))
        let submission = try LogForm.submission(from: LogForm.draft(from: log, ownerID: uuid(7), workout: workout, loadUnit: .lb), workout: workout).get()
        XCTAssertEqual(submission.tier, .scaled)
        XCTAssertEqual(submission.durationSeconds, 1800)
    }
}
