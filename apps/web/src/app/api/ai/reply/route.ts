import { NextResponse } from "next/server";
import { z } from "zod";
import { REPLY_SYSTEM, bestLifts, replyContent, replyFormat } from "@/lib/ai/reply";
import { countedAsk, refuse, staffForAi } from "@/lib/ai/request";

export const maxDuration = 180;

const ENTRY = "exercise_id, set_index, load, load_unit, reps, sets, time_seconds, distance_m, pace_seconds, pace_unit, splits, rpe, comments, is_pr, workout_items(title)" as const;

const inOrder = <T extends { set_index: number; workout_items: { title: string } | null }>(entries: T[]) =>
  entries.slice().sort((a, b) => a.set_index - b.set_index).map((e) => ({ ...e, title: e.workout_items?.title ?? null }));

// Drafts a coach's reply to one logged session. It is returned to the page, never sent to the athlete.
export async function POST(request: Request) {
  const viewer = await staffForAi();
  if (viewer instanceof NextResponse) return viewer;
  const { supabase, gym } = viewer;
  const body = z.object({ log_id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return refuse("That request could not be read. Reload the page and try again.", 400);

  const { data: log, error } = await supabase
    .from("workout_logs")
    .select(`id, user_id, performed_on, notes, rpe, tier, duration_seconds, profiles(full_name, email, phone), workouts(title, workout_items(position, title, prescription, scaling)), workout_log_entries(${ENTRY})`)
    .eq("id", body.data.log_id)
    .eq("gym_id", gym.id)
    .maybeSingle();
  // Without the profile there would be no name to take out of the athlete's notes, so do not go on.
  if (error || !log?.profiles) return refuse("That session could not be loaded. Reload the page and try again.", 404);

  const lifts = [...new Set(log.workout_log_entries.flatMap((e) => (e.exercise_id ? [e.exercise_id] : [])))];
  // The personal_records view only knows today's best, which may have come after this session.
  const [before, heaviest] = lifts.length
    ? await Promise.all([
        supabase.from("workout_log_entries").select("log_id").eq("user_id", log.user_id).in("exercise_id", lifts).lt("performed_on", log.performed_on).order("performed_on", { ascending: false }).limit(200),
        supabase.from("workout_log_entries").select("exercise_id, reps, load, load_unit, load_kg, performed_on, exercises(name)").eq("user_id", log.user_id).in("exercise_id", lifts).is("benchmark_name", null).gt("load_kg", 0).lte("performed_on", log.performed_on).order("load_kg", { ascending: false }).order("performed_on").limit(1000),
      ])
    : [{ data: [] }, { data: [] }];
  const earlierIds = [...new Set((before.data ?? []).map((e) => e.log_id))].slice(0, 3);
  const { data: earlier } = earlierIds.length
    ? await supabase.from("workout_logs").select(`performed_on, rpe, tier, duration_seconds, workouts(title), workout_log_entries(${ENTRY})`).in("id", earlierIds).order("performed_on", { ascending: false })
    : { data: [] };

  const answer = await countedAsk(viewer, "reply", {
    system: REPLY_SYSTEM,
    format: replyFormat,
    maxTokens: 8_000,
    content: replyContent({
      person: log.profiles,
      log: { ...log, workout: log.workouts?.title ?? null, entries: inOrder(log.workout_log_entries) },
      prescribed: (log.workouts?.workout_items ?? []).slice().sort((a, b) => a.position - b.position),
      // Only the same lifts, and none of the athlete's older notes.
      earlier: (earlier ?? []).map((e) => ({
        ...e,
        workout: e.workouts?.title ?? null,
        notes: null,
        entries: inOrder(e.workout_log_entries.filter((x) => x.exercise_id && lifts.includes(x.exercise_id))).map((x) => ({ ...x, comments: null })),
      })),
      records: bestLifts(heaviest.data ?? []).map((r) => ({ ...r, exercise_name: r.exercises?.name ?? null })),
    }),
  }, request.signal);
  if (answer instanceof NextResponse) return answer;
  const reply = answer.data.reply.trim();
  return reply ? NextResponse.json({ reply }) : refuse("The AI’s answer could not be used. Try again, or write it yourself.", 502);
}
