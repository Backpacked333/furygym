import XCTest
@testable import HyroxCore

final class StockPhotoTests: XCTestCase {
    /// The same table is checked in the website's photos.test.ts, so the app and the site agree.
    func testWordsPickThePicture() {
        let table: [(String, String?, StockPhoto)] = [
            ("Squat Day", "Strength", .squat), ("Noon Engine", "Engine", .row), ("8-Minute AMRAP", "Strength", .conditioning),
            ("Pull-up", "Gymnastics", .pullup), ("Selection Prep — 6 Week", nil, .ruck), ("Barbell Base — 4 Week", "Strength", .barbell),
            ("Ruck gear breakdown", nil, .gear), ("Open Gym", "Engine", .row), ("Tomorrow", nil, .squat),
        ]
        for (title, track, photo) in table { XCTAssertEqual(StockPhoto.matching(title, track), photo, title) }
    }
}
