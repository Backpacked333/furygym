import CoreImage
import FuryCore
import SwiftUI
import XCTest
@testable import FuryCo

@MainActor
final class DesignTests: XCTestCase {
    /// The code is drawn by hand to match the design, so prove a scanner still reads it.
    func testTheRoundedCheckInCodeScans() throws {
        let text = CheckInCode.payload(userID: UUID(), code: "0123456789")
        let code = try XCTUnwrap(CheckInView.qrImage(text))
        // White around it, as on the card.
        let card = UIGraphicsImageRenderer(size: CGSize(width: 320, height: 320)).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 320, height: 320))
            code.draw(in: CGRect(x: 40, y: 40, width: 240, height: 240))
        }
        let detector = try XCTUnwrap(CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]))
        let found = detector.features(in: try XCTUnwrap(CIImage(image: card))).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
        XCTAssertEqual(found, [text])
    }

    func testEveryPhotographIsInTheApp() {
        for photo in StockPhoto.allCases { XCTAssertNotNil(UIImage(named: "Photos/\(photo.rawValue)"), photo.rawValue) }
    }

    func testTheHubRenders() async throws {
        let rows = """
        [{"id":"\(UUID())","kind":"announcement","title":"New Year schedule","body":"One 8:00 AM team workout. No evening classes."},
         {"id":"\(UUID())","kind":"video","title":"Ruck gear breakdown","link":"https://example.com/","duration":"12:04"},
         {"id":"\(UUID())","kind":"offer","title":"Member offer","body":"15% off recovery","link":"https://example.com/"},
         {"id":"\(UUID())","kind":"shop","title":"Shop merch","link":"https://example.com/"}]
        """
        let posts = try JSONCoding.decoder().decode([HubPost].self, from: Data(rows.utf8))
        try await picture("10-fury-hub", ScrollView { HubPosts(posts: posts).padding(16) }.background(FC.bg))
        try await picture("11-heroes", ScrollView {
            VStack(spacing: 12) {
                ForEach(StockPhoto.allCases, id: \.self) { HeroBackdrop(photo: $0).frame(height: 120) }
            }
        }.background(FC.bg))
    }

    func testTheCommunityRenders() async throws {
        let rows = """
        [{"id":"\(UUID())","user_id":"\(UUID())","name":"Alex R.","is_staff":false,"is_mine":false,"created_at":"2026-12-20T18:00:00Z","caption":"Finally! Two years in the making.",
          "workout_title":"Squat Day","track":"Strength","track_color":"#FF4245","performed_on":"2026-12-20","tier":"rx","duration_seconds":3300,
          "prs":[{"title":"Back Squat","load_kg":102.06,"reps":5,"time_seconds":null}],"milestone":100,"high_fives":12,"high_fived":true,"comments":3},
         {"id":"\(UUID())","user_id":"\(UUID())","name":"Casey C.","is_staff":true,"is_mine":false,"created_at":"2026-12-20T17:00:00Z","caption":null,
          "workout_title":"Engine 30","track":null,"track_color":null,"performed_on":"2026-12-20","tier":null,"duration_seconds":null,"prs":[],"milestone":null,"high_fives":0,"high_fived":false,"comments":0}]
        """
        let posts = try JSONCoding.decoder().decode([CommunityPost].self, from: Data(rows.utf8))
        try await picture("12-community", ScrollView {
            VStack(spacing: 14) {
                ForEach(posts) { CommunityPostCard(post: $0, unit: .lb, highFive: {}, comments: { EmptyView() }, menu: { EmptyView() }) }
            }
            .padding(16)
        }.background(FC.bg))

        let fran = UUID()
        let places = (1...5).map { place in
            """
            {"item_id":"\(fran)","title":"Fran","score":"time","tier":"rx","rank":\(place),"user_id":"\(UUID())","name":"Athlete \(place)","is_me":\(place == 3),"value":\(180 + place * 12)}
            """
        }
        let board = try JSONCoding.decoder().decode([LeaderboardRow].self, from: Data("[\(places.joined(separator: ","))]".utf8))
        try await picture("13-leaderboard", ScrollView { LeaderboardList(title: "Race day", rows: board, unit: .lb).padding(16) }.background(FC.bg))
    }
}
