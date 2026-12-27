import Foundation
import HyroxCore
import Supabase

/// Every network call the app makes. Reads and writes go straight to Supabase under row-level
/// security; payments and account deletion go through the Hyrox web app.
///
/// The `select` lists here are mirrored in scripts/refresh-fixtures.mjs, whose captured responses
/// are what HyroxCore's decoding tests run against. Change both together.
struct Backend: Sendable {
    let client: SupabaseClient
    let webBaseURL: URL

    init(config: AppConfig, options: SupabaseClientOptions = .init(auth: .init(emitLocalSessionAsInitialSession: true))) {
        client = SupabaseClient(
            supabaseURL: config.supabaseURL,
            supabaseKey: config.supabaseAnonKey,
            options: options
        )
        webBaseURL = config.webBaseURL
    }

    // MARK: Plumbing

    /// Runs a query and decodes the body with HyroxCore's decoder (snake_case keys, Postgres dates).
    private func fetch<T: Decodable>(_ builder: PostgrestBuilder, as type: T.Type = T.self) async throws -> T {
        let response = try await execute(builder)
        return try JSONCoding.decoder().decode(T.self, from: response.data)
    }

    /// The API returns at most 1,000 rows a request, so anything that must be complete reads page
    /// after page. The query needs a fixed order.
    private func everyRow<T: Decodable>(_ page: (_ from: Int, _ to: Int) -> PostgrestBuilder) async throws -> [T] {
        let size = 1000
        var rows: [T] = []
        while true {
            let next: [T] = try await fetch(page(rows.count, rows.count + size - 1))
            rows += next
            if next.count < size { return rows }
        }
    }

    private func run(_ builder: PostgrestBuilder) async throws {
        _ = try await execute(builder)
    }

    private func execute(_ builder: PostgrestBuilder) async throws -> PostgrestResponse<Void> {
        let userID = currentUserID
        var retries = 0
        while true {
            try Task.checkCancellation()
            guard currentUserID == userID else { throw CancellationError() }
            do {
                return try await builder.execute()
            } catch let error as PostgrestError {
                // Only a confirmed transaction rollback is safe to replay, never a network error.
                guard error.code == "40P01", retries < 2 else { throw error }
                let delay = 50 * (1 << retries) + Int.random(in: 0...50)
                retries += 1
                try await Task.sleep(for: .milliseconds(delay))
            }
        }
    }

    /// A sentence for the athlete, from whatever went wrong.
    static func message(for error: Error) -> String {
        if let postgrest = error as? PostgrestError {
            return ServerMessage.friendly(postgrest.message)
        }
        if let web = error as? WebError {
            return web.message
        }
        if let validation = error as? LogValidationError {
            return validation.description
        }
        if (error as? URLError) != nil {
            return "No connection. Check your signal and try again."
        }
        let text = error.localizedDescription
        return ServerMessage.isKnown(text) ? ServerMessage.friendly(text) : text
    }

    /// A sentence for a failed sign-in. Supabase reports an unconfirmed address only after the
    /// password has matched, so saying so gives nothing away.
    static func signInMessage(for error: Error) -> String {
        if (error as? URLError) != nil {
            return "No connection. Check your signal and try again."
        }
        if (error as? AuthError)?.errorCode == .emailNotConfirmed {
            return "Confirm your email first: open the link we sent when you signed up."
        }
        return "That email and password do not match an account."
    }

    // MARK: Account

    var currentUserID: UUID? { client.auth.currentUser?.id }

    func signIn(email: String, password: String) async throws {
        try await client.auth.signIn(email: email, password: password)
    }

    /// Returns true when the account still needs its email address confirmed before signing in.
    func signUp(fullName: String, email: String, password: String) async throws -> Bool {
        let response = try await client.auth.signUp(email: email, password: password, data: ["full_name": .string(fullName)])
        if case .session = response { return false }
        return true
    }

    func signOut() async {
        try? await client.auth.signOut()
    }

