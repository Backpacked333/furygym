import XCTest
@testable import HyroxCore

final class HealthMatchTests: XCTestCase {
    private let log = UUID()

    private func at(_ minutes: Double) -> Date { Date(timeIntervalSince1970: 1_800_000_000 + minutes * 60) }
    private func workout(_ from: Double, _ to: Double, training: Bool = true, logID: UUID? = nil) -> HealthWorkout {
        HealthWorkout(id: UUID(), name: "HIIT", source: "Watch", start: at(from), end: at(to), isTraining: training, logID: logID)
    }
    private func find(_ day: [HealthWorkout], chosen: UUID? = nil, classes: [DateInterval] = []) -> HealthMatch {
        HealthMatch.find(day, log: log, chosen: chosen, classes: classes)
    }

    func testTheOnlyTrainingThatDayIsIt() {
        let (walk, session) = (workout(0, 30, training: false), workout(600, 655))
        XCTAssertEqual(find([walk, session]), .found(session))
        XCTAssertEqual(find([]), .none)
        XCTAssertEqual(find([walk]), .choose([walk]), "a walk is offered, never assumed")
    }

    func testAClassSettlesWhichOne() {
        let (run, session) = (workout(0, 40), workout(598, 662))
        let hour = DateInterval(start: at(600), end: at(660))
        XCTAssertEqual(find([session, run]), .choose([run, session]), "two could be it, so ask")
        XCTAssertEqual(find([session, run], classes: [hour]), .found(session))
        let second = workout(605, 650)
        XCTAssertEqual(find([session, second], classes: [hour]), .choose([session, second]))
        // Stopped by accident and started again: a short one inside the class still counts.
        XCTAssertEqual(find([run, second], classes: [hour]), .found(second))
    }

    func testTheAthletesChoiceWins() {
        let (run, session) = (workout(0, 40), workout(600, 660))
        XCTAssertEqual(find([run, session], chosen: run.id, classes: [DateInterval(start: at(600), end: at(660))]), .found(run))
        XCTAssertEqual(find([session], chosen: run.id), .found(session), "the chosen one was deleted in Health")
        XCTAssertEqual(find([session], chosen: HealthMatch.declined), .choose([session]))
    }

    func testAWatchReplacesWhatTheAppSaved() {
        let ours = workout(600, 650, logID: log)
        XCTAssertEqual(find([ours]), .found(ours))
        let watch = workout(598, 655)
        XCTAssertEqual(find([ours, watch]), .replaces(watch, ours: ours.id))
        XCTAssertEqual(find([ours, workout(0, 40)]), .found(ours), "a run that morning is another session")
        XCTAssertEqual(find([ours, workout(600, 650, training: false)]), .found(ours))
        XCTAssertEqual(find([workout(600, 650, logID: UUID())]), .none, "saved for another log")
    }

    func testEffort() {
        XCTAssertNil(HealthEffort(averageHeartRate: nil, maxHeartRate: nil, calories: 0))
        let effort = HealthEffort(averageHeartRate: 147.6, maxHeartRate: 900, calories: 411.7)
        XCTAssertEqual(effort?.averageHeartRate, 148)
        XCTAssertNil(effort?.maxHeartRate)
        XCTAssertEqual(effort?.summary, "148 bpm average · 412 cal")
        XCTAssertEqual(HealthEffort.summary(heartRate: nil, calories: 90), "90 cal")
        XCTAssertNil(HealthEffort.summary(heartRate: nil, calories: nil))
        XCTAssertNil(HealthEffort(averageHeartRate: .nan, maxHeartRate: .infinity, calories: nil))
    }

    func testOnlyARealSessionHasATime() {
        var live = LiveSession(title: "Squat Day", startedAt: at(0))
        XCTAssertNil(live.trained)
        live.finishedAt = at(50)
        XCTAssertEqual(live.trained, DateInterval(start: at(0), end: at(50)))
        live.finishedAt = at(0.5)
        XCTAssertNil(live.trained)
        live.finishedAt = at(300)
        XCTAssertNil(live.trained, "left open")
    }
}
