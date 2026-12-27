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

    func testTheCameraCardsRender() async throws {
        let squat = WorkoutItem(id: UUID(), title: "Back Squat", exerciseId: UUID(), metrics: [.load, .reps], targetSets: 3, targetReps: 5)
        let workout = Workout(id: UUID(), title: "Squat Day", workoutItems: [squat])
        let visit = UUID()
        let start = Date(timeIntervalSince1970: 1_797_000_000)
        let sets = [
            VisionSet(id: UUID(), sessionId: visit, exerciseId: squat.exerciseId, exerciseKey: "back_squat", startedAt: start, endedAt: start.addingTimeInterval(40),
                      reps: 5, loadKg: 100, exerciseConfidence: 0.97, repsConfidence: 0.93, loadConfidence: 0.91),
            VisionSet(id: UUID(), sessionId: visit, exerciseId: squat.exerciseId, exerciseKey: "back_squat", startedAt: start.addingTimeInterval(190), endedAt: start.addingTimeInterval(232),
                      reps: 5, loadKg: 100, exerciseConfidence: 0.96, repsConfidence: 0.9, loadConfidence: 0.5),
            VisionSet(id: UUID(), sessionId: visit, exerciseKey: "pull_up", startedAt: start.addingTimeInterval(420), endedAt: start.addingTimeInterval(445),
                      reps: 8, exerciseConfidence: 0.9, repsConfidence: 0.9),
        ]
        let draft = LogForm.newDraft(for: workout, ownerID: UUID(), enrollmentId: nil, performedOn: try XCTUnwrap(DayDate("2026-12-27")), loadUnit: .lb)
        let fill = VisionFill.fill(workout: workout, sets: sets, draft: draft)
        XCTAssertEqual(fill.used, [sets[0].id, sets[1].id])
        XCTAssertEqual(fill.unmatched.map(\.id), [sets[2].id])

        var heart: [UUID: HeartRateReading] = [:]
        heart[sets[0].id] = HeartRateReading(average: 148, peak: 171, low: 131)
        heart[sets[1].id] = HeartRateReading(average: 152, peak: 174, low: 138)
        var rest: [UUID: HeartRateReading] = [:]
        rest[sets[1].id] = HeartRateReading(average: 141, peak: 169, low: 128)
        let zone = try XCTUnwrap(TimeZone(identifier: "America/Chicago"))
        try await picture("16-cameras", ScrollView {
            VStack(spacing: 14) {
                SeenByCamerasCard(workout: workout, fill: fill, noted: sets.count, filled: 0, busy: false, fillIn: {}, dismiss: {})
                TrackedSessionCard(sets: sets, notInLog: Set(fill.unmatched.map(\.id)), unit: .lb, timeZone: zone, heart: heart, restHeart: rest, maxHeartRate: 184)
                CameraTrackingFacts(retentionDays: 14)
                VisionPolicyCard(policy: VisionPolicy(id: UUID(), title: "Camera tracking", body: "Cameras on the gym floor note the exercises you do, your reps, the weight on the bar and your rest.", version: 1))
            }
            .padding(16)
        }.background(FC.bg))
    }

    func testAFacePhotoIsMadeSmallBeforeItLeavesThePhone() throws {
        // A phone camera's picture: far larger than the cameras need to recognise a face.
        let size = CGSize(width: 3024, height: 4032)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let large = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.darkGray.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            UIColor.orange.setFill()
            context.cgContext.fillEllipse(in: CGRect(x: 900, y: 1200, width: 1200, height: 1600))
        }
        let jpeg = try XCTUnwrap(FacePhoto.jpeg(from: large))
        XCTAssertLessThanOrEqual(jpeg.count, FacePhoto.byteLimit)
        XCTAssertGreaterThan(jpeg.count, 1000, "the website refuses anything this small as not a photo")
        XCTAssertEqual(Array(jpeg.prefix(3)), [0xFF, 0xD8, 0xFF], "a JPEG, which is all the website accepts")
        XCTAssertEqual(Array(jpeg.suffix(2)), [0xFF, 0xD9])
        let small = try XCTUnwrap(UIImage(data: jpeg))
        XCTAssertEqual(max(small.size.width, small.size.height) * small.scale, 720)
        XCTAssertEqual(min(small.size.width, small.size.height) * small.scale, 540)
    }

    func testEveryReasonAPhotoIsRefusedHasASentence() {
        for code in ["photos_not_configured", "photo_too_large", "invalid_photo", "consent_required", "not_authenticated"] {
            XCTAssertNotEqual(Backend.facePhotoMessage(code: code, fallback: nil), Backend.facePhotoMessage(code: nil, fallback: nil), code)
        }
        XCTAssertEqual(Backend.facePhotoMessage(code: "unavailable", fallback: "Try again in a moment."), "Try again in a moment.")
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
