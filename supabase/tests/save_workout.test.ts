import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gymId, makeMember, newAthlete, service, signIn } from "./helpers";

let gym: string;
let today: string;
let coach: SupabaseClient;
let athlete: Awaited<ReturnType<typeof newAthlete>>;
const workouts: string[] = [];
const programs: string[] = [];

beforeAll(async () => {
  gym = await gymId();
  today = (await service().rpc("gym_today", { p_gym: gym })).data;
  coach = await signIn("coach@furyco.test");
  athlete = await newAthlete("save-workout");
  await makeMember(athlete.id);
});
afterAll(async () => {
  await service().auth.admin.deleteUser(athlete.id);
  await service().from("workouts").delete().in("id", workouts).throwOnError();
  await service().from("programs").delete().in("id", programs).throwOnError();
});

const details = (fields: Record<string, unknown> = {}) => ({
  title: "Save test", scheduled_date: today, status: "published", publish_at: "2026-01-01T00:00:00+00:00", is_template: false, ...fields,
});
type Block = Record<string, unknown>;
const save = (id: string | null, items: Block[], fields: Record<string, unknown> = {}, rest: Record<string, unknown> = {}, as = coach) =>
  as.rpc("save_workout", { p_gym: gym, p_id: id, p_workout: details(fields), p_items: items, ...rest });

async function create(items: Block[], fields = {}): Promise<string> {
  const { data, error } = await save(null, items, fields);
  expect(error).toBeNull();
  workouts.push(data);
  return data;
}
const stored = async (id: string) => ({
  workout: (await service().from("workouts").select("*").eq("id", id).single().throwOnError()).data!,
  items: (await service().from("workout_items").select("*").eq("workout_id", id).order("position").throwOnError()).data!,
});

const squat = { title: "Back Squat", metrics: ["load", "reps"], target_sets: 5, target_percent_low: 75, target_percent_high: 80 };
const row = { title: "Row", metrics: ["time"], timer_kind: "for_time", timer_seconds: 600 };

describe("saving a workout with its blocks", () => {
  it("creates both together, in order, and remembers who made it", async () => {
    const { workout, items } = await stored(await create([squat, row]));
    const { data: me } = await coach.auth.getUser();
    expect(workout).toMatchObject({ title: "Save test", status: "published", scheduled_date: today, created_by: me.user!.id, gym_id: gym });
    expect(items).toMatchObject([{ position: 1, ...squat }, { position: 2, ...row }]);
  });

  it("keeps block ids and athletes' results when blocks are moved, changed, added and removed", async () => {
    const id = await create([squat, row, { title: "Plank" }]);
    const [first, second, third] = (await stored(id)).items;
    const log = await athlete.client.rpc("submit_workout_log", { p_workout: id, p_performed_on: today, p_entries: [{ workout_item_id: second.id, set_index: 1, time_seconds: 450 }] });
    expect(log.error).toBeNull();

    expect((await save(id, [{ ...row, id: second.id, title: "Row 2k" }, { title: "Burpees" }, { ...squat, id: first.id }])).error).toBeNull();
    const { items } = await stored(id);
    expect(items.map((i) => [i.position, i.title])).toEqual([[1, "Row 2k"], [2, "Burpees"], [3, "Back Squat"]]);
    expect(items[0].id).toBe(second.id);
    expect(items[2].id).toBe(first.id);
    expect(items.some((i) => i.id === third.id)).toBe(false);
    const { data: entries } = await service().from("workout_log_entries").select("workout_item_id, time_seconds").eq("log_id", log.data.log_id);
    expect(entries).toEqual([{ workout_item_id: second.id, time_seconds: 450 }]);
    await service().from("workout_logs").delete().eq("id", log.data.log_id).throwOnError();
  });

  it("changes nothing when one block is refused", async () => {
    const id = await create([squat, row]);
    const before = await stored(id);
    // the last block is an AMRAP with no length, after a rename, a removed block and a new one
    const bad = await save(id, [{ ...squat, id: before.items[0].id, title: "Changed" }, { title: "New" }, { title: "Bad", timer_kind: "amrap" }], { title: "Renamed", status: "draft", publish_at: null });
    expect(bad.error?.code).toBe("23514");
    expect(await stored(id)).toEqual(before);
  });

  it("leaves nothing behind when a new workout is refused", async () => {
    const title = `Refused ${Date.now()}`;
    expect((await save(null, [squat, { title: "Bad", timer_kind: "amrap" }], { title })).error?.code).toBe("23514");
    expect((await save(null, [squat], { title }, { p_program: crypto.randomUUID(), p_week: 1, p_day: 1 })).error).not.toBeNull();
    expect((await service().from("workouts").select("id").eq("title", title)).data).toEqual([]);
  });

  it("refuses a block that was removed meanwhile or belongs to another workout", async () => {
    const id = await create([squat, row]);
    const other = await create([{ title: "Other" }]);
    const foreign = (await stored(other)).items[0];
    const before = await stored(id);
    for (const missing of [crypto.randomUUID(), foreign.id]) {
      expect((await save(id, [{ title: "Taken", id: missing }])).error?.message).toBe("workout_changed");
    }
    expect(await stored(id)).toEqual(before);
    expect((await stored(other)).items).toEqual([foreign]);
    expect((await save(crypto.randomUUID(), [squat])).error?.message).toBe("workout_not_found");
  });

  it("puts a program workout in its week and day", async () => {
    const { data: program } = await service().from("programs").insert({ gym_id: gym, name: "Save test", slug: `save-test-${Date.now()}`, duration_weeks: 4 }).select("id").single().throwOnError();
    programs.push(program!.id);
    const { data: id, error } = await save(null, [squat], { scheduled_date: null, status: "draft", publish_at: null }, { p_program: program!.id, p_week: 2, p_day: 3 });
    expect(error).toBeNull();
    workouts.push(id);
    expect((await service().from("program_workouts").select("week, day, workout_id").eq("program_id", program!.id)).data).toEqual([{ week: 2, day: 3, workout_id: id }]);
  });

  it("is for staff only", async () => {
    const id = await create([squat]);
    const before = await stored(id);
    expect((await save(null, [squat], {}, {}, athlete.client)).error?.code).toBe("42501");
    expect((await save(id, [], {}, {}, athlete.client)).error?.message).toBe("workout_not_found");
    expect(await stored(id)).toEqual(before);
  });
});
