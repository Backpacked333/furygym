import Foundation

/// A percentage prescription turned into a weight for one athlete.
public struct LoadTarget: Equatable, Sendable {
    /// In the athlete's unit, rounded to weights that can be loaded.
    public let low: Double
    public let high: Double
    public let unit: LoadUnit
    /// The estimated one-rep max it was worked out from.
    public let maxKg: Double

    /// Lifts older than this are only used when there is nothing newer.
    public static let recentDays = 180

    /// Nil when the block has no percentage, or the athlete has never logged the lift.
    public init?(item: WorkoutItem, samples: [LiftSample], unit: LoadUnit, today: DayDate) {
        guard let exerciseId = item.exerciseId, let lowPercent = item.targetPercentLow,
              let maxKg = LoadTarget.estimatedMaxKg(exerciseId: exerciseId, samples: samples, today: today)
        else { return nil }
        let highPercent = max(item.targetPercentHigh ?? lowPercent, lowPercent)
        low = LoadTarget.loadable(unit.fromKilograms(maxKg * lowPercent / 100), unit: unit)
        high = LoadTarget.loadable(unit.fromKilograms(maxKg * highPercent / 100), unit: unit)
        self.unit = unit
        self.maxKg = maxKg
    }

    /// Best estimated max from the last `recentDays`, or from all time if there is nothing that recent.
    public static func estimatedMaxKg(exerciseId: UUID, samples: [LiftSample], today: DayDate) -> Double? {
        let mine = samples.filter { $0.exerciseId == exerciseId && $0.loadKg > 0 }
        let cutoff = today.adding(days: -recentDays)
        let recent = mine.filter { $0.performedOn >= cutoff }
        return (recent.isEmpty ? mine : recent).map { TrainingMath.estimatedOneRepMax(load: $0.loadKg, reps: $0.reps) }.max()
    }

    /// The smallest usual jump on a bar: 5 lb or 2.5 kg.
    public static func loadable(_ load: Double, unit: LoadUnit) -> Double {
        let step = unit == .kg ? 2.5 : 5
        return (load / step).rounded() * step
    }

    /// "225 lb" or "225–240 lb"
    public var label: String {
        low == high ? Format.load(low, unit: unit.rawValue) : "\(Format.number(low))–\(Format.load(high, unit: unit.rawValue))"
    }
}

/// Which plates go on each side of a bar.
public struct PlateLoad: Equatable, Sendable {
    public let bar: Double
    /// Heaviest first.
    public let perSide: [Double]
    /// Weight that cannot be made with standard plates.
    public let short: Double

    public static func bar(for unit: LoadUnit) -> Double { unit == .kg ? 20 : 45 }

    /// Nil when the load is lighter than the bar.
    public init?(load: Double, unit: LoadUnit) {
        let bar = PlateLoad.bar(for: unit)
        guard load.isFinite, load >= bar, load <= 2000 else { return nil }
        let plates: [Double] = unit == .kg ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5]
        var left = (load - bar) / 2
        var perSide: [Double] = []
        for plate in plates {
            while left + 0.0001 >= plate {
                perSide.append(plate)
                left -= plate
            }
        }
        self.bar = bar
        self.perSide = perSide
        short = (left * 2 * 100).rounded() / 100
    }

    /// "45 + 25 + 2.5", or "2 × 45 + 10" when a plate repeats.
    public var label: String {
        var groups: [(plate: Double, count: Int)] = []
        for plate in perSide {
            if groups.last?.plate == plate { groups[groups.count - 1].count += 1 } else { groups.append((plate, 1)) }
        }
        return groups.map { $0.count > 1 ? "\($0.count) × \(Format.number($0.plate))" : Format.number($0.plate) }.joined(separator: " + ")
    }
}
