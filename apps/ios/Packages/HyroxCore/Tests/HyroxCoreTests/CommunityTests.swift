import XCTest
@testable import HyroxCore

final class CommunityTests: XCTestCase {
    private func post(_ highFives: Int, _ mine: Bool) -> CommunityPost {
        CommunityPost(id: UUID(), userId: UUID(), name: "Alex A.", isStaff: false, isMine: false, createdAt: Date(), workoutTitle: "Fran",
                      performedOn: DayDate("2026-12-01")!, prs: [], highFives: highFives, highFived: mine, comments: 0)
    }

    func testAHighFiveCountsOnce() {
        XCTAssertEqual(post(2, false).highFived(true).highFives, 3)
        XCTAssertEqual(post(2, true).highFived(true).highFives, 2)
        XCTAssertEqual(post(2, true).highFived(false).highFives, 1)
        XCTAssertEqual(post(0, true).highFived(false).highFives, 0)
    }

    func testPagesDoNotRepeatAPost() {
        let (a, b, c) = (post(0, false), post(0, false), post(0, false))
        XCTAssertEqual(CommunityPost.appending([b, c], to: [a, b]), [a, b, c])
    }

    private func row(_ item: UUID, _ score: ScoreKind, _ value: Double, _ tier: WorkoutTier?) -> LeaderboardRow {
        LeaderboardRow(itemId: item, title: "Block", score: score, tier: tier, rank: 1, userId: UUID(), name: "Alex A.", isMe: false, value: value)
    }

    func testResultsReadInTheAthletesUnit() {
        XCTAssertEqual(row(UUID(), .load, 100, nil).result(in: .kg), "100 kg")
        XCTAssertEqual(row(UUID(), .load, 102.06, nil).result(in: .lb), "225 lb")
        XCTAssertEqual(row(UUID(), .time, 245, nil).result(in: .lb), "4:05")
        XCTAssertEqual(row(UUID(), .distance, 5000, nil).result(in: .lb), "5 km")
        XCTAssertEqual(row(UUID(), .reps, 312, nil).result(in: .lb), "312 reps")
    }

    func testBoardsKeepRxAndScaledApart() {
        let (squat, fran) = (UUID(), UUID())
        let rows = [row(squat, .load, 100, nil), row(squat, .load, 90, .rx), row(squat, .load, 60, .scaled), row(fran, .time, 200, .rx)]
        XCTAssertEqual(LeaderboardBlock.blocks(rows, scaled: false).map(\.rows.count), [2, 1])
        XCTAssertEqual(LeaderboardBlock.blocks(rows, scaled: true).map(\.id), [squat])
        XCTAssertEqual(LeaderboardBlock.blocks([], scaled: true), [])
    }

    func testEveryRefusalHasASentence() {
        for code in ["community_unavailable", "community_join_first", "community_muted", "community_gone", "community_language", "community_links",
                     "community_too_long", "community_empty", "community_slow_down", "community_removed", "community_own"] {
            XCTAssertTrue(ServerMessage.isKnown(code), code)
        }
    }
}
