import XCTest
@testable import HyroxCore

final class WhoopTests: XCTestCase {
    private func reply(_ json: String) throws -> WhoopReply { try JSONCoding.decoder().decode(WhoopReply.self, from: Data(json.utf8)) }

    func testReadsWhatTheServerPassesOn() throws {
        let id = UUID()
        let workouts = try XCTUnwrap(reply("""
        {"workouts":[
          {"id":"\(id)","start":"2026-12-27T14:00:00.000Z","end":"2026-12-27T15:00:00.000Z","sport":"functional fitness","pending":false,"strain":12.3,"average_heart_rate":148,"max_heart_rate":181,"calories":412},
          {"id":"\(UUID())","start":"2026-12-27T17:00:00.000Z","end":"2026-12-27T17:30:00.000Z","sport":null,"pending":true,"strain":null,"average_heart_rate":null,"max_heart_rate":null,"calories":null},
          {"id":"\(UUID())","start":"2026-12-27T18:00:00.000Z","end":"2026-12-27T18:30:00.000Z","sport":"walking","pending":false,"strain":2,"average_heart_rate":90,"max_heart_rate":101,"calories":80}]}
        """).workouts)
        XCTAssertEqual(workouts.map(\.workout.name), ["Functional fitness", "Workout", "Walking"])
        XCTAssertEqual(workouts.map(\.workout.isTraining), [true, true, false])
        XCTAssertEqual(workouts[0].effort?.summary, "WHOOP strain 12.3 · 148 bpm average · 412 cal")
        XCTAssertNil(workouts[1].effort)
        // A class settles which of the day's workouts was logged, as with Apple Health.
        let hour = DateInterval(start: workouts[0].start, end: workouts[0].end)
        XCTAssertEqual(HealthMatch.find(workouts.map(\.workout), log: UUID(), chosen: nil, classes: [hour]), .found(workouts[0].workout))
        XCTAssertEqual(try reply(#"{"available":true,"connected":false}"#).connected, false)
        XCTAssertNil(try reply(#"{"recovery":null}"#).recovery)
    }

    func testNumbersKeepTheirSource() {
        XCTAssertEqual(HealthEffort.summary(heartRate: 150, calories: nil, strain: nil, source: .apple), "150 bpm average")
        XCTAssertEqual(HealthEffort.summary(heartRate: 150, calories: nil, strain: nil, source: .whoop), "WHOOP · 150 bpm average")
        XCTAssertEqual(HealthEffort.summary(heartRate: nil, calories: nil, strain: 8, source: .whoop), "WHOOP strain 8.0")
        XCTAssertNil(HealthEffort(averageHeartRate: nil, maxHeartRate: nil, calories: nil, strain: 25, source: .whoop), "outside WHOOP's scale")
    }

    func testADayIsAsLongAsTheClockSays() throws {
        let zone = try XCTUnwrap(TimeZone(identifier: "America/Chicago"))
        XCTAssertEqual(try XCTUnwrap(DayDate("2026-12-27")?.hours(in: zone)).start, Timestamp.parse("2026-12-27T06:00:00Z"))
        XCTAssertEqual(DayDate("2026-11-01")?.hours(in: zone)?.duration, 25 * 3600)
        XCTAssertEqual(DayDate("2026-03-08")?.hours(in: zone)?.duration, 23 * 3600)
    }

    func testRecoveryBands() {
        XCTAssertEqual([0, 33, 34, 66, 67, 100].map(RecoveryLevel.init(score:)), [.low, .low, .moderate, .moderate, .high, .high])
    }

    func testOnlyTheAnswerToThisSignInCounts() throws {
        let state = WhoopSignIn.newState()
        XCTAssertNotNil(state.range(of: "^[A-Za-z0-9]{8}$", options: .regularExpression))
        XCTAssertNotEqual(state, WhoopSignIn.newState())
        func code(_ query: String) throws -> String { try WhoopSignIn.code(from: URL(string: "hyroxgym://whoop/connected?\(query)")!, state: state) }
        XCTAssertEqual(try code("code=a%2Fb&scope=offline&state=\(state)"), "a/b")
        XCTAssertThrowsError(try code("code=abc&state=another1")) { XCTAssertEqual($0 as? WhoopSignIn.Problem, .unexpected) }
        XCTAssertThrowsError(try code("code=abc")) { XCTAssertEqual($0 as? WhoopSignIn.Problem, .unexpected) }
        XCTAssertThrowsError(try code("error=access_denied&state=\(state)")) { XCTAssertEqual($0 as? WhoopSignIn.Problem, .declined) }
    }
}
