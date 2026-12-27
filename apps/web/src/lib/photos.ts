/**
 * The stock photograph that suits a workout, program, movement or video.
 * The same words pick the same picture in the app: apps/ios/Packages/HyroxCore/Sources/HyroxCore/StockPhoto.swift.
 */
export type Photo = "squat" | "barbell" | "row" | "ruck" | "gear" | "pullup" | "conditioning" | "merch" | "recovery" | "welcome";

const WORDS: [Photo, RegExp][] = [
  ["gear", /\b(gear|pack|packing|kit)\b/],
  ["ruck", /\b(ruck|rucking|march|selection|carry|sandbag)\b/],
  ["row", /\b(row|rower|rowing|2k|500 ?m|engine|bike|ski|run|running|intervals?|aerobic)\b/],
  ["pullup", /\b(pull-?ups?|chin-?ups?|muscle-?ups?|toes-to-bar|gymnastics|dips?|rope climb|handstand)\b/],
  ["conditioning", /\b(kettlebells?|amrap|emom|wods?|metcon|conditioning|burpees?|swings?|for time)\b/],
  ["barbell", /\b(deadlifts?|cleans?|snatch(es)?|jerk|weightlifting|barbell|hinge)\b/],
  ["squat", /\b(squats?|strength|press|bench|lunges?|heavy)\b/],
];

/** Looks through the texts in order, so a title counts before its track. */
export function photoFor(...texts: (string | null | undefined)[]): Photo {
  for (const text of texts) {
    const found = WORDS.find(([, words]) => words.test((text ?? "").toLowerCase()));
    if (found) return found[0];
  }
  return "squat";
}
