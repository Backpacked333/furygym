import { describe, expect, it } from "vitest";
import { liftTrends, sinceLast, type LiftEntry } from "@/lib/lifts";

const set = (performed_on: string, load_kg: number, reps: number | null, log_id = performed_on, exercise_id = "squat"): LiftEntry => ({ performed_on, load_kg, reps, log_id, exercise_id, exercises: { name: exercise_id } });

describe("liftTrends", () => {
  it("keeps the best estimate of each day, oldest first, in the asked unit", () => {
    const [squat] = liftTrends([set("2026-03-08", 100, 3), set("2026-03-01", 100, 1), set("2026-03-08", 90, 10)], "kg");
    expect(squat.days).toEqual([{ date: "2026-03-01", max: 100 }, { date: "2026-03-08", max: 120 }]);
    expect(liftTrends([set("2026-03-01", 102.06, 1)], "lb")[0].days[0].max).toBe(225);
  });
  it("puts the lift trained most often first", () => {
    expect(liftTrends([set("2026-03-01", 50, 5, "a", "press"), set("2026-03-01", 100, 5), set("2026-03-02", 100, 5)], "kg").map((l) => l.id)).toEqual(["squat", "press"]);
  });
});

describe("sinceLast", () => {
  const entries = [set("2026-03-01", 100, 5), set("2026-03-08", 95, 5), set("2026-03-15", 97.5, 5), set("2026-03-15", 90, 5)];
  it("compares top sets with the session before, not the best ever", () => {
    expect(sinceLast(entries, "squat", "2026-03-15", "2026-03-15", "kg")).toBe(2.5);
    expect(sinceLast(entries, "squat", "2026-03-08", "2026-03-08", "kg")).toBe(-5);
  });
  it("says nothing about a first session", () => {
    expect(sinceLast(entries, "squat", "2026-03-01", "2026-03-01", "kg")).toBeNull();
  });
});