    func gym() async throws -> Gym {
        let rows: [Gym] = try await fetch(
            client.from("gyms")
                .select("id,name,timezone,booking_window_days,cancel_cutoff_minutes,ios_program_purchase_link,milestone_visits,milestone_reward")
                .eq("is_default", value: true)
        )
        guard let gym = rows.first else { throw WebError(message: "The gym could not be loaded.") }
        return gym
    }

    func profile(userID: UUID) async throws -> Profile? {
        let rows: [Profile] = try await fetch(
            client.from("profiles")
                .select("id,email,full_name,phone,units,emergency_contact_name,emergency_contact_phone,date_of_birth")
                .eq("id", value: userID)
        )
        return rows.first
    }

    struct ProfileUpdate: Encodable {
        var fullName: String
        var phone: String?
        var units: String
        var emergencyContactName: String?
        var emergencyContactPhone: String?

        enum CodingKeys: String, CodingKey {
            case fullName = "full_name", phone, units
            case emergencyContactName = "emergency_contact_name", emergencyContactPhone = "emergency_contact_phone"
        }
    }

    func updateProfile(userID: UUID, _ update: ProfileUpdate) async throws {
        try await run(client.from("profiles").update(update, returning: .minimal).eq("id", value: userID))
    }

    // MARK: Notifications

    private struct PhoneParams: Encodable {
        let token: String
        var sandbox: Bool?
        enum CodingKeys: String, CodingKey { case token = "p_token", sandbox = "p_sandbox" }
    }

    func registerPhone(token: String, sandbox: Bool) async throws {
        try await run(client.rpc("register_push_device", params: PhoneParams(token: token, sandbox: sandbox)))
    }

    func removePhone(token: String) async throws {
        try await run(client.rpc("remove_push_device", params: PhoneParams(token: token)))
    }

    func pushPreferences(userID: UUID) async throws -> PushPreferences? {
        let rows: [PushPreferences] = try await fetch(
            client.from("profiles").select("push_waitlist,push_cancelled,push_replies").eq("id", value: userID)
        )
        return rows.first
    }

    /// Changes one switch, so two taps in a row cannot undo each other.
    func setPushPreference(_ column: String, _ on: Bool, userID: UUID) async throws {
        try await run(client.from("profiles").update([column: on], returning: .minimal).eq("id", value: userID))
    }

    // MARK: Community
    // Members never read each other's rows. These functions return what each one chose to share.

    private func call<T: Decodable>(_ function: String, _ params: [String: AnyJSON]) async throws -> T {
        try await fetch(client.rpc(function, params: params))
    }

    private func act(_ function: String, _ params: [String: AnyJSON]) async throws {
        try await run(client.rpc(function, params: params))
    }

    private static func json(_ id: UUID) -> AnyJSON { .string(id.uuidString) }

    func communityMe(gymID: UUID) async throws -> CommunityMe {
        try await call("community_me", ["p_gym": Self.json(gymID)])
    }

    /// Joins, or changes the two choices of someone who has.
    func joinCommunity(gymID: UUID, onLeaderboards: Bool, onTV: Bool) async throws {
        try await act("join_community", ["p_gym": Self.json(gymID), "p_on_leaderboards": .bool(onLeaderboards), "p_on_tv": .bool(onTV)])
    }

    func leaveCommunity(gymID: UUID) async throws {
        try await act("leave_community", ["p_gym": Self.json(gymID)])
    }

    /// Newest first. `before` is the oldest post already shown; it is sent to the next full second,
    /// so posts from that same second come again rather than being missed.
    func communityFeed(gymID: UUID, before: Date? = nil, limit: Int = 20) async throws -> [CommunityPost] {
        try await call("community_feed", [
            "p_gym": Self.json(gymID), "p_before": before.map { AnyJSON.string(Timestamp.format($0.addingTimeInterval(1))) } ?? .null, "p_limit": .integer(limit),
        ])
    }

    func communityThread(postID: UUID) async throws -> CommunityThread {
        try await call("community_post", ["p_post": Self.json(postID)])
    }

