import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gymId, makeMember, newAthlete, service } from "./helpers";

let gym: string;
let today: string;
let workoutId: string;
let itemId: string;
const athletes: string[] = [];

beforeAll(async () => {
  const db = service();
  gym = await gymId();
  today = (await db.rpc("gym_today", { p_gym: gym })).data;
  const row = await db.from("workouts").insert({ gym_id: gym, title: "Live test", status: "published", publish_at: new Date().toISOString(), scheduled_date: today }).select().single().throwOnError();
  workoutId = row.data!.id;
  const item = await db.from("workout_items").insert({ workout_id: workoutId, title: "Press", metrics: ["load", "reps"] }).select().single().throwOnError();
  itemId = item.data!.id;
});
afterAll(async () => {
  for (const id of athletes) await service().auth.admin.deleteUser(id);
  await service().from("workouts").delete().eq("id", workoutId).throwOnError();
});

const block = (fields: Record<string, unknown>) =>
  service().from("workout_items").insert({ workout_id: workoutId, title: "Block", metrics: [], ...fields }).select("id").single();

describe("clocks and targets on a block", () => {
  it.each([
    ["a plain block", {}],
    ["an AMRAP", { timer_kind: "amrap", timer_seconds: 720 }],
    ["For Time with a cap", { timer_kind: "for_time", timer_seconds: 1200 }],
    ["For Time without a cap", { timer_kind: "for_time" }],
    ["an EMOM", { timer_kind: "emom", timer_seconds: 60, timer_rounds: 10 }],
    ["intervals with rest", { timer_kind: "intervals", timer_seconds: 40, timer_rest_seconds: 20, timer_rounds: 8 }],
    ["intervals without rest", { timer_kind: "intervals", timer_seconds: 40, timer_rounds: 8 }],
    ["a percentage range", { target_sets: 5, target_reps: 5, target_percent_low: 75, target_percent_high: 80, rest_seconds: 120 }],
  ])("accepts %s", async (_, fields) => {
    expect((await block(fields)).error).toBeNull();
  });

  it.each([
    ["an unknown clock", { timer_kind: "tabata", timer_seconds: 20 }],
    ["an AMRAP with no length", { timer_kind: "amrap" }],
    ["an EMOM with no rounds", { timer_kind: "emom", timer_seconds: 60 }],
    ["intervals with no work time", { timer_kind: "intervals", timer_rounds: 8 }],
    ["rounds on an AMRAP", { timer_kind: "amrap", timer_seconds: 600, timer_rounds: 3 }],
    ["clock times with no clock", { timer_seconds: 600 }],
    ["half a percentage range", { target_percent_low: 75 }],
    ["a backwards percentage range", { target_percent_low: 80, target_percent_high: 75 }],
    ["zero sets", { target_sets: 0 }],
  ])("rejects %s", async (_, fields) => {
    expect((await block(fields)).error?.code).toBe("23514");
  });
});

describe("Rx or Scaled, and session length", () => {
  it("is saved, replaced by an edit, and optional for older versions of the app", async () => {
    const athlete = await newAthlete("live-tier");
    athletes.push(athlete.id);
    await makeMember(athlete.id);
    const args = { p_workout: workoutId, p_performed_on: today, p_entries: [{ workout_item_id: itemId, load: 100, reps: 5 }] };
    const log = async () => (await athlete.client.from("workout_logs").select("id, tier, duration_seconds").eq("workout_id", workoutId).throwOnError()).data;

    const first = await athlete.client.rpc("submit_workout_log", args);
    expect(first.error).toBeNull();
    expect(await log()).toEqual([{ id: first.data.log_id, tier: null, duration_seconds: null }]);

    const second = await athlete.client.rpc("submit_workout_log", { ...args, p_tier: "scaled", p_duration_seconds: 2710 });
    expect(second.error).toBeNull();
    expect(await log()).toEqual([{ id: first.data.log_id, tier: "scaled", duration_seconds: 2710 }]);

    expect((await athlete.client.rpc("submit_workout_log", { ...args, p_tier: "elite" })).error?.code).toBe("23514");
    expect(await log()).toEqual([{ id: first.data.log_id, tier: "scaled", duration_seconds: 2710 }]);
  });
});
