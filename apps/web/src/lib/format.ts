export function money(cents: number | null | undefined, currency = "usd"): string {
  const value = (cents ?? 0) / 100;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(value);
}

/** "2026-11-10" for a moment in time, in the gym's timezone. */
export function dateInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayInZone(timeZone: string): string {
  return dateInZone(new Date(), timeZone);
}

/** Adds days to a calendar date string without going through local time. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = d.getUTCDay();
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant at which the wall clock in `timeZone` reads `date` `time` (e.g. "2026-11-10", "18:00"). */
export function zonedToUtc(date: string, time: string, timeZone: string, disambiguation: "compatible" | "reject" = "compatible"): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Choose a valid date and time.");
  }
  const [h, m] = time.split(":").map(Number);
  const [y, mo, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, m ?? 0);
  if (new Date(guess).toISOString().slice(0, 10) !== date) throw new Error("Choose a valid date and time.");
  if (disambiguation === "reject") {
    const offsets = new Set([-36, 0, 36].map((hours) => zoneOffsetMs(new Date(guess + hours * 3_600_000), timeZone)));
    const candidates = [...offsets].map((offset) => guess - offset)
      .filter((candidate) => candidate + zoneOffsetMs(new Date(candidate), timeZone) === guess);
    if (candidates.length === 0) throw new Error("That local time does not exist because the clocks change. Choose another time.");
    if (candidates.length > 1) throw new Error("That local time occurs twice because the clocks change. Choose an unambiguous time.");
    return new Date(candidates[0]);
  }
  // Two passes settle on the right offset either side of a daylight-saving change.
  let result = guess - zoneOffsetMs(new Date(guess), timeZone);
  result = guess - zoneOffsetMs(new Date(result), timeZone);
  return new Date(result);
}

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined, timeZone: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(new Date(iso));
}

/** "HH:MM" wall-clock time in the gym's timezone, for <input type="time">. */
export function timeInputValue(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

export function titleCase(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type LogEntry = { load: number | null; load_unit: string; reps: number | null; sets: number | null; time_seconds: number | null; distance_m: number | null; rpe: number | null; pace_seconds?: number | null; pace_unit?: string | null; splits?: unknown };

const clock = (time: number) => {
  const seconds = Math.round(time);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** One logged set or result in a line: "225 lb · 5 reps · RPE 8". */
export function describeEntry(e: LogEntry): string {
  const parts: string[] = [];
  if (e.load != null) parts.push(`${e.load} ${e.load_unit}`);
  if (e.sets != null) parts.push(`${e.sets} sets`);
  if (e.reps != null) parts.push(`${e.reps} reps`);
  if (e.time_seconds != null) parts.push(clock(e.time_seconds));
  if (e.distance_m != null) parts.push(`${e.distance_m} m`);
  if (e.pace_seconds != null) parts.push(`${clock(e.pace_seconds)}${e.pace_unit ? ` / ${e.pace_unit}` : ""}`);
  const splits = Array.isArray(e.splits) ? e.splits.filter((s): s is number => typeof s === "number") : [];
  if (splits.length) parts.push(`splits ${splits.map(clock).join(", ")}`);
  if (e.rpe != null) parts.push(`RPE ${e.rpe}`);
  return parts.join(" · ");
}

type InBlock = { set_index: number; workout_item_id: string | null; workout_items: { title: string; position: number } | null };

/** Results block by block, as the workout has them. Sets are numbered from one in each block. Removed blocks come last. */
export const inBlockOrder = <T extends InBlock>(entries: T[]): T[] =>
  entries.slice().sort((a, b) => (a.workout_items?.position ?? Infinity) === (b.workout_items?.position ?? Infinity) ? a.set_index - b.set_index : (a.workout_items?.position ?? Infinity) - (b.workout_items?.position ?? Infinity));

/** A session's results by block, with sets that were the same counted instead of repeated. Two blocks can share a title. */
export function groupEntries<T extends LogEntry & InBlock & { is_pr: boolean }>(entries: T[]) {
  const groups: { id: string; title: string; lines: { text: string; sets: number; pr: boolean }[] }[] = [];
  for (const entry of inBlockOrder(entries)) {
    const id = entry.workout_item_id ?? "";
    let group = groups.find((g) => g.id === id);
    if (!group) groups.push((group = { id, title: entry.workout_items?.title ?? "", lines: [] }));
    const text = describeEntry(entry);
    const last = group.lines.at(-1);
    // An entry that already says how many sets it covers is not one set.
    if (last?.text === text && entry.sets == null) {
      last.sets += 1;
      last.pr ||= entry.is_pr;
    } else group.lines.push({ text, sets: 1, pr: entry.is_pr });
  }
  return groups;
}