    /// Shares one of the athlete's own logs, or changes what they wrote about it.
    /// `effort` is what they chose to add from their watch or WHOOP; nil shows none.
    func shareWorkout(logID: UUID, caption: String, effort: HealthEffort? = nil) async throws -> UUID {
        try await call("share_workout", [
            "p_log": Self.json(logID), "p_caption": .string(caption),
            "p_heart_rate": effort?.averageHeartRate.map { AnyJSON.integer($0) } ?? .null, "p_calories": effort?.calories.map { AnyJSON.integer($0) } ?? .null,
            "p_strain": effort?.strain.map { AnyJSON.double($0) } ?? .null, "p_effort_from": effort.map { AnyJSON.string($0.source.rawValue) } ?? .null,
        ])
    }

    /// The post a log was shared as, if it was.
    func sharedPost(logID: UUID) async throws -> UUID? {
        try await call("shared_post", ["p_log": Self.json(logID)])
    }

    func deleteCommunityPost(id: UUID) async throws {
        try await act("delete_community_post", ["p_post": Self.json(id)])
    }

    func highFive(postID: UUID, _ on: Bool) async throws {
        try await act("high_five", ["p_post": Self.json(postID), "p_on": .bool(on)])
    }

    func addComment(postID: UUID, body: String) async throws {
        try await act("add_community_comment", ["p_post": Self.json(postID), "p_body": .string(body)])
    }

    func deleteComment(id: UUID) async throws {
        try await act("delete_community_comment", ["p_comment": Self.json(id)])
    }

    func report(_ reason: ReportReason, postID: UUID? = nil, commentID: UUID? = nil) async throws {
        try await act("report_community", ["p_reason": .string(reason.rawValue), "p_post": postID.map(Self.json) ?? .null, "p_comment": commentID.map(Self.json) ?? .null])
    }

    func block(userID: UUID, _ on: Bool) async throws {
        try await act("block_member", ["p_user": Self.json(userID), "p_on": .bool(on)])
    }

    func leaderboard(workoutID: UUID) async throws -> [LeaderboardRow] {
        try await call("workout_leaderboard", ["p_workout": Self.json(workoutID)])
    }

    // MARK: Training

    private struct CalendarParams: Encodable {
        let from: String
        let to: String
        enum CodingKeys: String, CodingKey { case from = "p_from", to = "p_to" }
    }

    func calendar(from: DayDate, to: DayDate) async throws -> [CalendarEntry] {
        try await fetch(client.rpc("my_calendar", params: CalendarParams(from: from.description, to: to.description)))
    }

    private static let workoutColumns =
        "id,title,description,coach_notes,scheduled_date,workout_items(id,position,section,title,exercise_id,prescription,scaling,notes,video_url,metrics,benchmark_name,timer_kind,timer_seconds,timer_rounds,timer_rest_seconds,target_sets,target_reps,target_percent_low,target_percent_high,rest_seconds)"

    func workout(id: UUID) async throws -> Workout? {
        let rows: [Workout] = try await fetch(client.from("workouts").select(Backend.workoutColumns).eq("id", value: id))
        return rows.first
    }

    private static let logColumns =
        "id,workout_id,enrollment_id,performed_on,notes,rpe,tier,duration_seconds,workouts(title),workout_log_entries(id,workout_item_id,exercise_id,benchmark_name,set_index,load,load_unit,sets,reps,time_seconds,distance_m,pace_seconds,pace_unit,splits,rpe,comments,is_pr),coach_feedback(id,body,created_at)"

