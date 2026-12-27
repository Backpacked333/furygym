"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fail, text, type ActionState } from "@/lib/action";
import { requireStaff } from "@/lib/auth";
import { STARTER_EXERCISES } from "@/lib/starter-exercises";
import { zonedToUtc } from "@/lib/format";
import { clockAndTargets, onlyBenchmark, workoutSchema } from "@/lib/workouts";

export async function saveWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();

  let raw: unknown;
  try {
    raw = JSON.parse(text(form, "payload"));
  } catch {
    return fail("The form could not be read. Reload and try again.");
  }
  const parsed = workoutSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form and try again.");
  const input = parsed.data;

  for (const item of input.items) {
    if (onlyBenchmark(item)) {
      return fail(`"${item.title}" is a benchmark: also pick what is measured (time, reps or load).`);
    }
  }

  let existing: { status: string; publish_at: string | null } | null = null;
  if (input.id) {
    const { data } = await supabase.from("workouts").select("status, publish_at").eq("id", input.id).single();
    existing = data;
  }

  let status: "draft" | "published" = "draft";
  let publishAt: string | null = null;
  if (input.publish === "now") {
    status = "published";
    // Re-saving a workout that is already live keeps its original publish time.
    const alreadyLive = existing?.status === "published" && existing.publish_at && new Date(existing.publish_at) <= new Date();
    publishAt = alreadyLive ? existing!.publish_at : new Date().toISOString();
  } else if (input.publish === "schedule") {
    if (!input.publish_date || !input.publish_time) return fail("Choose the date and time to publish.");
    status = "published";
    try {
      publishAt = zonedToUtc(input.publish_date, input.publish_time, gym.timezone, "reject").toISOString();
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Choose a valid date and time.");
    }
  }
  if (input.is_template && status === "published") return fail("Templates stay as drafts. Create a workout from the template to publish it.");
  if (status === "published" && input.items.length === 0) return fail("Add at least one block before publishing. Save it as a draft until then.");

  const scheduledDate = input.program_id || input.is_template ? null : (input.scheduled_date ?? null);
  if (!scheduledDate && !input.program_id && !input.is_template) return fail("Choose the date this workout is for.");

  // One call, so athletes never see a workout with only some of its blocks.
  const { error } = await supabase.rpc("save_workout", {
    p_gym: gym.id,
    p_id: input.id ?? undefined,
    p_workout: {
      title: input.title,
      track_id: input.track_id ?? null,
      scheduled_date: scheduledDate,
      description: input.description ?? null,
      coach_notes: input.coach_notes ?? null,
      is_template: input.is_template,
      status,
      publish_at: publishAt,
    },
    p_items: input.items.map((item) => ({
      id: item.id ?? null,
      section: item.section ?? null,
      title: item.title,
      exercise_id: item.exercise_id ?? null,
      prescription: item.prescription ?? null,
      scaling: item.scaling ?? null,
      notes: item.notes ?? null,
      video_url: item.video_url ?? null,
      metrics: item.metrics,
      benchmark_name: item.metrics.includes("benchmark") ? (item.benchmark_name ?? item.title) : null,
      ...clockAndTargets(item),
    })),
    p_program: input.program_id ?? undefined,
    p_week: input.week ?? undefined,
    p_day: input.day ?? undefined,
  });
  if (error) return fail(error);

  revalidatePath("/admin/programming");
  if (input.program_id) redirect(`/admin/programs/${input.program_id}`);
  if (input.is_template) redirect("/admin/programming");
  redirect(`/admin/programming?week=${scheduledDate}`);
}

export async function deleteWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireStaff();
  const id = text(form, "id");
  const { count } = await supabase.from("workout_logs").select("id", { count: "exact", head: true }).eq("workout_id", id);
  if (count) return fail(`${count} athlete log${count === 1 ? "" : "s"} are attached to this workout. Unpublish it instead of deleting.`);
  const { error } = await supabase.from("workouts").delete().eq("id", id);
  if (error) return fail(error);
  revalidatePath("/admin/programming");
  redirect(text(form, "back") || "/admin/programming");
}

export async function saveExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const id = text(form, "id");
  const row = {
    gym_id: gym.id,
    name: text(form, "name"),
    category: text(form, "category") || null,
    cues: text(form, "cues") || null,
    video_url: text(form, "video_url") || null,
    default_metrics: form.getAll("default_metrics").map(String) as never,
    archived: form.get("archived") === "on",
  };
  if (!row.name) return fail("Give the exercise a name.");
  const { error } = id ? await supabase.from("exercises").update(row).eq("id", id) : await supabase.from("exercises").insert(row);
  if (error) return fail(error.code === "23505" ? "An exercise with that name already exists." : error);
  revalidatePath("/admin/exercises");
  return { ok: id ? "Saved." : `Added ${row.name}.` };
}

/** Adds the starter movements the gym does not already have. Existing exercises are left as they are. */
export async function addStarterExercises(): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const { data: existing, error: readError } = await supabase.from("exercises").select("name");
  if (readError) return fail(readError);
  const have = new Set((existing ?? []).map((e) => e.name.trim().toLowerCase()));
  const rows = STARTER_EXERCISES.filter((e) => !have.has(e.name.toLowerCase())).map((e) => ({ ...e, gym_id: gym.id }));
  if (!rows.length) return { ok: "The starter movements are already in your library." };
  const { error } = await supabase.from("exercises").insert(rows);
  if (error) return fail(error);
  revalidatePath("/admin/exercises");
  revalidatePath("/admin");
  return { ok: `Added ${rows.length} movements. Edit or archive any that do not fit.` };
}
