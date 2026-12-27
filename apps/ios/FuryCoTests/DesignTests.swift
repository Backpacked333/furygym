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

    /// A font that is missing falls back to the system one without a word, so ask for them by name.
    func testTheDisplayFontsAreInTheApp() {
        for name in ["FuryDisplay-HeavyItalic", "FuryDisplay-Bold"] { XCTAssertNotNil(UIFont(name: name, size: 20), name) }
    }

    func testTheSharedPiecesRender() async throws {
        try await picture("16-shared-pieces", ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack { AppMark(size: 40); Wordmark(size: 17) }
                ScreenHeader(eyebrow: "Sunday, December 27", title: "Today")
                PillSegmented(options: ["Week", "Month", "List"], selection: .constant(0))
                FCard {
                    HStack { TrackChip(name: "Strength", hex: "#FF4245"); Chip(text: "Booked", color: FC.green, systemImage: "checkmark"); Chip(text: "Waitlist #2", color: FC.orange) }
                    Text("210–225 lb").font(FC.metric(40))
                    CapacityBar(booked: 9, capacity: 14)
                    CapacityBar(booked: 12, capacity: 12)
                    Ticks(filled: 13, total: 20, color: FC.yellow, height: 20, wide: true)
                    MiniBars(values: [3, 4, 2, 5, 0, 4, 6, 5, 4, 3, 7, 4])
                }
                Button("Start workout") {}.buttonStyle(.fcFilled)
                Button("Details") {}.buttonStyle(.fc(.gray))
                HStack { Button("Freeze") {}.buttonStyle(.fc(.gray, size: .medium)); Button("Leave") {}.buttonStyle(.fc(.destructive, size: .medium)) }
                ListGroup { ListRow(systemImage: "receipt.fill", title: "Purchase history"); ListRow(title: "Agreements", value: "Signed", isLast: true) }
            }
            .padding(16)
        }.background(FC.bg))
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
          "workout_title":"Squat Day","track":"Strength","track_color":"#FF4245","performed_on":"2026-12-20","tier":"rx","duration_seconds":3300,"heart_rate":148,"calories":412,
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

    func testTheHealthCardRenders() async throws {
        let start = Date(timeIntervalSince1970: 1_797_000_000)
        let watch = HealthWorkout(id: UUID(), name: "HIIT", source: "Apple Watch", start: start, end: start.addingTimeInterval(3300))
        let ours = HealthWorkout(id: UUID(), name: "Cross training", source: "Fury Co.", start: start, end: start.addingTimeInterval(2700), logID: UUID())
        let zone = try XCTUnwrap(TimeZone(identifier: "America/Chicago"))
        try await picture("14-apple-health", ScrollView {
            VStack(spacing: 14) {
                HealthSummaryCard(workout: watch, effort: HealthEffort(averageHeartRate: 148, maxHeartRate: 181, calories: 1012), timeZone: zone) { EmptyView() }
                HealthSummaryCard(workout: ours, effort: nil, timeZone: zone) { EmptyView() }
            }
            .padding(16)
        }.background(FC.bg))
    }

    func testTheWhoopCardsRender() async throws {
        let workouts = try XCTUnwrap(JSONCoding.decoder().decode(WhoopReply.self, from: Data("""
        {"workouts":[
          {"id":"\(UUID())","start":"2026-12-27T14:00:00Z","end":"2026-12-27T14:58:00Z","sport":"functional fitness","pending":false,"strain":14.2,"average_heart_rate":148,"max_heart_rate":181,"calories":612},
          {"id":"\(UUID())","start":"2026-12-27T23:00:00Z","end":"2026-12-27T23:30:00Z","sport":"running","pending":true}]}
        """.utf8)).workouts)
        let zone = try XCTUnwrap(TimeZone(identifier: "America/Chicago"))
        try await picture("15-whoop", ScrollView {
            VStack(spacing: 14) {
                RecoveryRow(score: 78)
                RecoveryRow(score: 52)
                RecoveryRow(score: 21)
                HealthSummaryCard(workout: workouts[0].workout, effort: workouts[0].effort, timeZone: zone, brand: "WHOOP") { EmptyView() }
                HealthSummaryCard(workout: workouts[1].workout, effort: workouts[1].effort, timeZone: zone, brand: "WHOOP", missing: "WHOOP is still working out the numbers. Come back in a few minutes.") { EmptyView() }
                ChooseWorkoutCard(brand: "WHOOP", workouts: workouts.map(\.workout), timeZone: zone) { _ in }
            }
            .padding(16)
        }.background(FC.bg))
    }

    /// Two athletes can share a phone. One connecting Apple Health must not show it to the other.
    func testAppleHealthIsOffUntilConnectedAndOfferedOnce() throws {
        let name = "health-tests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let (alex, sam) = (UUID(), UUID())
        defaults.set([alex.uuidString], forKey: "health.connected")
        let health = Health(defaults: defaults)
        XCTAssertTrue(health.isOn(for: alex))
        XCTAssertFalse(health.isOn(for: sam))
        XCTAssertFalse(health.isOn(for: nil))
        XCTAssertTrue(health.isOffered(to: sam))
        health.declineOffer(sam)
        health.disconnect(alex)
        XCTAssertFalse(health.isOffered(to: sam))
        let later = Health(defaults: defaults)
        XCTAssertFalse(later.isOn(for: alex))
        XCTAssertFalse(later.isOffered(to: alex) || later.isOffered(to: sam))
    }
}