    func recentLogs(limit: Int = 30) async throws -> [WorkoutLog] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("workout_logs").select(Backend.logColumns)
                .eq("user_id", value: userID)
                .order("performed_on", ascending: false)
                .limit(limit)
        )
    }

    func log(workoutID: UUID, enrollmentID: UUID?) async throws -> WorkoutLog? {
        guard let userID = currentUserID else { throw WebError(message: "Sign in to load your workout log.") }
        var query = client.from("workout_logs").select(Backend.logColumns)
            .eq("user_id", value: userID)
            .eq("workout_id", value: workoutID)
        if let enrollmentID {
            query = query.eq("enrollment_id", value: enrollmentID)
        } else {
            query = query.is("enrollment_id", value: nil)
        }
        let rows: [WorkoutLog] = try await fetch(query)
        return rows.first
    }

    /// Published workouts on a date, optionally for one track — the preview on a class's page.
    func workouts(on date: DayDate, trackID: UUID?) async throws -> [Workout] {
        var query = client.from("workouts").select(Backend.workoutColumns).eq("scheduled_date", value: date.description)
        if let trackID { query = query.eq("track_id", value: trackID) }
        return try await fetch(query)
    }

    func log(id: UUID) async throws -> WorkoutLog? {
        let rows: [WorkoutLog] = try await fetch(client.from("workout_logs").select(Backend.logColumns).eq("id", value: id))
        return rows.first
    }

    private struct SubmitParams: Encodable {
        let workout: UUID
        let performedOn: String
        let entries: [LogEntryPayload]
        let enrollment: UUID?
        let notes: String?
        let rpe: Double?
        let tier: WorkoutTier?
        let duration: Int?

        enum CodingKeys: String, CodingKey {
            case tier = "p_tier", duration = "p_duration_seconds"
            case workout = "p_workout", performedOn = "p_performed_on", entries = "p_entries"
            case enrollment = "p_enrollment", notes = "p_notes", rpe = "p_rpe"
        }
    }

    func submitLog(workoutID: UUID, enrollmentID: UUID?, performedOn: DayDate, submission: LogSubmission) async throws -> LogResult {
        let params = SubmitParams(
            workout: workoutID, performedOn: performedOn.description, entries: submission.entries,
            enrollment: enrollmentID, notes: submission.notes, rpe: submission.rpe,
            tier: submission.tier, duration: submission.durationSeconds
        )
        return try await fetch(client.rpc("submit_workout_log", params: params))
    }

    func deleteLog(id: UUID) async throws {
        try await run(client.from("workout_logs").delete(returning: .minimal).eq("id", value: id))
    }

    // MARK: Classes

    private static let classColumns =
        "id,title,starts_at,ends_at,capacity,status,track_name,track_color,coach_name,booked_count,waitlist_count,my_booking_id,my_booking_status,my_waitlist_position,track_id,my_class_cancelled"

    func classSession(id: UUID) async throws -> ClassSession? {
        let rows: [ClassSession] = try await fetch(client.from("class_session_overview").select(Backend.classColumns).eq("id", value: id))
        return rows.first
    }

    func classes(from: Date, to: Date) async throws -> [ClassSession] {
        try await fetch(
            client.from("class_session_overview")
                .select(Backend.classColumns)
                .gte("starts_at", value: Timestamp.format(from))
                .lt("starts_at", value: Timestamp.format(to))
                .order("starts_at")
        )
    }

    private struct SessionParam: Encodable {
        let session: UUID
        enum CodingKeys: String, CodingKey { case session = "p_session" }
    }

    private struct BookingParam: Encodable {
        let booking: UUID
        enum CodingKeys: String, CodingKey { case booking = "p_booking" }
    }

    private struct BookingRow: Decodable {
        let id: UUID
        let status: BookingStatus
    }

    /// Books the class, or joins the waitlist when it is full. Returns the resulting status.
    func book(sessionID: UUID) async throws -> BookingStatus {
        let row: BookingRow = try await fetch(client.rpc("book_class", params: SessionParam(session: sessionID)))
        return row.status
    }

    func cancelBooking(id: UUID) async throws {
        try await run(client.rpc("cancel_booking", params: BookingParam(booking: id)))
    }

    // MARK: Check-in

    func attendance() async throws -> Attendance {
        try await fetch(client.rpc("my_attendance"))
    }

    /// The secret behind this athlete's rotating check-in code. Created on first use.
    func checkInSecret() async throws -> String {
        try await fetch(client.rpc("my_checkin_secret"))
    }

    // MARK: Memberships, programs and waivers

    func plans() async throws -> [MembershipPlan] {
        try await fetch(
            client.from("membership_plans")
                .select("id,name,description,kind,price_cents,currency,billing_interval,class_credits,duration_days")
                .order("position")
        )
    }

    func memberships() async throws -> [Membership] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("memberships")
                .select("id,status,started_at,current_period_end,ends_at,cancel_at_period_end,frozen_until,credits_remaining,stripe_subscription_id,membership_plans(name,kind,price_cents,currency,billing_interval)")
                .eq("user_id", value: userID)
                .order("created_at", ascending: false)
        )
    }

    private static let programColumns = "id,name,slug,summary,description,duration_weeks,days_per_week,price_cents,currency,unlock_mode,grace_days"

    func programs() async throws -> [Program] {
        try await fetch(client.from("programs").select(Backend.programColumns).eq("status", value: "published").order("position"))
    }

    /// What the gym shows in the Hyrox Hub, newest first. Coaches can also read drafts and posts that have ended, so both are left out here.
    func hubPosts(today: DayDate) async throws -> [HubPost] {
        guard currentUserID != nil else { return [] }
        return try await fetch(client.from("hub_posts").select("id,kind,title,body,link,duration").eq("published", value: true)
            .or("ends_on.is.null,ends_on.gte.\(today)").order("created_at", ascending: false))
    }

    func enrollments() async throws -> [Enrollment] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("enrollments")
                .select("id,program_id,start_date,expires_at,status,programs(\(Backend.programColumns))")
                .eq("user_id", value: userID)
                .order("created_at", ascending: false)
        )
    }

    private struct StartParams: Encodable {
        let enrollment: UUID
        let start: String
        enum CodingKeys: String, CodingKey { case enrollment = "p_enrollment", start = "p_start" }
    }

    func setStartDate(enrollmentID: UUID, to date: DayDate) async throws {
        try await run(client.rpc("set_enrollment_start", params: StartParams(enrollment: enrollmentID, start: date.description)))
    }

    /// Required waivers the athlete has not signed yet.
    func unsignedWaivers() async throws -> [Waiver] {
        guard let userID = currentUserID else { return [] }
        struct Signature: Decodable { let waiverId: UUID }
        async let waivers: [Waiver] = fetch(
            client.from("waivers").select("id,title,body,version").eq("active", value: true).eq("required", value: true)
        )
        async let signed: [Signature] = fetch(client.from("waiver_signatures").select("waiver_id").eq("user_id", value: userID))
        let signedRows = try await signed
        let allWaivers = try await waivers
        let signedIDs = Set(signedRows.map(\.waiverId))
        return allWaivers.filter { !signedIDs.contains($0.id) }
    }

    private struct SignParams: Encodable {
        let waiver: UUID
        let signedName: String
        enum CodingKeys: String, CodingKey { case waiver = "p_waiver", signedName = "p_signed_name" }
    }

    func sign(waiverID: UUID, name: String) async throws {
        try await run(client.rpc("sign_waiver", params: SignParams(waiver: waiverID, signedName: name)))
    }

    // MARK: Progress

    func personalRecords() async throws -> [PersonalRecord] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("personal_records")
                .select("exercise_id,exercise_name,reps,load,load_unit,load_kg,performed_on")
                .eq("user_id", value: userID)
                .order("exercise_name")
        )
    }

    func benchmarkResults() async throws -> [BenchmarkResult] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("benchmark_results")
                .select("id,benchmark_name,time_seconds,reps,load,load_unit,distance_m,is_pr,performed_on")
                .eq("user_id", value: userID)
                .order("performed_on")
        )
    }

    func liftSamples(exerciseID: UUID) async throws -> [LiftSample] {
        guard let userID = currentUserID else { return [] }
        return try await everyRow { from, to in
            client.from("workout_log_entries")
                .select("exercise_id,load_kg,reps,performed_on")
                .eq("user_id", value: userID)
                .eq("exercise_id", value: exerciseID)
                .not("load_kg", operator: .is, value: "null")
                .order("performed_on").order("id")
                .range(from: from, to: to)
        }
    }

    /// Every loaded set the athlete has logged, for trends and the "last time" hint.
    func allLiftSamples() async throws -> [LiftSample] {
        guard let userID = currentUserID else { return [] }
        return try await everyRow { from, to in
            client.from("workout_log_entries")
                .select("exercise_id,load_kg,reps,performed_on")
                .eq("user_id", value: userID)
                .not("load_kg", operator: .is, value: "null")
                .not("exercise_id", operator: .is, value: "null")
                .order("performed_on").order("id")
                .range(from: from, to: to)
        }
    }

    func payments() async throws -> [Payment] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("payments")
                .select("id,description,amount_cents,refunded_cents,currency,status,paid_at,created_at")
                .eq("user_id", value: userID)
                .order("created_at", ascending: false)
        )
    }

    // MARK: Camera tracking
    // The cameras write what they noted; the athlete reads only their own rows and decides what
    // goes in a log. Agreeing, withdrawing and saying where they are all go through functions.

    /// Whether the gym offers camera tracking and where this athlete stands. Nil for someone who
    /// is not a member of the gym.
    func myVision(gymID: UUID) async throws -> VisionStatus? {
        try await call("my_vision", ["p_gym": Self.json(gymID)])
    }

    func giveVisionConsent(gymID: UUID, kind: VisionConsentKind, signedName: String, adult: Bool) async throws {
        try await act("give_vision_consent", [
            "p_gym": Self.json(gymID), "p_kind": .string(kind.rawValue), "p_signed_name": .string(signedName), "p_adult": .bool(adult),
        ])
    }

    /// Withdrawing tracking also deletes the photo and everything the cameras noted.
    func withdrawVisionConsent(gymID: UUID, kind: VisionConsentKind) async throws {
        try await act("withdraw_vision_consent", ["p_gym": Self.json(gymID), "p_kind": .string(kind.rawValue)])
    }

    /// "I'm at Rack 2": asks the camera over that area to pick the athlete up.
    func requestVisionLink(zoneID: UUID) async throws {
        try await act("request_vision_link", ["p_zone": Self.json(zoneID)])
    }

    /// Stops the cameras following the athlete for the rest of this visit.
    func endVisionSession() async throws {
        try await run(client.rpc("end_vision_session"))
    }

    /// Marks observed sets as put in a log (`used`) or not wanted (`dismissed`).
    func setVisionSetsStatus(ids: [UUID], status: VisionSetStatus) async throws {
        guard !ids.isEmpty, status != .unknown else { return }
        try await act("set_vision_sets_status", ["p_sets": .array(ids.map(Self.json)), "p_status": .string(status.rawValue)])
    }

    private static let visionSetColumns =
        "id,session_id,zone_id,exercise_id,exercise_key,started_at,ended_at,reps,load_kg,distance_m,exercise_confidence,reps_confidence,load_confidence,status"

    /// What the cameras noted for this athlete on one day of the gym's calendar, oldest first.
    func visionSets(on day: DayDate, in timeZone: TimeZone) async throws -> [VisionSet] {
        guard let userID = currentUserID, let hours = day.hours(in: timeZone) else { return [] }
        return try await fetch(
            client.from("vision_sets").select(Backend.visionSetColumns)
                .eq("user_id", value: userID)
                .gte("started_at", value: Timestamp.format(hours.start))
                .lt("started_at", value: Timestamp.format(hours.end))
                .order("started_at")
                .limit(500)
        )
    }

    /// What the cameras noted during one visit, oldest first.
    func visionSets(sessionID: UUID) async throws -> [VisionSet] {
        guard let userID = currentUserID else { return [] }
        return try await fetch(
            client.from("vision_sets").select(Backend.visionSetColumns)
                .eq("user_id", value: userID)
                .eq("session_id", value: sessionID)
                .order("started_at")
                .limit(500)
        )
    }

    /// Sends the photo the cameras may recognise the athlete by. It goes through the website,
    /// which checks the athlete has agreed and keeps the picture where only the cameras' service
    /// can read it. `jpeg` is the file itself, already made small.
    func uploadVisionFace(jpeg: Data) async throws {
        let token = try await client.auth.session.accessToken
        var request = URLRequest(url: webBaseURL.appendingPathComponent("api/vision/face"))
        request.httpMethod = "PUT"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        request.httpBody = jpeg

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let reply = try? JSONDecoder().decode(WebReply.self, from: data)
            throw WebError(message: Backend.facePhotoMessage(code: reply?.error, fallback: reply?.message), code: reply?.error)
        }
    }

    /// A sentence for each reason the website gives for not keeping a photo.
    static func facePhotoMessage(code: String?, fallback: String?) -> String {
        switch code {
        case "photos_not_configured": return "The gym is not set up to keep photos yet. Camera tracking still works without one."
        case "photo_too_large": return "That photo is too large. Take it again."
        case "invalid_photo": return "That photo could not be read. Take it again."
        case "consent_required": return "Agree to being recognized from a photo first."
        case "not_authenticated": return "Please sign in again."
        default: return fallback ?? "The photo could not be saved. Please try again."
        }
    }

    // MARK: Web app (payments and account deletion)

    struct WebError: Error {
        let message: String
        /// The server's name for the problem, when it gave one.
        var code: String?
    }

    private struct WebReply: Decodable {
        let url: String?
        let message: String?
        let error: String?
    }

    private func post(_ path: String, body: [String: Any]) async throws -> WebReply {
        let data = try await send(path, body: body)
        return (try? JSONDecoder().decode(WebReply.self, from: data)) ?? WebReply(url: nil, message: nil, error: nil)
    }

    /// The athlete's own WHOOP account, through the website, which holds the keys to it.
    func whoop(_ action: String, _ fields: [String: String] = [:]) async throws -> WhoopReply {
        try JSONCoding.decoder().decode(WhoopReply.self, from: try await send("api/whoop", body: fields.merging(["action": action]) { $1 }))
    }

    private func send(_ path: String, body: [String: Any]) async throws -> Data {
        let token = try await client.auth.session.accessToken
        var request = URLRequest(url: webBaseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let reply = try? JSONDecoder().decode(WebReply.self, from: data)
            throw WebError(message: reply?.message ?? "Something went wrong. Please try again.", code: reply?.error)
        }
        return data
    }

    enum Purchase {
        case plan(UUID)
        case program(UUID, start: DayDate)
    }

    /// Asks the web app for a Stripe Checkout page. The page is opened in an in-app browser and
    /// returns through the `hyroxgym://` link.
    func checkoutURL(for purchase: Purchase) async throws -> URL {
        var body: [String: Any] = ["return_to": "app"]
        switch purchase {
        case .plan(let id):
            body["kind"] = "plan"
            body["id"] = id.uuidString.lowercased()
        case .program(let id, let start):
            body["kind"] = "program"
            body["id"] = id.uuidString.lowercased()
            body["start_date"] = start.description
        }
        let reply = try await post("api/stripe/checkout", body: body)
        guard let url = reply.url.flatMap(URL.init(string:)) else { throw WebError(message: "Checkout could not be started.") }
        return url
    }

    func billingPortalURL() async throws -> URL {
        let reply = try await post("api/stripe/portal", body: ["return_to": "app"])
        guard let url = reply.url.flatMap(URL.init(string:)) else { throw WebError(message: "Billing could not be opened.") }
        return url
    }

    /// Permanently deletes the account. Billing is stopped first by the server.
    func deleteAccount() async throws {
        _ = try await post("api/account/delete", body: [:])
        try? await client.auth.signOut(scope: .local)
    }

    enum MembershipChange {
        case freeze(weeks: Int)
        case resume
        case cancel
    }

    /// Freeze, resume or cancel (at the end of the paid period) the athlete's own membership.
    func change(membershipID: UUID, _ change: MembershipChange) async throws {
        var body: [String: Any] = ["membership_id": membershipID.uuidString.lowercased()]
        switch change {
        case .freeze(let weeks):
            body["action"] = "freeze"
            body["weeks"] = weeks
        case .resume: body["action"] = "resume"
        case .cancel: body["action"] = "cancel"
        }
        _ = try await post("api/membership", body: body)
    }

    func programPageURL(slug: String) -> URL {
        webBaseURL.appendingPathComponent("programs").appendingPathComponent(slug)
    }
}
