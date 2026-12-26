export type LiftEntry = { exercise_id: string | null; load_kg: number | null; reps: number | null; performed_on: string; log_id: string; exercises: { name: string } | null };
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
export function sinceLast(entries: LiftEntry[], exerciseId: string, logId: string, performedOn: string, unit: string): number | null {
  const loads = entries.filter((e) => e.exercise_id === exerciseId && e.load_kg);
  const top = (of: LiftEntry[]) => Math.max(...of.map((e) => e.load_kg!));
  const now = loads.filter((e) => e.log_id === logId);
  const before = loads.filter((e) => e.log_id !== logId && e.performed_on < performedOn);
  if (!now.length || !before.length) return null;
  const lastDay = before.reduce((day, e) => (e.performed_on > day ? e.performed_on : day), "");
  return inUnit(top(now), unit) - inUnit(top(before.filter((e) => e.performed_on === lastDay)), unit);
}
