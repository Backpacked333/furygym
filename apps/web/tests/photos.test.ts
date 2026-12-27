import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { photoFor } from "@/lib/photos";

describe("photoFor", () => {
  // The same table is checked in HyroxCore's StockPhotoTests, so the app and the site agree.
  it.each([
    ["Squat Day", "Strength", "squat"],
    ["Noon Engine", "Engine", "row"],
    ["8-Minute AMRAP", "Strength", "conditioning"],
    ["Pull-up", "Gymnastics", "pullup"],
    ["Selection Prep — 6 Week", null, "ruck"],
    ["Barbell Base — 4 Week", "Strength", "barbell"],
    ["Ruck gear breakdown", null, "gear"],
    ["Open Gym", "Engine", "row"],
    ["Tomorrow", null, "squat"],
  ])("%s on %s is %s", (title, track, photo) => {
    expect(photoFor(title, track)).toBe(photo);
    expect(existsSync(`public/photos/${photo}.jpg`)).toBe(true);
  });
});
