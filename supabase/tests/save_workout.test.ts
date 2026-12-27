import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { anon, gymId, makeMember, newAthlete, service, signIn } from "./helpers";

let gym: string;
let today: string;
let coach: SupabaseClient;
let coachId: string;
const athletes: string[] = [];
const programs: string[] = [];
const gyms: string[] = [];

beforeAll(async () => {
  gym = await gymId();
  today = (await service().rpc("gym_today", { p_gym: gym })).data;
  coach = await signIn("coach@furyco.test");
  coachId = (await coach.auth.getUser()).data.user!.id;
});
afterEach(async () => {
  for (const id of athletes.splice(0)) await service().auth.admin.deleteUser(id);
  for (const id of programs.splice(0)) await service().from("programs").delete().eq("id", id).throwOnError();
  for (const id of gyms.splice(0)) await service().from("gyms").delete().eq("id", id).throwOnError();
  await service().from("workouts").delete().like("title", "Atomic%").throwOnError();
});

const workout = (fields: Record<string, unknown> = {}) => ({ title: "Atomic", scheduled_date: today, status: "published", is_template: false, ...fields });
const block = (title: string, fields: Record<string, unknown> = {}) => ({ title, metrics: ["load", "reps"], ...fields });
const INVALID = block("No length", { timer_kind: "amrap" });

const save = (fields: Record<string, unknown>, items: unknown, extra: Record<string, unknown> = {}, client = coach) =>
  client.rpc("save_workout", { p_gym: gym, p_workout: workout(fields), p_items: items, ...extra });
async function saved(fields: Record<string, unknown>, items: unknown, extra: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await save(fields, items, extra);
  if (error) throw error;
  return data;
}
/** Everything a save could touch, exactly as stored. */
const snapshot = async (id: string) =>
  (await service().from("workouts").select("*, workout_items(*), program_workouts(*)").eq("id", id).order("position", { referencedTable: "workout_items" }).single().throwOnError()).data!;
const blocksOf = async (id: string) => (await snapshot(id)).workout_items as { id: string; title: string; position: number }[];

