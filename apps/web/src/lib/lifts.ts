export type LiftEntry = { exercise_id: string | null; load_kg: number | null; reps: number | null; performed_on: string; log_id: string; workout_logs: { created_at: string }; exercises: { name: string } | null };
export type LiftDay = { date: string; max: number };
export type Lift = { id: string; name: string; days: LiftDay[] };

const LB = 0.45359237;
/** To the nearest half, as the app shows loads. */
export const inUnit = (kg: number, unit: string) => Math.round((unit === "kg" ? kg : kg / LB) * 2) / 2;

/** Epley, as the app works it out (TrainingMath): a single is its own max, and reps count up to 20. */
export const estimatedMax = (load: number, reps: number | null) => (!reps || reps <= 1 ? load : load * (1 + Math.min(reps, 20) / 30));

/** Each lift's best estimated one-rep max per day, oldest day first; the lift trained on most days comes first. */
export function liftTrends(entries: LiftEntry[], unit: string): Lift[] {
  const lifts = new Map<string, { name: string; days: Map<string, number> }>();
  for (const e of entries) {
    if (!e.exercise_id || !e.load_kg) continue;
    const lift = lifts.get(e.exercise_id) ?? { name: e.exercises?.name ?? "Lift", days: new Map<string, number>() };
    lift.days.set(e.performed_on, Math.max(lift.days.get(e.performed_on) ?? 0, estimatedMax(e.load_kg, e.reps)));
    lifts.set(e.exercise_id, lift);
  }
  return [...lifts].map(([id, { name, days }]) => ({ id, name, days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, kg]) => ({ date, max: inUnit(kg, unit) })) }))
    .sort((a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name));
}

/** Change in the heaviest load of a lift since the last session that had it. Null when there is nothing to compare. */
export function sinceLast(entries: LiftEntry[], exerciseId: string, logId: string, unit: string): number | null {
  const loads = entries.filter((e) => e.exercise_id === exerciseId && e.load_kg);
  const top = (id: string) => Math.max(...loads.filter((e) => e.log_id === id).map((e) => e.load_kg!));
  // Two sessions can share a day; the one logged first came first.
  const when = (e: LiftEntry) => `${e.performed_on} ${e.workout_logs.created_at}`;
  const now = loads.find((e) => e.log_id === logId);
  if (!now) return null;
  const last = loads.filter((e) => e.log_id !== logId && when(e) < when(now)).sort((a, b) => when(b).localeCompare(when(a)))[0];
  return last ? inUnit(top(logId), unit) - inUnit(top(last.log_id), unit) : null;
}
