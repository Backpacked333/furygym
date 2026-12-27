import HyroxCore
import Foundation
import HealthKit
import Observation

/// Reads workouts recorded on an Apple Watch from Apple Health, and saves the ones finished here.
///
/// Off until the athlete connects it. What is read is shown and forgotten: nothing from Apple Health is
/// stored by the app or sent anywhere, except the two numbers an athlete adds to a post themselves.
@MainActor
@Observable
final class Health {
    /// What Apple Health has for a logged workout.
    struct Session {
        var match: HealthMatch
        var choices: [HealthWorkout]
        var workout: HealthWorkout?
        var effort: HealthEffort?
    }

    static var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    @ObservationIgnored private let store = HKHealthStore()
    @ObservationIgnored private let defaults: UserDefaults
    /// The athletes who connected it on this phone. Each decides for themselves on a shared one.
    private var connected: Set<String>
    /// Those who put away the offer to connect.
    private var declined: Set<String>
    /// Bumped when the athlete picks another workout, so every card about it follows.
    private(set) var revision = 0

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        connected = Set(defaults.stringArray(forKey: "health.connected") ?? [])
        declined = Set(defaults.stringArray(forKey: "health.declined") ?? [])
    }

    func isOn(for user: UUID?) -> Bool { user.map { connected.contains($0.uuidString) } ?? false }
    func isOffered(to user: UUID?) -> Bool { Self.isAvailable && !isOn(for: user) && !(user.map { declined.contains($0.uuidString) } ?? true) }

    /// Shows Apple's own sheet the first time. Apple does not tell an app what was refused for reading,
    /// so afterwards a refusal looks the same as having no workouts.
    func connect(_ user: UUID) async throws {
        try await store.requestAuthorization(
            toShare: [HKQuantityType.workoutType()],
            read: [HKQuantityType.workoutType(), HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        )
        connected.insert(user.uuidString)
        remember()
    }

    /// Stops reading and saving, and forgets which workouts were picked. What was saved stays in Health,
    /// where it belongs to the athlete.
    func disconnect(_ user: UUID) {
        connected.remove(user.uuidString)
        defaults.removeObject(forKey: picksKey(user))
        // They know where to find it, so do not offer it again.
        declined.insert(user.uuidString)
        remember()
    }

    func declineOffer(_ user: UUID) {
        declined.insert(user.uuidString)
        remember()
    }

    private func remember() {
        defaults.set(connected.sorted(), forKey: "health.connected")
        defaults.set(declined.sorted(), forKey: "health.declined")
        revision += 1
    }

    // MARK: Which workout it was

    private func picksKey(_ user: UUID) -> String { "health.picks.\(user.uuidString)" }

    /// Remembers which workout in Health a log is. Only its number is kept, on this phone.
    func pick(_ workout: UUID, for log: UUID, user: UUID) {
        var picks = defaults.dictionary(forKey: picksKey(user)) ?? [:]
        picks[log.uuidString] = workout.uuidString
        defaults.set(picks, forKey: picksKey(user))
        revision += 1
    }

    private func picked(for log: UUID, user: UUID) -> UUID? {
        (defaults.dictionary(forKey: picksKey(user))?[log.uuidString] as? String).flatMap(UUID.init(uuidString:))
    }

    // MARK: Reading

    /// - Parameter day: the day of the log, on the gym's calendar.
    func session(for log: UUID, user: UUID, day: DayDate, timeZone: TimeZone, classes: [DateInterval]) async -> Session? {
        guard Self.isAvailable, isOn(for: user), let hours = day.hours(in: timeZone) else { return nil }
        let query = HKSampleQueryDescriptor(
            predicates: [.workout(HKQuery.predicateForSamples(withStart: hours.start, end: hours.end, options: .strictStartDate))],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        // Fails while the phone is locked, or before Apple's sheet was answered. The card says what to do.
        let found = (try? await query.result(for: store)) ?? []
        let workouts = found.map(Self.workout)
        let match = HealthMatch.find(workouts, log: log, chosen: picked(for: log, user: user), classes: classes)
        var session = Session(match: match, choices: HealthMatch.choices(workouts))
        switch match {
        case .found(let workout):
            session.workout = workout
        case .replaces(let workout, let ours):
            session.workout = workout
            // Otherwise the same hour would be in Health twice.
            if let copy = found.first(where: { $0.uuid == ours }), (try? await store.delete(copy)) != nil { pick(workout.id, for: log, user: user) }
        case .choose, .none:
            break
        }
        if let id = session.workout?.id, let sample = found.first(where: { $0.uuid == id }) { session.effort = await effort(of: sample) }
        return session
    }

    /// The workout's own figures, or for one saved without any, what was measured during it.
    private func effort(of workout: HKWorkout) async -> HealthEffort? {
        let (heart, energy) = (HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned))
        let during = HKQuery.predicateForSamples(withStart: workout.startDate, end: workout.endDate, options: .strictStartDate)
        var beats = workout.statistics(for: heart)
        if beats?.averageQuantity() == nil {
            beats = try? await HKStatisticsQueryDescriptor(predicate: .quantitySample(type: heart, predicate: during), options: [.discreteAverage, .discreteMax]).result(for: store)
        }
        var burned = workout.statistics(for: energy)?.sumQuantity()
        if burned == nil {
            burned = (try? await HKStatisticsQueryDescriptor(predicate: .quantitySample(type: energy, predicate: during), options: .cumulativeSum).result(for: store))?.sumQuantity()
        }
        let perMinute = HKUnit.count().unitDivided(by: .minute())
        return HealthEffort(
            averageHeartRate: beats?.averageQuantity()?.doubleValue(for: perMinute), maxHeartRate: beats?.maximumQuantity()?.doubleValue(for: perMinute),
            calories: burned?.doubleValue(for: .kilocalorie())
        )
    }

    /// Average, peak and lowest heart rate over a stretch of time, such as one set or the rest after it.
    /// Nil when Apple Health is off for this athlete, the phone is locked, or nothing was measured then:
    /// a watch takes a reading every few seconds only while a workout is running on it.
    func heartRate(during interval: DateInterval, user: UUID?) async -> HeartRateReading? {
        guard Self.isAvailable, isOn(for: user), interval.duration > 0 else { return nil }
        let within = HKQuery.predicateForSamples(withStart: interval.start, end: interval.end, options: [])
        let beats = try? await HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: HKQuantityType(.heartRate), predicate: within), options: [.discreteAverage, .discreteMax, .discreteMin]
        ).result(for: store)
        let perMinute = HKUnit.count().unitDivided(by: .minute())
        return HeartRateReading(
            average: beats?.averageQuantity()?.doubleValue(for: perMinute), peak: beats?.maximumQuantity()?.doubleValue(for: perMinute),
            low: beats?.minimumQuantity()?.doubleValue(for: perMinute)
        )
    }

    private static func workout(_ sample: HKWorkout) -> HealthWorkout {
        let isOurs = sample.sourceRevision.source.bundleIdentifier == Bundle.main.bundleIdentifier
        return HealthWorkout(
            id: sample.uuid, name: name(sample.workoutActivityType), source: sample.device?.model == "Watch" ? "Apple Watch" : sample.sourceRevision.source.name,
            start: sample.startDate, end: sample.endDate, isTraining: !notTraining.contains(sample.workoutActivityType),
            logID: isOurs ? (sample.metadata?[HKMetadataKeyExternalUUID] as? String).flatMap(UUID.init(uuidString:)) : nil
        )
    }

    private static let notTraining: Set<HKWorkoutActivityType> = [.walking, .hiking, .golf, .cooldown, .mindAndBody, .preparationAndRecovery, .flexibility]

    private static func name(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .traditionalStrengthTraining: "Strength training"
        case .functionalStrengthTraining: "Functional strength"
        case .highIntensityIntervalTraining: "HIIT"
        case .crossTraining: "Cross training"
        case .coreTraining: "Core training"
        case .mixedCardio: "Mixed cardio"
        case .rowing: "Rowing"
        case .running: "Running"
        case .cycling: "Cycling"
        case .walking: "Walking"
        case .hiking: "Hiking"
        case .swimming: "Swimming"
        case .yoga: "Yoga"
        case .cooldown: "Cooldown"
        default: "Workout"
        }
    }

    // MARK: Saving

    /// Saves a workout done with the app following along, so it counts in Health. Only when and how long:
    /// the app measured nothing else. Skipped when a watch recorded it already.
    func save(log: UUID, title: String, trained: DateInterval, for user: UUID) async {
        guard Self.isAvailable, isOn(for: user), store.authorizationStatus(for: HKQuantityType.workoutType()) == .sharingAuthorized else { return }
        let nearby = HKSampleQueryDescriptor(
            predicates: [.workout(HKQuery.predicateForSamples(withStart: trained.start, end: trained.end, options: []))], sortDescriptors: [SortDescriptor(\.startDate)]
        )
        let recorded = ((try? await nearby.result(for: store)) ?? []).map(Self.workout).filter { $0.isTraining && $0.covers(trained.start, trained.end) }
        if let watch = recorded.first {
            if recorded.count == 1, watch.logID == nil { pick(watch.id, for: log, user: user) }
            return
        }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .crossTraining
        configuration.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
        do {
            try await builder.beginCollection(at: trained.start)
            try await builder.addMetadata([HKMetadataKeyExternalUUID: log.uuidString, HKMetadataKeyWorkoutBrandName: title])
            try await builder.endCollection(at: trained.end)
            _ = try await builder.finishWorkout()
        } catch {
            // The log itself is safe. Health is an extra, and a retry could save it twice.
            builder.discardWorkout()
        }
    }
}
