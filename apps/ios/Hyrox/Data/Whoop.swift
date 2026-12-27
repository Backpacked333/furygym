import HyroxCore
import Foundation
import Observation

/// An athlete's WHOOP account, read through our website. Nothing it returns is kept on the phone: the
/// screens ask again each time. Only which workout belongs to which log is remembered, by its number.
@MainActor
@Observable
final class Whoop {
    /// What WHOOP has for a logged workout.
    struct Session {
        var match: HealthMatch
        var workouts: [WhoopWorkout]
        var workout: WhoopWorkout? {
            if case .found(let found) = match { workouts.first { $0.id == found.id } } else { nil }
        }
        var choices: [HealthWorkout] { HealthMatch.choices(workouts.map(\.workout)) }
    }

    @ObservationIgnored private let defaults: UserDefaults
    /// Whose account the two below are about. On a shared phone the next athlete starts from nothing.
    private var account: UUID?
    /// Whether the gym has set WHOOP up. Until then it is not mentioned anywhere.
    private var available = false
    private var connected = false
    /// Bumped on every change, so the cards about it follow.
    private(set) var revision = 0

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    func isAvailable(to user: UUID?) -> Bool { user != nil && account == user && available }
    func isOn(for user: UUID?) -> Bool { isAvailable(to: user) && connected }

    /// Asks once per athlete and launch, or again when `force` is set.
    func check(_ backend: Backend, force: Bool = false) async {
        guard let user = backend.currentUserID, force || account != user else { return }
        // Nothing here is worth an error on a page about something else. The next page asks again.
        guard let reply = try? await backend.whoop("status"), backend.currentUserID == user else { return }
        set(user, available: reply.available == true, connected: reply.connected == true)
    }

    private func set(_ user: UUID, available: Bool, connected: Bool) {
        guard account != user || self.available != available || self.connected != connected else { return }
        (account, self.available, self.connected) = (user, available, connected)
        revision += 1
    }

    // MARK: Connecting

    /// - Parameter signIn: shows WHOOP's page and returns the address it ended on.
    func connect(_ backend: Backend, signIn: (URL) async throws -> URL) async throws {
        guard let user = backend.currentUserID else { return }
        let state = WhoopSignIn.newState()
        guard let page = try await backend.whoop("sign_in", ["state": state]).url.flatMap(URL.init(string:)) else { throw WhoopSignIn.Problem.unexpected }
        let code = try WhoopSignIn.code(from: try await signIn(page), state: state)
        guard backend.currentUserID == user else { return }
        _ = try await backend.whoop("connect", ["code": code])
        set(user, available: true, connected: true)
    }

    func disconnect(_ backend: Backend) async throws {
        guard let user = backend.currentUserID else { return }
        _ = try await backend.whoop("disconnect")
        forget(user)
        set(user, available: true, connected: false)
    }

    /// Forgets which workouts were picked.
    func forget(_ user: UUID) { defaults.removeObject(forKey: picksKey(user)) }

    // MARK: Reading

    func session(_ backend: Backend, for log: UUID, day: DayDate, timeZone: TimeZone, classes: [DateInterval]) async throws -> Session? {
        guard let user = backend.currentUserID, isOn(for: user), let hours = day.hours(in: timeZone) else { return nil }
        let reply = try await ask(backend, user, "workouts", ["start": Timestamp.format(hours.start), "end": Timestamp.format(hours.end)])
        // WHOOP includes one that began the evening before.
        let workouts = (reply.workouts ?? []).filter { hours.start <= $0.start && $0.start < hours.end }
        return Session(match: HealthMatch.find(workouts.map(\.workout), log: log, chosen: picked(for: log, user: user), classes: classes), workouts: workouts)
    }

    /// Today's recovery, once WHOOP has it.
    func recovery(_ backend: Backend, today: DayDate, timeZone: TimeZone) async -> Int? {
        guard let user = backend.currentUserID, isOn(for: user), let hours = today.hours(in: timeZone) else { return nil }
        return try? await ask(backend, user, "recovery", ["since": Timestamp.format(hours.start)]).recovery
    }

    private func ask(_ backend: Backend, _ user: UUID, _ action: String, _ fields: [String: String]) async throws -> WhoopReply {
        do {
            return try await backend.whoop(action, fields)
        } catch let error as Backend.WebError where error.code == "whoop_not_connected" {
            // Ended in the WHOOP app, or on another phone.
            if backend.currentUserID == user { set(user, available: true, connected: false) }
            throw error
        }
    }

    // MARK: Which workout it was

    private func picksKey(_ user: UUID) -> String { "whoop.picks.\(user.uuidString)" }

    func pick(_ workout: UUID, for log: UUID, user: UUID) {
        var picks = defaults.dictionary(forKey: picksKey(user)) ?? [:]
        picks[log.uuidString] = workout.uuidString
        defaults.set(picks, forKey: picksKey(user))
        revision += 1
    }

    private func picked(for log: UUID, user: UUID) -> UUID? {
        (defaults.dictionary(forKey: picksKey(user))?[log.uuidString] as? String).flatMap(UUID.init(uuidString:))
    }
}
