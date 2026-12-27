import Foundation

/// The stock photograph that suits a workout, program, movement or video.
/// The same words pick the same picture on the website: apps/web/src/lib/photos.ts.
public enum StockPhoto: String, CaseIterable, Sendable {
    case squat, barbell, row, ruck, gear, pullup, conditioning, merch, recovery, welcome

    private static let words: [(StockPhoto, String)] = [
        (.gear, #"\b(gear|pack|packing|kit)\b"#),
        (.ruck, #"\b(ruck|rucking|march|selection|carry|sandbag)\b"#),
        (.row, #"\b(row|rower|rowing|2k|500 ?m|engine|bike|ski|run|running|intervals?|aerobic)\b"#),
        (.pullup, #"\b(pull-?ups?|chin-?ups?|muscle-?ups?|toes-to-bar|gymnastics|dips?|rope climb|handstand)\b"#),
        (.conditioning, #"\b(kettlebells?|amrap|emom|wods?|metcon|conditioning|burpees?|swings?|for time)\b"#),
        (.barbell, #"\b(deadlifts?|cleans?|snatch(es)?|jerk|weightlifting|barbell|hinge)\b"#),
        (.squat, #"\b(squats?|strength|press|bench|lunges?|heavy)\b"#),
    ]

    /// Looks through the texts in order, so a title counts before its track.
    public static func matching(_ texts: String?...) -> StockPhoto {
        for text in texts {
            guard let text = text?.lowercased() else { continue }
            if let found = words.first(where: { text.range(of: $0.1, options: .regularExpression) != nil }) { return found.0 }
        }
        return .squat
    }
}
