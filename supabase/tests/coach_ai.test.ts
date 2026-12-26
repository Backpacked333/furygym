import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { gymId, newAthlete, service, signIn } from "./helpers";

let gym: string;
let coach: SupabaseClient;
let owner: SupabaseClient;
let athlete: Awaited<ReturnType<typeof newAthlete>>;

const settings = (row: Record<string, unknown>) => service().from("gyms").update(row).eq("id", gym).throwOnError();
const clear = () => service().from("ai_usage").delete().eq("gym_id", gym).throwOnError();
const claim = (client: SupabaseClient, kind = "import") => client.rpc("claim_ai_request", { p_gym: gym, p_kind: kind });

beforeAll(async () => {
  gym = await gymId();
  coach = await signIn("coach@furyco.test");
  owner = await signIn("owner@furyco.test");
  athlete = await newAthlete("ai");
});
beforeEach(clear);
afterAll(async () => {
  await clear();
  await settings({ ai_replies: false, ai_daily_limit: 50 });
  await service().auth.admin.deleteUser(athlete.id);
});

describe("AI requests", () => {
  it("start with replies off and 50 requests a day", async () => {
    const { data } = await service().from("gyms").select("ai_replies, ai_daily_limit").eq("id", gym).single().throwOnError();
    expect(data).toEqual({ ai_replies: false, ai_daily_limit: 50 });
  });

  it("are refused to athletes, who also cannot see the count", async () => {
    await claim(coach).throwOnError();
    expect((await claim(athlete.client)).error?.message).toBe("forbidden");
    expect((await athlete.client.from("ai_usage").select("id")).data).toEqual([]);
    expect((await athlete.client.rpc("ai_requests_today", { p_gym: gym })).data).toBe(0);
    expect((await coach.rpc("ai_requests_today", { p_gym: gym })).data).toBe(1);
  });

  it("refuse replies until the gym turns them on", async () => {
    expect((await claim(coach, "reply")).error?.message).toBe("ai_replies_off");
    expect((await claim(coach, "import")).error).toBeNull();
    await settings({ ai_replies: true });
    expect((await claim(coach, "reply")).error).toBeNull();
    await settings({ ai_replies: false });
  });

  it("stop at the daily limit even when they arrive together", async () => {
    await settings({ ai_daily_limit: 5 });
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => claim(i % 2 ? coach : owner)));
    expect(results.filter((r) => !r.error)).toHaveLength(5);
    expect(new Set(results.flatMap((r) => (r.error ? [r.error.message] : [])))).toEqual(new Set(["ai_limit_reached"]));
    await settings({ ai_daily_limit: 50 });
  });

  it("count only today, on the gym's clock", async () => {
    await settings({ ai_daily_limit: 1 });
    await service().from("ai_usage").insert({ gym_id: gym, kind: "import", created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).throwOnError();
    expect((await claim(coach)).error).toBeNull();
    expect((await claim(coach)).error?.message).toBe("ai_limit_reached");
    await settings({ ai_daily_limit: 50 });
  });

  it("record their tokens once, and only for the person who asked", async () => {
    const { data: id } = await claim(coach).throwOnError();
    const tokens = async () => (await service().from("ai_usage").select("input_tokens, output_tokens").eq("id", id).single().throwOnError()).data;
    await owner.rpc("record_ai_tokens", { p_id: id, p_input: 1, p_output: 1 }).throwOnError();
    expect(await tokens()).toEqual({ input_tokens: null, output_tokens: null });
    await coach.rpc("record_ai_tokens", { p_id: id, p_input: 900, p_output: 300 }).throwOnError();
    await coach.rpc("record_ai_tokens", { p_id: id, p_input: 0, p_output: 0 }).throwOnError();
    expect(await tokens()).toEqual({ input_tokens: 900, output_tokens: 300 });
  });

  it("cannot be erased, or written directly, by staff", async () => {
    await claim(coach).throwOnError();
    expect((await owner.from("ai_usage").delete().eq("gym_id", gym)).error).not.toBeNull();
    expect((await owner.from("ai_usage").insert({ gym_id: gym, kind: "import" })).error).not.toBeNull();
    expect((await owner.rpc("ai_requests_today", { p_gym: gym })).data).toBe(1);
  });

  it("let admins, not coaches, change the reply switch", async () => {
    await coach.from("gyms").update({ ai_replies: true }).eq("id", gym);
    const read = async () => (await service().from("gyms").select("ai_replies").eq("id", gym).single().throwOnError()).data!.ai_replies;
    expect(await read()).toBe(false);
    await owner.from("gyms").update({ ai_replies: true }).eq("id", gym).throwOnError();
    expect(await read()).toBe(true);
    await settings({ ai_replies: false });
  });
});

describe("lift records as they stood on a day", () => {
  it("ignore what came later, keep light lifts beside many heavy ones, and stay private", async () => {
    const db = service();
    const made = await db.from("exercises").insert(["Heavy", "Light"].map((name) => ({ gym_id: gym, name: `${name} ${athlete.id}` }))).select("id, name").throwOnError();
    const id = (name: string) => made.data!.find((e) => e.name.startsWith(name))!.id as string;
    const workout = (await db.from("workouts").insert({ gym_id: gym, title: "Records" }).select("id").single().throwOnError()).data!;
    const log = (await db.from("workout_logs").insert({ gym_id: gym, user_id: athlete.id, workout_id: workout.id, performed_on: "2026-01-05" }).select("id").single().throwOnError()).data!;
    const lift = (exercise: string, performed_on: string, reps: number, load: number, over = {}) => ({ log_id: log.id, user_id: athlete.id, exercise_id: id(exercise), performed_on, reps, load, benchmark_name: null as string | null, ...over });
    await db.from("workout_log_entries").insert([
      lift("Heavy", "2026-01-05", 5, 225), lift("Heavy", "2026-01-09", 5, 235), lift("Heavy", "2026-01-05", 5, 999, { benchmark_name: "Test" }),
      lift("Light", "2026-01-02", 10, 20), lift("Light", "2026-01-05", 10, 20),
      // More rows than the API returns at once, all heavier than the light lift.
      ...Array.from({ length: 1100 }, () => lift("Heavy", "2026-01-04", 5, 200)),
    ]).throwOnError();
    const records = async (client: SupabaseClient) => (await client.rpc("lift_records_on", { p_user: athlete.id, p_exercises: [id("Heavy"), id("Light")], p_on: "2026-01-05" }).order("load").throwOnError()).data;
    try {
      expect(await records(coach)).toEqual([
        expect.objectContaining({ exercise_name: `Light ${athlete.id}`, reps: 10, load: 20, performed_on: "2026-01-02" }),
        expect.objectContaining({ exercise_name: `Heavy ${athlete.id}`, reps: 5, load: 225, performed_on: "2026-01-05" }),
      ]);
      expect(await records(await signIn("sam@furyco.test"))).toEqual([]);
    } finally {
      await db.from("workouts").delete().eq("id", workout.id);
      await db.from("exercises").delete().in("id", [id("Heavy"), id("Light")]);
    }
  });
});
