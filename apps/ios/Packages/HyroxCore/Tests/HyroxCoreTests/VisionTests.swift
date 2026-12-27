import XCTest
@testable import HyroxCore

private func uuid(_ n: Int) -> UUID { UUID(uuidString: String(format: "00000000-0000-4000-8000-%012d", n))! }
private func d(_ text: String) -> DayDate { DayDate(text)! }

/// Camera tracking: what the server sends, and what the app does with a set the cameras noted.
/// `my_vision.json` is captured from the backend with cameras off, as seeded. `vision_on.json` and
/// `vision_sets.json` are written by hand in the shape the backend sends.
final class VisionTests: XCTestCase {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type = T.self) throws -> T {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"), "missing fixture \(name)")
        return try JSONCoding.decoder().decode(T.self, from: Data(contentsOf: url))
    }

    private let squat = WorkoutItem(id: uuid(1), position: 1, title: "Back Squat", exerciseId: uuid(101), metrics: [.load, .reps], targetSets: 3, targetReps: 5)
    private let row = WorkoutItem(id: uuid(2), position: 2, title: "Row", metrics: [.time, .distance])
    private let pullUps = WorkoutItem(id: uuid(3), position: 3, title: "Pull-up", metrics: [.reps])
    private lazy var workout = Workout(id: uuid(9), title: "Test Day", workoutItems: [squat, row, pullUps])

    private func draft(for workout: Workout, unit: LoadUnit = .lb) -> LogDraft {
        LogForm.newDraft(for: workout, ownerID: uuid(7), enrollmentId: nil, performedOn: d("2026-12-27"), loadUnit: unit,
                         now: Date(timeIntervalSince1970: 1_800_000_000))
    }

    private func seen(_ n: Int, _ key: String, exercise: UUID? = nil, at minutes: Double, for seconds: Double = 40, reps: Int? = nil, sure: Double? = 0.9,
                      kg: Double? = nil, loadSure: Double? = 0.9, exerciseSure: Double? = 0.9, session: Int = 50) -> VisionSet {
        let start = Date(timeIntervalSince1970: 1_800_000_000 + minutes * 60)
        return VisionSet(id: uuid(400 + n), sessionId: uuid(session), exerciseId: exercise, exerciseKey: key, startedAt: start, endedAt: start.addingTimeInterval(seconds),
                         reps: reps, loadKg: kg, exerciseConfidence: exerciseSure, repsConfidence: reps == nil ? nil : sure, loadConfidence: kg == nil ? nil : loadSure)
    }

    // MARK: Decoding

    func testCamerasOffIsWhatASeededGymSends() throws {
        let status: VisionStatus = try fixture("my_vision")
        XCTAssertFalse(status.enabled)
        XCTAssertFalse(status.canOffer)
        XCTAssertNil(status.policies.tracking)
        XCTAssertNil(status.session)
        XCTAssertEqual(status.retentionDays, 14)
        XCTAssertEqual(status.zones, [])
    }

    func testSomeoneWhoIsNotAMemberGetsNoAnswer() throws {
        XCTAssertNil(try JSONCoding.decoder().decode(VisionStatus?.self, from: Data("null".utf8)))
    }

    func testCamerasOnCarriesTheWordingTheVisitAndTheZones() throws {
        let status: VisionStatus = try fixture("vision_on")
        XCTAssertTrue(status.enabled && status.canOffer && status.tracking)
        XCTAssertFalse(status.face || status.hasPhoto)
        XCTAssertEqual(status.policies.tracking?.title, "Camera tracking")
        XCTAssertEqual(status.policies.tracking?.version, 2)
        XCTAssertNil(status.policies.face, "the gym has not published face wording")
        XCTAssertEqual(status.session?.following, false)
        XCTAssertEqual(status.session?.openedAt, Timestamp.parse("2026-12-27T15:02:11.482913+00:00"))
        XCTAssertEqual(status.zones.map(\.name), ["Rack 1", "Rack 2", "Rowers"])
    }

    func testObservedSetsDecodeWithWhateverTheCamerasCouldNotRead() throws {
        let sets: [VisionSet] = try fixture("vision_sets")
        XCTAssertEqual(sets.count, 6)
        XCTAssertEqual(sets[0].exerciseId, uuid(101))
        XCTAssertEqual(sets[0].loadKg, 100)
        XCTAssertEqual(sets[0].seconds, 40)
        XCTAssertEqual(sets[1].loadKg, 102.5)
        XCTAssertNil(sets[2].loadKg)
        XCTAssertNil(sets[2].loadConfidence)
        XCTAssertEqual(sets[3].distanceM, 500)
        XCTAssertNil(sets[3].reps)
        XCTAssertEqual(sets[5].status, .unknown, "a status added later must not break older apps")
    }

    // MARK: Names

    func testExerciseKeysReadAsNames() {
        XCTAssertEqual(VisionText.exerciseName("back_squat"), "Back squat")
        XCTAssertEqual(VisionText.exerciseName("row"), "Row")
        XCTAssertEqual(VisionText.exerciseName("ski_erg_500m"), "Ski erg 500m")
        XCTAssertEqual(VisionText.exerciseName(""), "Exercise")
        XCTAssertEqual(VisionText.key(forTitle: "Back Squat"), "back_squat")
        XCTAssertEqual(VisionText.key(forTitle: "Pull-up"), "pull_up")
        XCTAssertEqual(VisionText.key(forTitle: " KB Swing (24kg) "), "kb_swing_24kg")
    }

    func testASetIsSummedUpInTheAthletesUnit() throws {
        let sets: [VisionSet] = try fixture("vision_sets")
        XCTAssertEqual(sets[0].summary(unit: .lb), "5 × 220.5 lb")
        XCTAssertEqual(sets[0].summary(unit: .kg), "5 × 100 kg")
        XCTAssertEqual(sets[2].summary(unit: .lb), "4 reps")
        XCTAssertEqual(sets[3].summary(unit: .lb), "500 m")
        XCTAssertEqual(seen(1, "plank", at: 0).summary(unit: .lb), "")
    }

    // MARK: Filling the log

    func testFillInTakesWhatTheCamerasWereSureOfAndAsksForTheRest() throws {
        let sets: [VisionSet] = try fixture("vision_sets")
        let fill = VisionFill.fill(workout: workout, sets: sets, draft: draft(for: workout))

        let squats = try XCTUnwrap(fill.items[squat.id])
        XCTAssertEqual(squats.map(\.reps), ["5", "5", ""], "the third set's reps were a guess, so it is left to the athlete")
        XCTAssertEqual(squats.map(\.load), ["220.5", "220.5", "220.5"], "100 kg in pounds, then carried down because the plates were not read")
        XCTAssertEqual(fill.marks[squat.id], [[.reps, .load], [.reps], []], "only the first load was seen by the cameras")

        let rows = try XCTUnwrap(fill.items[row.id])
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows[0].time, "1:52")
        XCTAssertEqual(rows[0].distance, "500")
        XCTAssertEqual(rows[0].distanceUnit, .m)
        XCTAssertEqual(fill.marks[row.id], [[.time, .distance]])

        XCTAssertEqual(fill.items[pullUps.id]?.map(\.reps), ["8"], "matched by name when the cameras sent no exercise id")
        XCTAssertEqual(fill.used, sets.prefix(5).map(\.id))
        XCTAssertEqual(fill.unmatched, [], "the set with a status this app does not know is left out altogether")
        XCTAssertFalse(fill.isEmpty)
    }

    func testFillInOnlyTouchesTheBlocksTheCamerasSaw() throws {
        let sets: [VisionSet] = try fixture("vision_sets")
        var before = draft(for: workout)
        before.notes = "Felt strong"
        let fill = VisionFill.fill(workout: workout, sets: Array(sets.prefix(3)), draft: before)
        let after = fill.applied(to: before, now: Date(timeIntervalSince1970: 1_800_000_100))
        XCTAssertEqual(after.items[squat.id]?.count, 3)
        XCTAssertEqual(after.items[row.id], before.items[row.id])
        XCTAssertEqual(after.notes, "Felt strong")
        XCTAssertEqual(after.updatedAt, Date(timeIntervalSince1970: 1_800_000_100))
        XCTAssertEqual(after.cameraSets, sets.prefix(3).map(\.id), "remembered, to mark as used once the log is saved")

        // Opened again before saving, the same sets are not offered a second time.
        let again = VisionFill.fill(workout: workout, sets: sets, draft: after)
        XCTAssertNil(again.items[squat.id])
        XCTAssertEqual(again.unmatched, [], "what is already in the draft is not listed as missing from it")
        XCTAssertEqual(again.used, [sets[3].id, sets[4].id])
        XCTAssertEqual(again.applied(to: after).cameraSets, sets.prefix(5).map(\.id))
        let restored = try JSONDecoder().decode(LogDraft.self, from: JSONEncoder().encode(after))
        XCTAssertEqual(restored.cameraSets, after.cameraSets, "kept with the draft on the phone")
        XCTAssertEqual(VisionFillResult().applied(to: before), before, "nothing to fill changes nothing")

        // What it fills is what gets sent.
        let submission = try LogForm.submission(from: after, workout: workout).get()
        XCTAssertEqual(submission.entries.map(\.load), [220.5, 220.5, 220.5])
        XCTAssertEqual(submission.entries.map(\.reps), [5, 5, nil])
    }

    func testLoadFallsBackToTheUsualSuggestionAndIsNotMarked() {
        let sets = [seen(1, "back_squat", exercise: uuid(101), at: 0, reps: 5, kg: 100, loadSure: 0.79)]
        let last = [uuid(101): LastPerformance(loadKg: 102.06, reps: 5, performedOn: d("2026-12-20"))]
        let fill = VisionFill.fill(workout: workout, sets: sets, draft: draft(for: workout), last: last)
        XCTAssertEqual(fill.items[squat.id]?.map(\.load), ["225"], "last time's weight, not the camera's reading")
        XCTAssertEqual(fill.marks[squat.id], [[.reps]])

        let none = VisionFill.fill(workout: workout, sets: sets, draft: draft(for: workout))
        XCTAssertEqual(none.items[squat.id]?.map(\.load), [""], "nothing to suggest, so it is left blank")
    }

    func testTheThresholdsAreInclusive() {
        let sets = [seen(1, "back_squat", exercise: uuid(101), at: 0, reps: 5, sure: VisionFill.repsConfidence, kg: 60, loadSure: VisionFill.loadConfidence,
                         exerciseSure: VisionFill.exerciseConfidence)]
        let fill = VisionFill.fill(workout: workout, sets: sets, draft: draft(for: workout, unit: .kg))
        XCTAssertEqual(fill.items[squat.id]?.first?.reps, "5")
        XCTAssertEqual(fill.items[squat.id]?.first?.load, "60")
        XCTAssertEqual(fill.marks[squat.id], [[.reps, .load]])
    }

    func testSetsWithNoPlaceInTheLogAreKeptToShow() {
        let unsure = seen(1, "back_squat", exercise: uuid(101), at: 0, reps: 5, kg: 100, exerciseSure: 0.4)
        let unknown = seen(2, "back_squat", exercise: uuid(101), at: 3, reps: 5, kg: 100, exerciseSure: nil)
        let other = seen(3, "bench_press", exercise: uuid(202), at: 6, reps: 8, kg: 60)
        let fill = VisionFill.fill(workout: workout, sets: [other, unknown, unsure], draft: draft(for: workout))
        XCTAssertTrue(fill.isEmpty)
        XCTAssertEqual(fill.items, [:])
        XCTAssertEqual(fill.unmatched.map(\.id), [unsure.id, unknown.id, other.id], "in the order they happened")
    }

    func testAnExerciseIdBeatsAName() {
        // The cameras say this was a front squat, whatever its key looks like.
        let set = seen(1, "back_squat", exercise: uuid(202), at: 0, reps: 5, kg: 100)
        XCTAssertFalse(VisionFill.matches(squat, set))
        XCTAssertTrue(VisionFill.matches(squat, seen(2, "anything", exercise: uuid(101), at: 0)))
        XCTAssertTrue(VisionFill.matches(pullUps, seen(3, "pull_up", exercise: uuid(303), at: 0)), "a block with no exercise goes by its title")
    }

    func testWhatTheAthleteAlreadyTypedIsNeverReplaced() {
        var typed = draft(for: workout)
        typed.items[squat.id]?[0].load = "245"
        let sets = [seen(1, "back_squat", exercise: uuid(101), at: 0, reps: 5, kg: 100), seen(2, "pull_up", at: 5, reps: 8)]
        let fill = VisionFill.fill(workout: workout, sets: sets, draft: typed)
        XCTAssertNil(fill.items[squat.id])
        XCTAssertEqual(fill.unmatched.map(\.id), [sets[0].id])
        XCTAssertEqual(fill.used, [sets[1].id])
        XCTAssertEqual(fill.applied(to: typed).items[squat.id]?[0].load, "245")
    }

    func testBenchmarksAreLeftToTheAthlete() {
        let fran = WorkoutItem(id: uuid(4), title: "Row", metrics: [.time, .benchmark], benchmarkName: "500 m row")
        let day = Workout(id: uuid(9), title: "Test", workoutItems: [fran])
        let fill = VisionFill.fill(workout: day, sets: [seen(1, "row", at: 0, for: 100)], draft: draft(for: day))
        XCTAssertTrue(fill.isEmpty, "a score that goes on a leaderboard is typed by the person who earned it")
        XCTAssertEqual(fill.unmatched.count, 1)
    }

    func testTheSameExerciseInTwoBlocksIsTakenInOrder() {
        let warmUp = WorkoutItem(id: uuid(5), position: 1, title: "Back Squat", exerciseId: uuid(101), metrics: [.load, .reps], targetSets: 2)
        let working = WorkoutItem(id: uuid(6), position: 2, title: "Back Squat", exerciseId: uuid(101), metrics: [.load, .reps], targetSets: 2)
        let day = Workout(id: uuid(9), title: "Test", workoutItems: [warmUp, working])
        let sets = (0..<5).map { seen($0, "back_squat", exercise: uuid(101), at: Double($0) * 3, reps: 5, kg: 60 + Double($0) * 10) }
        let fill = VisionFill.fill(workout: day, sets: sets.reversed(), draft: draft(for: day, unit: .kg))
        XCTAssertEqual(fill.items[warmUp.id]?.map(\.load), ["60", "70"])
        XCTAssertEqual(fill.items[working.id]?.map(\.load), ["80", "90", "100"], "the last block takes whatever is left")
    }

    func testABlockLoggedOnOneLineGetsACountAndOnlyWhatEverySetAgreedOn() {
        let presses = WorkoutItem(id: uuid(7), title: "Bench Press", metrics: [.load, .sets, .reps])
        let day = Workout(id: uuid(9), title: "Test", workoutItems: [presses])
        let same = (0..<3).map { seen($0, "bench_press", at: Double($0) * 3, reps: 8, kg: 60) }
        let agreed = VisionFill.fill(workout: day, sets: same, draft: draft(for: day, unit: .kg))
        XCTAssertEqual(agreed.items[presses.id]?.count, 1)
        XCTAssertEqual(agreed.items[presses.id]?.first?.sets, "3")
        XCTAssertEqual(agreed.items[presses.id]?.first?.reps, "8")
        XCTAssertEqual(agreed.items[presses.id]?.first?.load, "60")
        XCTAssertEqual(agreed.marks[presses.id], [[.sets, .reps, .load]])
        XCTAssertEqual(agreed.used.count, 3)

        let mixed = same + [seen(3, "bench_press", at: 9, reps: 6, kg: 65)]
        let split = VisionFill.fill(workout: day, sets: mixed, draft: draft(for: day, unit: .kg))
        XCTAssertEqual(split.items[presses.id]?.first?.sets, "4")
        XCTAssertEqual(split.items[presses.id]?.first?.reps, "")
        XCTAssertEqual(split.items[presses.id]?.first?.load, "")
        XCTAssertEqual(split.marks[presses.id], [[.sets]])
    }

    func testSeveralSightingsOfAPieceLoggedOnceAreNotAddedUp() {
        let day = Workout(id: uuid(9), title: "Test", workoutItems: [row])
        let fill = VisionFill.fill(workout: day, sets: [seen(1, "row", at: 0, for: 100), seen(2, "row", at: 4, for: 100)], draft: draft(for: day))
        XCTAssertTrue(fill.isEmpty)
        XCTAssertEqual(fill.unmatched.count, 2)
    }

    // MARK: Work and rest

    func testRestIsTheGapBetweenSetsAndALongGapIsABreak() throws {
        let sets: [VisionSet] = try fixture("vision_sets")
        let timeline = VisionTimeline(sets: sets.reversed())
        XCTAssertEqual(timeline.entries.map(\.observed.exerciseKey), ["back_squat", "back_squat", "back_squat", "row", "pull_up", "kettlebell_swing"])
        XCTAssertEqual(timeline.entries.map { $0.rest?.duration }, [nil, 150, 158, 292, nil, 95], "sixteen minutes before the pull-ups is a break")
        XCTAssertEqual(timeline.entries.map(\.restForExercise), [nil, 150, 158, nil, nil, nil])
        XCTAssertEqual(timeline.entries[1].rest?.start, sets[0].endedAt)
        XCTAssertEqual(timeline.entries[1].rest?.end, sets[1].startedAt)
        XCTAssertEqual(timeline.workSeconds, 287)
        XCTAssertEqual(timeline.restSeconds, 695)
        XCTAssertEqual(timeline.averageRest(for: "back_squat"), 154)
        XCTAssertNil(timeline.averageRest(for: "row"))
        XCTAssertEqual(timeline.averageRest, 173.75)
    }

    func testRestForAnExerciseSkipsWhatWasDoneInBetween() {
        // A superset: squat, pull-up, squat.
        let sets = [seen(1, "back_squat", at: 0), seen(2, "pull_up", at: 1.5, for: 20), seen(3, "back_squat", at: 3)]
        let timeline = VisionTimeline(sets: sets)
        XCTAssertEqual(timeline.entries[2].rest?.duration, 70)
        XCTAssertEqual(timeline.entries[2].restForExercise, 140)
    }

    func testRestIsNotCountedAcrossVisitsOrOverlappingSets() {
        let morning = seen(1, "back_squat", at: 0, session: 50)
        let evening = seen(2, "back_squat", at: 2, session: 51)
        XCTAssertNil(VisionTimeline(sets: [morning, evening]).entries[1].rest)
        let overlapping = seen(3, "back_squat", at: 0.5, session: 50)
        XCTAssertNil(VisionTimeline(sets: [morning, overlapping]).entries[1].rest)
        XCTAssertTrue(VisionTimeline(sets: []).isEmpty)
        XCTAssertNil(VisionTimeline(sets: [morning]).averageRest)
    }

    // MARK: Effort

    func testMaximumHeartRateIsEstimatedFromAgeOnly() {
        XCTAssertEqual(VisionEffort.estimatedMaxHeartRate(dateOfBirth: d("1990-06-15"), today: d("2026-12-27")), 184)
        XCTAssertEqual(VisionEffort.estimatedMaxHeartRate(dateOfBirth: d("1990-06-15"), today: d("2026-06-14")), 185, "the day before a birthday")
        XCTAssertEqual(VisionEffort.estimatedMaxHeartRate(dateOfBirth: d("1990-06-15"), today: d("2026-06-15")), 184)
        XCTAssertNil(VisionEffort.estimatedMaxHeartRate(dateOfBirth: nil, today: d("2026-12-27")))
        XCTAssertNil(VisionEffort.estimatedMaxHeartRate(dateOfBirth: d("2027-01-01"), today: d("2026-12-27")))
        XCTAssertNil(VisionEffort.estimatedMaxHeartRate(dateOfBirth: d("1850-01-01"), today: d("2026-12-27")))
    }

    func testEffortAndRecoveryComeFromHeartRate() {
        XCTAssertEqual(VisionEffort.percent(heartRate: 147.2, of: 184), 80)
        XCTAssertEqual(VisionEffort.percent(heartRate: 200, of: 184), 100)
        XCTAssertNil(VisionEffort.percent(heartRate: 147, of: nil))

        XCTAssertNil(HeartRateReading(average: nil, peak: 170))
        XCTAssertNil(HeartRateReading(average: 0, peak: 170))
        XCTAssertEqual(HeartRateReading(average: 150, peak: nil)?.peak, 150)
        XCTAssertEqual(HeartRateReading(average: 150, peak: nil)?.low, 150)
        XCTAssertEqual(HeartRateReading(average: 150, peak: 171, low: 132)?.peak, 171)
        XCTAssertEqual(HeartRateReading(average: 150, peak: 171, low: 132)?.low, 132)

        let set = HeartRateReading(average: 158, peak: 170, low: 141)
        XCTAssertEqual(VisionEffort.recovery(after: set, rest: HeartRateReading(average: 149, peak: 168, low: 138.4)), 32, "from the set's peak to the lowest of the rest")
        XCTAssertNil(VisionEffort.recovery(after: set, rest: HeartRateReading(average: 172, peak: 175, low: 171)), "it did not come down")
        XCTAssertNil(VisionEffort.recovery(after: nil, rest: set))
        XCTAssertNil(VisionEffort.recovery(after: set, rest: nil))
    }

    // MARK: Errors

    func testEveryCameraErrorHasASentence() {
        for code in ["vision_off", "adults_only", "tracking_consent_required", "consent_required", "no_open_session", "zone_not_found", "signature_required"] {
            XCTAssertTrue(ServerMessage.isKnown(code), code)
        }
        XCTAssertEqual(ServerMessage.friendly("adults_only"), "Camera tracking is for members aged 18 or older.")
        XCTAssertEqual(ServerMessage.friendly("tracking_consent_required"), ServerMessage.friendly("consent_required"),
                       "one code contains the other, so they must say the same thing")
    }

    func testTheProfileCarriesADateOfBirthOnlyWhenThereIsOne() throws {
        let without = try JSONCoding.decoder().decode(Profile.self, from: Data(#"{"id":"\#(uuid(1))","full_name":"Alex","units":"lb"}"#.utf8))
        XCTAssertNil(without.dateOfBirth)
        let with = try JSONCoding.decoder().decode(Profile.self, from: Data(#"{"id":"\#(uuid(1))","full_name":"Alex","units":"lb","date_of_birth":"1990-06-15"}"#.utf8))
        XCTAssertEqual(with.dateOfBirth, d("1990-06-15"))
    }
}