describe("saving a workout", () => {
  it("leaves the workout exactly as it was when one block is invalid", async () => {
    const id = await saved({}, [block("Squat"), block("Row"), block("Press")]);
    const [squat, row] = await blocksOf(id);
    const athlete = await newAthlete("atomic-invalid");
    athletes.push(athlete.id);
    await makeMember(athlete.id);
    await athlete.client.rpc("submit_workout_log", { p_workout: id, p_performed_on: today, p_entries: [{ workout_item_id: row.id, load: 60, load_unit: "kg", reps: 5 }] }).throwOnError();
    const entries = async () => (await service().from("workout_log_entries").select("*").eq("user_id", athlete.id).throwOnError()).data;
    const before = { workout: await snapshot(id), entries: await entries() };

    // Renames the workout, removes a logged block, reorders and edits the rest; only the last block is wrong.
    const { error } = await save({ id, title: "Atomic changed", status: "draft" }, [block("Press"), block("Squat edited", { id: squat.id }), INVALID]);
    expect(error?.code).toBe("23514");
    expect({ workout: await snapshot(id), entries: await entries() }).toEqual(before);

    // The same when the invalid block is one that already exists.
    expect((await save({ id, title: "Atomic changed" }, [{ ...INVALID, id: squat.id }])).error?.code).toBe("23514");
    expect({ workout: await snapshot(id), entries: await entries() }).toEqual(before);
  });

  it("adds nothing when a new workout has an invalid block", async () => {
    expect((await save({ title: "Atomic never" }, [block("Squat"), INVALID])).error?.code).toBe("23514");
    expect((await service().from("workouts").select("id").eq("title", "Atomic never")).data).toEqual([]);
  });

  it("undoes everything when the place in the program is refused", async () => {
    const id = await saved({ scheduled_date: null }, [block("Squat")]);
    const program = (await service().from("programs").select("id").limit(1).single()).data!.id;
    const before = await snapshot(id);
    expect((await save({ id, title: "Atomic changed", scheduled_date: null }, [], { p_program: program, p_week: 1, p_day: 8 })).error?.code).toBe("23514");
    expect(await snapshot(id)).toEqual(before);
  });

  it("keeps block ids and their logged results while blocks are edited, reordered, added and removed", async () => {
    const id = await saved({}, [block("Squat"), block("Row"), block("Press")]);
    const [squat, row, press] = await blocksOf(id);
    const athlete = await newAthlete("atomic-ids");
    athletes.push(athlete.id);
    await makeMember(athlete.id);
    await athlete.client.rpc("submit_workout_log", { p_workout: id, p_performed_on: today, p_entries: [squat, row].map((b) => ({ workout_item_id: b.id, load: 60, load_unit: "kg", reps: 5 })) }).throwOnError();

    expect(await saved({ id }, [block("Press", { id: press.id }), block("Plank"), block("Squat, paused", { id: squat.id, target_sets: 5 })])).toBe(id);
    const after = await blocksOf(id);
    expect(after.map((b) => [b.position, b.title])).toEqual([[1, "Press"], [2, "Plank"], [3, "Squat, paused"]]);
    expect(after[0].id).toBe(press.id);
    expect(after[2]).toMatchObject({ id: squat.id, target_sets: 5 });
    // The removed block's result stays in the athlete's history, no longer attached to a block.
    const { data: entries } = await athlete.client.from("workout_log_entries").select("workout_item_id").throwOnError();
    expect(entries!.map((e) => e.workout_item_id).sort()).toEqual([squat.id, null].sort());
  });

  it("refuses a block that is gone, belongs to another workout or is listed twice", async () => {
    const id = await saved({}, [block("Squat"), block("Row")]);
    const other = await saved({ title: "Atomic other" }, [block("Theirs")]);
    const [squat, row] = await blocksOf(id);
    const [theirs] = await blocksOf(other);
    const before = [await snapshot(id), await snapshot(other)];
    for (const items of [
      [block("Squat", { id: squat.id }), block("Gone", { id: crypto.randomUUID() })],
      [block("Stolen", { id: theirs.id })],
      [block("Once", { id: row.id }), block("Twice", { id: row.id })],
    ]) {
      expect((await save({ id }, items)).error?.message).toBe("workout_item_not_found");
    }
    expect([await snapshot(id), await snapshot(other)]).toEqual(before);
    expect((await save({ id: crypto.randomUUID() }, [])).error?.message).toBe("workout_not_found");
  });

  it("keeps the publish time of a live workout, and publishes a draft or scheduled one now", async () => {
    const past = "2026-01-02T03:04:05+00:00";
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const publishAt = async (id: string) => new Date((await snapshot(id)).publish_at).getTime();

    const live = await saved({ publish_at: past }, [block("Squat")]);
    await saved({ id: live }, [block("Squat")]);
    expect(await publishAt(live)).toBe(new Date(past).getTime());

    const scheduled = await saved({ publish_at: future }, [block("Squat")]);
    expect(await publishAt(scheduled)).toBe(new Date(future).getTime());
    await saved({ id: scheduled }, [block("Squat")]);
    expect(Math.abs((await publishAt(scheduled)) - Date.now())).toBeLessThan(60_000);

    const draft = await saved({ status: "draft" }, [block("Squat")]);
    expect((await snapshot(draft)).publish_at).toBeNull();
    await saved({ id: draft }, [block("Squat")]);
    expect(Math.abs((await publishAt(draft)) - Date.now())).toBeLessThan(60_000);
  });

  it("places a program workout, and leaves a template off the calendar", async () => {
    const program = (await service().from("programs").insert({ gym_id: gym, name: "Atomic program", slug: `atomic-${Date.now()}`, duration_weeks: 4 }).select("id").single().throwOnError()).data!.id;
    programs.push(program);
    const place = { p_program: program, p_week: 2, p_day: 3 };
    const id = await saved({ scheduled_date: null }, [block("Squat")], place);
    await saved({ id, scheduled_date: null }, [block("Squat")], place);
    expect((await snapshot(id)).program_workouts).toMatchObject([{ program_id: program, week: 2, day: 3 }]);

    const template = await snapshot(await saved({ scheduled_date: null, is_template: true, status: "draft" }, [block("Squat")]));
    expect(template).toMatchObject({ is_template: true, scheduled_date: null, status: "draft", program_workouts: [] });
  });

  it("records the staff member who made it, also after someone else changes it", async () => {
    const id = await saved({}, [block("Squat")]);
    expect((await snapshot(id)).created_by).toBe(coachId);
    const owner = await signIn("owner@furyco.test");
    expect((await save({ id, title: "Atomic by owner" }, [], {}, owner)).error).toBeNull();
    expect(await snapshot(id)).toMatchObject({ title: "Atomic by owner", created_by: coachId });
  });

  it("never shows a reader part of a save", async () => {
    const sets = [["A1", "A2", "A3"], ["B1", "B2", "B3"]];
    const id = await saved({}, sets[0].map((t) => block(t)));
    const alex = await signIn("alex@furyco.test");
    let saving = true;
    const seen = new Set<string>();
    const reader = (async () => {
      while (saving) {
        const { data } = await alex.from("workouts").select("workout_items(title)").eq("id", id).single().throwOnError();
        seen.add((data!.workout_items as { title: string }[]).map((i) => i.title).sort().join());
      }
    })();
    for (let round = 1; round <= 30; round++) await saved({ id }, sets[round % 2].map((t) => block(t)));
    saving = false;
    await reader;
    expect([...seen].filter((s) => !sets.some((titles) => titles.join() === s))).toEqual([]);
    // Both versions were read, so the reads did run between the saves.
    expect(seen.size).toBe(2);
  });
});

describe("who may save a workout", () => {
  it("refuses athletes and signed-out visitors", async () => {
    const id = await saved({}, [block("Squat")]);
    const before = await snapshot(id);
    const alex = await signIn("alex@furyco.test");
    expect((await save({}, [], {}, alex)).error?.message).toBe("forbidden");
    expect((await save({ id }, [], {}, alex)).error?.message).toBe("forbidden");
    expect((await save({ id }, [], {}, anon())).error?.code).toBe("42501");
    expect(await snapshot(id)).toEqual(before);
  });

  it("keeps staff of one gym out of another gym's workouts and programs", async () => {
    const slug = `atomic-${Date.now()}`;
    const other = (await service().from("gyms").insert({ name: "Atomic other gym", slug }).select("id").single().throwOnError()).data!.id;
    gyms.push(other);
    const theirs = (await service().from("workouts").insert({ gym_id: other, title: "Atomic theirs", scheduled_date: today }).select("id").single().throwOnError()).data!.id;
    const program = (await service().from("programs").insert({ gym_id: other, name: "Theirs", slug, duration_weeks: 4 }).select("id").single().throwOnError()).data!.id;
    programs.push(program);
    const before = await snapshot(theirs);
    expect((await save({ id: theirs }, [])).error?.message).toBe("workout_not_found");
    expect((await save({ id: theirs }, [], { p_gym: other })).error?.message).toBe("forbidden");
    expect((await save({ title: "Atomic sneaked in" }, [], { p_program: program, p_week: 1, p_day: 1 })).error?.code).toBe("42501");
    expect(await snapshot(theirs)).toEqual(before);
    expect((await service().from("workouts").select("id").eq("title", "Atomic sneaked in")).data).toEqual([]);
  });
});
