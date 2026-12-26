import { z } from "zod";

export const METRICS = ["load", "sets", "reps", "time", "distance", "pace", "splits", "rpe", "benchmark", "comments"] as const;
export type Metric = (typeof METRICS)[number];

export const METRIC_LABELS: Record<Metric, string> = {
  load: "Load", sets: "Sets", reps: "Reps", time: "Time", distance: "Distance", pace: "Pace",
  splits: "Splits", rpe: "RPE", benchmark: "Benchmark result", comments: "Comments",
};

export const TIMER_KINDS = ["amrap", "emom", "for_time", "intervals"] as const;
export type TimerKind = (typeof TIMER_KINDS)[number];
export const TIMER_LABELS: Record<TimerKind, string> = { amrap: "AMRAP", emom: "EMOM", for_time: "For Time", intervals: "Intervals" };

/** Which numbers each clock uses. The database refuses any others. */
export const TIMER_FIELDS: Record<TimerKind, { seconds: "required" | "optional"; rounds: boolean; rest: boolean }> = {
  amrap: { seconds: "required", rounds: false, rest: false },
  for_time: { seconds: "optional", rounds: false, rest: false },
  emom: { seconds: "required", rounds: true, rest: false },
  intervals: { seconds: "required", rounds: true, rest: true },
};

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const nullableText = z.preprocess(blank, z.string().trim().nullable().optional());
const whole = (label: string, min: number, max: number) =>
  z.number({ error: `${label} must be a number.` }).int(`${label} must be a whole number.`).min(min, `${label} must be at least ${min}.`).max(max, `${label} can be at most ${max}.`).nullable().optional();
const percent = z.number({ error: "Percentages must be numbers." }).min(1, "Percentages start at 1.").max(150, "Percentages can be at most 150.").nullable().optional();
const nullableUuid = z.preprocess(blank, z.string().uuid().nullable().optional());

export const workoutItemSchema = z.object({
  id: nullableUuid,
  section: nullableText,
  title: z.string().trim().min(1, "Every item needs a title."),
  exercise_id: nullableUuid,
  prescription: nullableText,
  scaling: nullableText,
  notes: nullableText,
  video_url: z.preprocess(blank, z.string().url("Video links must be full URLs.").nullable().optional()),
  metrics: z.array(z.enum(METRICS)).default([]),
  benchmark_name: nullableText,
  timer_kind: z.enum(TIMER_KINDS).nullable().optional(),
  timer_seconds: whole("Clock seconds", 5, 14_400),
  timer_rounds: whole("Rounds", 1, 100),
  timer_rest_seconds: whole("Rest between rounds", 0, 3_600),
  target_sets: whole("Target sets", 1, 50),
  target_reps: whole("Target reps", 1, 1_000),
  target_percent_low: percent,
  target_percent_high: percent,
  rest_seconds: whole("Rest between sets", 0, 3_600),
}).superRefine((item, ctx) => {
  const problem = (message: string) => ctx.addIssue({ code: "custom", message: `${item.title}: ${message}` });
  if (item.timer_kind) {
    const needs = TIMER_FIELDS[item.timer_kind];
    if (needs.seconds === "required" && item.timer_seconds == null) problem(`set how long the ${TIMER_LABELS[item.timer_kind]} clock runs.`);
    if (needs.rounds && item.timer_rounds == null) problem(`set how many rounds the ${TIMER_LABELS[item.timer_kind]} clock runs.`);
  }
  if (item.target_percent_low == null && item.target_percent_high != null) problem("fill in the lower percentage too.");
  if (item.target_percent_low != null && item.target_percent_high != null && item.target_percent_high < item.target_percent_low) problem("the second percentage must be the higher one.");
});

/** A benchmark needs something to measure as well. */
export const onlyBenchmark = (item: { metrics: Metric[] }) => item.metrics.length === 1 && item.metrics[0] === "benchmark";

export const workoutSchema = z.object({
  id: nullableUuid,
  title: z.string().trim().min(1, "Give the workout a title."),
  track_id: nullableUuid,
  scheduled_date: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  description: nullableText,
  coach_notes: nullableText,
  is_template: z.boolean().default(false),
  publish: z.enum(["draft", "now", "schedule"]),
  publish_date: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  publish_time: z.preprocess(blank, z.string().regex(/^\d{2}:\d{2}$/).nullable().optional()),
  program_id: nullableUuid,
  week: z.number().int().min(1).nullable().optional(),
  day: z.number().int().min(1).max(7).nullable().optional(),
  items: z.array(workoutItemSchema),
});

export type WorkoutInput = z.infer<typeof workoutSchema>;
export type WorkoutItemInput = z.infer<typeof workoutItemSchema>;

/** The clock and target columns to save: only the numbers the chosen clock uses, and a single percentage as a range of one. */
export function clockAndTargets(item: WorkoutItemInput) {
  const uses = item.timer_kind ? TIMER_FIELDS[item.timer_kind] : null;
  return {
    timer_kind: item.timer_kind ?? null,
    timer_seconds: uses ? (item.timer_seconds ?? null) : null,
    timer_rounds: uses?.rounds ? (item.timer_rounds ?? null) : null,
    timer_rest_seconds: uses?.rest ? (item.timer_rest_seconds ?? null) : null,
    target_sets: item.target_sets ?? null,
    target_reps: item.target_reps ?? null,
    target_percent_low: item.target_percent_low ?? null,
    target_percent_high: item.target_percent_high ?? item.target_percent_low ?? null,
    rest_seconds: item.rest_seconds ?? null,
  };
}

/** 90 → "1:30" */
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** "1:30" → 90, ":40" → 40. Null for anything else: a bare "40" could mean seconds or minutes, so it is refused. */
export function parseDuration(text: string): number | null {
  const match = /^(\d{0,3}):([0-5]\d)$/.exec(text.trim());
  return match ? Number(match[1] || 0) * 60 + Number(match[2]) : null;
}

/** What the app will do with a block, in a few words: "EMOM · 10 × 1:00", "5 × 5 · 75–80% · rest 2:00". */
export function describeClockAndTargets(item: WorkoutItemInput): string[] {
  const saved = clockAndTargets(item);
  const out: string[] = [];
  if (saved.timer_kind) {
    const length = saved.timer_seconds == null ? null : formatClock(saved.timer_seconds);
    const detail =
      saved.timer_kind === "for_time" ? (length ? `cap ${length}` : null)
      : saved.timer_rounds != null ? `${saved.timer_rounds} × ${length ?? "?"}${saved.timer_rest_seconds ? ` / ${formatClock(saved.timer_rest_seconds)} rest` : ""}`
      : length;
    out.push([TIMER_LABELS[saved.timer_kind], detail].filter(Boolean).join(" · "));
  }
  if (saved.target_sets || saved.target_reps) out.push(saved.target_sets && saved.target_reps ? `${saved.target_sets} × ${saved.target_reps}` : saved.target_sets ? `${saved.target_sets} sets` : `${saved.target_reps} reps`);
  if (saved.target_percent_low != null) out.push(saved.target_percent_high === saved.target_percent_low ? `${saved.target_percent_low}%` : `${saved.target_percent_low}–${saved.target_percent_high}%`);
  if (saved.rest_seconds) out.push(`rest ${formatClock(saved.rest_seconds)}`);
  return out;
}

/** Draft, Scheduled (published but not yet visible) or Live. */
export function publishState(workout: { status: string; publish_at: string | null }, now = new Date()): "draft" | "scheduled" | "live" {
  if (workout.status !== "published" || !workout.publish_at) return "draft";
  return new Date(workout.publish_at) <= now ? "live" : "scheduled";
}
