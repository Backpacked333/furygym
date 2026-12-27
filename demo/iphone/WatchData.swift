import HealthKit
import SwiftUI

/// Stands in for an Apple Watch, which the simulator does not have: writes one made-up strength
/// workout, with heart rate and energy, into Apple Health. Only part of the filmed copy (demo.yml).
@main
struct WatchData: App {
    @State private var state = "Writing"

    var body: some Scene {
        WindowGroup {
            Text(state).task {
                do {
                    try await write()
                    state = "Saved"
                } catch {
                    state = "Failed: \(error)"
                }
            }
        }
    }

    private func write() async throws {
        let store = HKHealthStore()
        let (heart, energy) = (HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned))
        try await store.requestAuthorization(toShare: [HKQuantityType.workoutType(), heart, energy], read: [])
        let watch = HKDevice(name: "Apple Watch", manufacturer: "Apple Inc.", model: "Watch", hardwareVersion: nil, firmwareVersion: nil, softwareVersion: nil, localIdentifier: nil, udiDeviceIdentifier: nil)
        let minutes = 52
        let end = Date().addingTimeInterval(-10 * 60), start = end.addingTimeInterval(-Double(minutes) * 60)
        let perMinute = HKUnit.count().unitDivided(by: .minute())
        // Warming up, then up with every set and down with every rest.
        let beats = stride(from: 0, to: minutes * 60, by: 10).map { second -> HKSample in
            let minute = Double(second) / 60, at = start.addingTimeInterval(Double(second))
            let rate = 96 + 42 * min(1, minute / 12) + 24 * sin(minute * 2 * .pi / 3.5) * min(1, minute / 12) + 4 * sin(minute * 5)
            return HKQuantitySample(type: heart, quantity: HKQuantity(unit: perMinute, doubleValue: rate.rounded()), start: at, end: at, device: watch, metadata: nil)
        }
        let burned = (0..<minutes).map { minute -> HKSample in
            let at = start.addingTimeInterval(Double(minute) * 60)
            return HKQuantitySample(type: energy, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: 6 + 2.5 * min(1, Double(minute) / 12)), start: at, end: at.addingTimeInterval(60), device: watch, metadata: nil)
        }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: watch)
        try await builder.beginCollection(at: start)
        try await builder.addSamples(beats + burned)
        try await builder.endCollection(at: end)
        _ = try await builder.finishWorkout()
    }
}
