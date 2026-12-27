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
}
