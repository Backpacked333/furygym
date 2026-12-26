"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { Badge, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { onlyBenchmark, parseDuration, formatClock, workoutItemSchema, METRICS, METRIC_LABELS, TIMER_FIELDS, TIMER_KINDS, TIMER_LABELS, describeClockAndTargets, type Metric, type TimerKind, type WorkoutInput, type WorkoutItemInput } from "@/lib/workouts";
import type { ImportedWorkout } from "@/lib/ai/import";
import { saveWorkout } from "../../actions";
import { ImportPanel } from "./import-panel";

type Exercise = { id: string; name: string; category: string | null; default_metrics: Metric[]; video_url: string | null };
type Track = { id: string; name: string; kind: string };
type Item = WorkoutItemInput & { key: string };

let keySeed = 0;
const newKey = () => `item-${keySeed++}`;
const LETTER_COLORS = ["#ff4245", "#ff4245", "#ff9230", "#6d7cff", "#30d158", "#ffd600"];
const METRIC_HINTS: Partial<Record<Metric, string>> = { load: "per set", sets: "count", rpe: "1–10", splits: "per interval", benchmark: "tracked over time" };

/** What athletes record, as pills that switch on and off. */
function MetricPill({ metric, on, onChange }: { metric: Metric; on: boolean; onChange: () => void }) {
  const hint = METRIC_HINTS[metric];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={metric === "benchmark" ? "Feeds a benchmark" : METRIC_LABELS[metric]}
      onClick={onChange}
      className={cx("flex min-h-11 items-center gap-2 rounded-2xl px-3 py-1.5 text-left transition-colors", on ? "bg-accent/20 shadow-[inset_0_0_0_1px_var(--color-accent)]" : "bg-fill hover:bg-high", metric === "benchmark" && "col-span-2")}
    >
      <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-full", on ? "bg-accent-fill text-white" : "shadow-[inset_0_0_0_1.5px_var(--color-faint)]")}>{on ? <Icon name="check" size={13} /> : null}</span>
      <span className="min-w-0 text-sm font-semibold leading-tight">
        {metric === "benchmark" ? "Feeds a benchmark" : METRIC_LABELS[metric]}
        {hint ? <span className="block text-[11px] font-normal text-muted">{hint}</span> : null}
      </span>
    </button>
  );
}

// Tailwind's xl. Below it there is no room beside the blocks, so the logging panel moves into the open block.
const WIDE = "(min-width: 80rem)";
const watchWide = (changed: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useWide = () => useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches, () => true);

const TIMER_HINTS: Record<TimerKind, string> = {
  amrap: "Counts down. Athletes enter their reps when it ends.",
  emom: "A new round starts every interval.",
  for_time: "Counts up. The athlete’s finish time is logged when Time is one of the logging fields.",
  intervals: "Alternates work and rest.",
};

/** A small box for a number or a length of time. The browser refuses to save while what is typed cannot be read. */
function NumberBox({ label, value, onChange, duration, required, placeholder, suffix }: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  duration?: boolean;
  required?: boolean;
  placeholder?: string;
  suffix?: string;
}) {
  const [typed, setTyped] = useState(value == null ? "" : duration ? formatClock(value) : String(value));
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      <span className="flex items-center gap-1.5 rounded-2xl bg-raised px-3 focus-within:shadow-[0_0_0_2px_var(--color-accent)]">
        <input
          value={typed}
          inputMode={duration ? "text" : "decimal"}
          placeholder={placeholder}
          required={required}
          onChange={(e) => {
            const text = e.target.value;
            setTyped(text);
            const parsed = text.trim() === "" ? null : duration ? parseDuration(text) : Number(text);
            const bad = text.trim() !== "" && (parsed == null || !Number.isFinite(parsed));
            e.target.setCustomValidity(bad ? (duration ? "Enter minutes and seconds, like 1:30." : "Enter a number.") : "");
            if (!bad) onChange(parsed);
          }}
          className="w-full min-w-0 bg-transparent py-2 text-[15px] tabular-nums outline-none placeholder:text-faint"
        />
        {suffix ? <span className="text-sm text-muted">{suffix}</span> : null}
      </span>
    </label>
  );
}

/** What the app's live workout uses: the clock it runs, and the sets, weight and rest it suggests. */
function ClockAndTargets({ item, onChange }: { item: Item; onChange: (patch: Partial<Item>) => void }) {
  const kind = item.timer_kind ?? null;
  const fields = kind ? TIMER_FIELDS[kind] : null;
  const summary = describeClockAndTargets(item);
  return (
    <div data-testid="clock-and-targets">
      <p className="mb-3 text-[13px] text-muted">Optional. Runs the clock and suggests weights in the app’s live workout.</p>
      <div role="radiogroup" aria-label="Clock" className="flex flex-wrap gap-1.5">
        {([null, ...TIMER_KINDS] as const).map((k) => (
          <button
            key={k ?? "none"}
            type="button"
            role="radio"
            aria-checked={kind === k}
            // An EMOM is nearly always by the minute, so start there.
            onClick={() => {
              if (k !== kind) onChange({ timer_kind: k, timer_seconds: k === "emom" ? 60 : null, timer_rounds: null, timer_rest_seconds: null });
            }}
            className={cx("h-8 rounded-full px-3 text-xs font-semibold", kind === k ? "bg-accent-fill text-white" : "bg-fill text-white/85")}
          >
            {k ? TIMER_LABELS[k] : "No clock"}
          </button>
        ))}
      </div>
      {kind && fields ? (
        <>
          <p className="mt-2 text-xs text-muted">{TIMER_HINTS[kind]}</p>
          <div key={kind} className="mt-2 grid grid-cols-3 gap-2">
            <NumberBox
              label={kind === "for_time" ? "Time cap" : kind === "emom" ? "Every" : kind === "intervals" ? "Work" : "Length"}
              duration
              required={fields.seconds === "required"}
              value={item.timer_seconds}
              onChange={(v) => onChange({ timer_seconds: v })}
              placeholder={kind === "for_time" ? "No cap" : kind === "amrap" ? "12:00" : "0:40"}
            />
            {fields.rest ? <NumberBox label="Rest" duration value={item.timer_rest_seconds} onChange={(v) => onChange({ timer_rest_seconds: v })} placeholder="0:20" /> : null}
            {fields.rounds ? <NumberBox label="Rounds" required value={item.timer_rounds} onChange={(v) => onChange({ timer_rounds: v })} placeholder="10" /> : null}
          </div>
        </>
      ) : null}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <NumberBox label="Sets" value={item.target_sets} onChange={(v) => onChange({ target_sets: v })} placeholder="5" />
        <NumberBox label="Reps" value={item.target_reps} onChange={(v) => onChange({ target_reps: v })} placeholder="5" />
        <NumberBox label="Set rest" duration value={item.rest_seconds} onChange={(v) => onChange({ rest_seconds: v })} placeholder="2:00" />
        <NumberBox label="From % of max" value={item.target_percent_low} onChange={(v) => onChange({ target_percent_low: v })} placeholder="75" suffix="%" />
        <NumberBox label="To % (optional)" value={item.target_percent_high} onChange={(v) => onChange({ target_percent_high: v })} placeholder="80" suffix="%" />
      </div>
      {item.target_percent_low != null && !item.exercise_id ? <p className="mt-2 text-xs text-warn">Pick an exercise from the library so the app knows whose max to use.</p> : null}
      {summary.length ? <p className="mt-3 text-[13px] text-white/85">{summary.join(" · ")}</p> : null}
    </div>
  );
}

/** The workout builder: exercise library, lettered blocks, and the logging inspector for the selected block. */
export function WorkoutEditor({ initial, tracks, exercises, programLabel, defaultPublishTime, canImport }: {
  initial: WorkoutInput;
  tracks: Track[];
  exercises: Exercise[];
  programLabel: string | null;
  defaultPublishTime: string;
  /** AI is set up, so a workout can be imported from text or a photo. */
  canImport: boolean;
}) {
  const [workout, setWorkout] = useState(initial);
  const [items, setItems] = useState<Item[]>(() => initial.items.map((i) => ({ ...i, key: newKey() })));
  const [selectedKey, setSelectedKey] = useState<string | null>(() => null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const wide = useWide();
  // Imported blocks the coach has not edited yet. Saving leaves the page, which clears it.
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  // An import takes a while and the coach can keep typing, so it reads the workout as it is when it lands.
  const latest = useRef(workout);
  useEffect(() => {
    latest.current = workout;
  }, [workout]);

  const selected = items.find((i) => i.key === selectedKey) ?? items[0] ?? null;
  const selectedIndex = selected ? items.findIndex((i) => i.key === selected.key) : -1;

  const set = <K extends keyof WorkoutInput>(key: K, value: WorkoutInput[K]) => setWorkout((w) => ({ ...w, [key]: value }));
  const markChecked = (key: string) => setUnchecked((keys) => (keys.has(key) ? new Set([...keys].filter((k) => k !== key)) : keys));
  const setItem = (key: string, patch: Partial<Item>) => {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
    markChecked(key);
  };
  const block = (key: string) => document.querySelector<HTMLElement>(`[data-block="${key}"]`);
  /** Opens a block, which closes the one before it, and keeps the pressed heading where it was on screen. */
  const open = (key: string) => {
    const before = block(key)?.getBoundingClientRect().top;
    flushSync(() => setSelectedKey(key));
    const after = block(key)?.getBoundingClientRect().top;
    if (before != null && after != null) window.scrollBy(0, after - before);
  };
  /** The coach is happy with an imported block: on to the next one that still needs a look. */
  const approve = (key: string) => {
    const at = items.findIndex((i) => i.key === key);
    const next = [...items.slice(at + 1), ...items.slice(0, at)].find((i) => unchecked.has(i.key));
    flushSync(() => {
      markChecked(key);
      if (next) setSelectedKey(next.key);
    });
    const target = block(next?.key ?? key);
    target?.scrollIntoView({ block: "nearest" });
    target?.querySelector<HTMLElement>("[aria-expanded]")?.focus({ preventScroll: true });
  };
  /** Adds imported blocks after the coach's own. The title and overview are filled in only where empty; anything not used is returned as a note. */
  const addImported = (imported: ImportedWorkout): string[] => {
    const added = imported.items.map((item) => ({ ...item, key: newKey() }));
    setItems((list) => [...list, ...added]);
    setUnchecked((keys) => new Set([...keys, ...added.map((i) => i.key)]));
    // Opening a block closes the one before it, so leave a coach who is typing in one alone.
    if (!document.activeElement?.closest("[data-block], [data-inspector]")) setSelectedKey(added[0]?.key ?? null);
    const kept: string[] = [];
    for (const [field, label, text] of [["title", "title", imported.title], ["description", "overview", imported.overview]] as const) {
      const current = latest.current[field]?.trim();
      if (!text || current === text) continue;
      if (current) kept.push(`Your ${label} was kept. The imported one was “${text}”`);
      else set(field, text);
    }
    return kept;
  };
  const move = (index: number, by: number) =>
    setItems((list) => {
      const next = [...list];
      const target = index + by;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const addItem = (from?: Exercise) => {
    const key = newKey();
    const added: Item = { key, title: from?.name ?? "", exercise_id: from?.id ?? null, metrics: from?.default_metrics ?? [], video_url: from?.video_url ?? null, section: from?.category ?? items.at(-1)?.section ?? null };
    flushSync(() => {
      setItems((list) => [...list, added]);
      setSelectedKey(key);
    });
    block(key)?.scrollIntoView({ block: "nearest" });
  };
  const remove = (index: number) => {
    const { key } = items[index];
    if (selected?.key === key) setSelectedKey((items[index + 1] ?? items[index - 1])?.key ?? null);
    setItems((list) => list.filter((i) => i.key !== key));
  };
  const pickExercise = (item: Item, exerciseId: string) => {
    const exercise = exercises.find((e) => e.id === exerciseId);
    setItem(item.key, {
      exercise_id: exerciseId || null,
      // Fill in what the library knows, without overwriting anything the coach already typed.
      title: item.title || exercise?.name || "",
      metrics: item.metrics.length ? item.metrics : (exercise?.default_metrics ?? []),
      video_url: item.video_url || exercise?.video_url || null,
    });
  };
  const toggleMetric = (item: Item, metric: Metric) =>
    setItem(item.key, { metrics: item.metrics.includes(metric) ? item.metrics.filter((m) => m !== metric) : [...item.metrics, metric] });

  // "key" is only for React; it is not part of the saved workout.
  const payload = JSON.stringify({ ...workout, items: items.map((item) => ({ ...item, key: undefined })) });
  const isProgram = Boolean(workout.program_id);
  const categories = ["All", ...Array.from(new Set(exercises.map((e) => e.category).filter((c): c is string => Boolean(c))))];
  const library = exercises.filter((e) => (category === "All" || e.category === category) && e.name.toLowerCase().includes(search.trim().toLowerCase()));
  const loggingFields = items.reduce((n, i) => n + i.metrics.length, 0);
  const toCheck = items.filter((i) => unchecked.has(i.key)).length;
  const publishing = workout.is_template ? "Template" : { draft: "Draft", now: "Publishes now", schedule: "Scheduled" }[workout.publish];

  // Logging and clock for the open block: beside the blocks on a wide screen, inside the block otherwise.
  const inspector = (frame: string): ReactNode =>
    selected ? (
      <>
        <section data-inspector className={frame}>
          <h2 className="text-[17px] font-semibold">Logging{wide ? ` · Block ${String.fromCharCode(65 + selectedIndex)}` : ""}</h2>
          <p className="mb-3 text-[13px] text-muted">What athletes record for {selected.title || "this block"}.</p>
          <div className="grid grid-cols-2 gap-2">
            {[...METRICS.filter((m) => m !== "benchmark"), "benchmark" as const].map((metric) => (
              <MetricPill key={metric} metric={metric} on={selected.metrics.includes(metric)} onChange={() => toggleMetric(selected, metric)} />
            ))}
          </div>
          {selected.metrics.includes("benchmark") ? (
            <Field label="Benchmark name" hint="Results are tracked under this name every time it is programmed." className="mt-3">
              <Input value={selected.benchmark_name ?? ""} onChange={(e) => setItem(selected.key, { benchmark_name: e.target.value })} placeholder={selected.title || "2k Row"} />
            </Field>
          ) : null}
        </section>
        <section data-inspector className={frame}>
          <h2 className="mb-1 text-[17px] font-semibold">Clock and targets{wide ? ` · Block ${String.fromCharCode(65 + selectedIndex)}` : ""}</h2>
          <ClockAndTargets key={selected.key} item={selected} onChange={(patch) => setItem(selected.key, patch)} />
        </section>
      </>
    ) : null;

  return (
    <ActionForm
      action={saveWorkout}
      resetOnSuccess={false}
      // A closed block cannot show the browser's message, so open it first.
      onInvalidCapture={(e) => {
        const field = e.target as HTMLElement;
        const key = field.closest<HTMLElement>("[data-block]")?.dataset.block;
        if (key && field === e.currentTarget.querySelector("input:invalid, select:invalid, textarea:invalid")) flushSync(() => setSelectedKey(key));
      }}
      // A closed block's clock is not on the page, so the browser cannot check it. Open the block, then let the browser or the server say what is wrong.
      onSubmit={(e) => {
        const form = e.currentTarget;
        const bad = items.find((i) => !workoutItemSchema.safeParse(i).success || onlyBenchmark(i));
        if (!bad) return;
        flushSync(() => setSelectedKey(bad.key));
        if (form.reportValidity()) block(bad.key)?.scrollIntoView({ block: "nearest" });
        else e.preventDefault();
      }}
      footer={
        <div className="flex items-center gap-3 pl-3">
          <p className="min-w-0 flex-1 text-[13px] text-muted">
            <span className="font-semibold text-ink">{publishing}</span> · {items.length} {items.length === 1 ? "block" : "blocks"}<span className="hidden sm:inline"> · {loggingFields} logging {loggingFields === 1 ? "field" : "fields"}</span>
            {toCheck ? <span className="block font-semibold text-warn sm:ml-2 sm:inline">{toCheck} imported, still to check</span> : null}
          </p>
          <SubmitButton>Save workout</SubmitButton>
        </div>
      }
    >
      <input type="hidden" name="payload" value={payload} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[250px_minmax(0,1fr)_320px]">
        {/* Exercise library */}
        <aside className="order-2 rounded-[26px] bg-surface p-4 xl:sticky xl:top-6 xl:order-none xl:max-h-[calc(100vh-7.5rem)] xl:self-start xl:overflow-y-auto">
          {/* Folded away under the blocks on a small screen, so the workout comes first. */}
          <button type="button" aria-expanded={libraryOpen} onClick={() => setLibraryOpen(!libraryOpen)} className="flex w-full items-center justify-between px-1 text-left text-[17px] font-semibold xl:hidden">
            <span>Exercise library <span className="text-[13px] font-normal text-muted">{exercises.length} movements</span></span>
            <Icon name="chevronDown" size={18} className={cx("text-muted transition-transform", libraryOpen && "rotate-180")} />
          </button>
          <h2 className="hidden px-1 text-[17px] font-semibold xl:block">Exercise library</h2>
          <div className={cx("xl:block", !libraryOpen && "hidden")}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${exercises.length} movements…`} aria-label="Search exercises" className="mt-3 w-full rounded-2xl bg-raised px-4 py-2.5 text-[15px] outline-none placeholder:text-faint focus:shadow-[0_0_0_2px_var(--color-accent)]" />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} className={cx("h-7 rounded-full px-3 text-xs font-semibold", category === c ? "bg-white/20 text-white" : "bg-fill text-white/85")}>{c}</button>
            ))}
          </div>
          <ul className="mt-3 space-y-1">
            {library.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => addItem(e)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-fill-soft" title="Add as a block">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-raised text-white/80"><Icon name="plus" size={16} /></span>
                  <span className="min-w-0"><span className="block truncate text-[15px] font-semibold leading-tight">{e.name}</span><span className="text-xs text-muted">{e.category ?? "Movement"}{e.video_url ? " · video" : ""}</span></span>
                </button>
              </li>
            ))}
            {library.length === 0 ? <li className="px-2 py-3 text-sm text-muted">No movements match.</li> : null}
          </ul>
          </div>
        </aside>

        {/* Workout and blocks */}
        <div className="order-1 min-w-0 space-y-4 xl:order-none">
          <section className="rounded-[26px] bg-surface p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Title" className="md:col-span-2">
                <Input value={workout.title} onChange={(e) => set("title", e.target.value)} placeholder="Deadlift Complex" required />
              </Field>
              <Field label="Track">
                <Select value={workout.track_id ?? ""} onChange={(e) => set("track_id", e.target.value || null)}>
                  <option value="">No track</option>
                  {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
              {isProgram ? (
                <Field label="Placement"><Input value={programLabel ?? ""} disabled /></Field>
              ) : workout.is_template ? (
                <Field label="Placement"><Input value="Template — not on the calendar" disabled /></Field>
              ) : (
                <Field label="Date"><Input type="date" value={workout.scheduled_date ?? ""} onChange={(e) => set("scheduled_date", e.target.value)} required /></Field>
              )}
              <Field label="Overview" hint="Shown to athletes at the top of the workout.">
                <Textarea value={workout.description ?? ""} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <Field label="Coach notes" hint="Shown under the overview; optional on the gym display.">
                <Textarea value={workout.coach_notes ?? ""} onChange={(e) => set("coach_notes", e.target.value)} />
              </Field>
            </div>
          </section>

          {canImport ? <ImportPanel onImport={addImported} /> : null}

          {items.map((item, index) => {
            const isSelected = selected?.key === item.key;
            const color = LETTER_COLORS[index % LETTER_COLORS.length];
            return (
              <section
                key={item.key}
                data-testid="workout-item"
                data-block={item.key}
                className={cx("scroll-mb-28 scroll-mt-4 rounded-[26px] bg-surface p-4 [overflow-anchor:none] sm:p-5", isSelected && "shadow-[inset_0_0_0_1.5px_var(--color-accent)]")}
              >
                <div className="flex items-start gap-2">
                  <button type="button" aria-expanded={isSelected} onClick={() => open(item.key)} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl text-left">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold" style={{ color, background: `color-mix(in srgb, ${color} 20%, transparent)` }}>{String.fromCharCode(65 + index)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-semibold leading-tight">{item.title || "New block"}</span>
                      {!isSelected && item.prescription ? <span className="mt-0.5 line-clamp-2 text-[13px] text-muted">{item.prescription.split("\n").filter((line) => line.trim()).join(" · ")}</span> : null}
                      <span className="flex flex-wrap gap-1 pt-1.5">
                        {unchecked.has(item.key) ? <Badge tone="warn">Check this</Badge> : null}
                        {item.metrics.length ? item.metrics.map((m) => <Badge key={m}>{METRIC_LABELS[m]}</Badge>) : <span className="text-xs text-warn">No logging fields yet</span>}
                        {describeClockAndTargets(item).map((text) => <Badge key={text} tone="accent">{text}</Badge>)}
                      </span>
                    </span>
                  </button>
                  <span className="flex shrink-0">
                    <Button type="button" small variant="ghost" className="px-2" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</Button>
                    <Button type="button" small variant="ghost" className="px-2" onClick={() => move(index, 1)} disabled={index === items.length - 1} aria-label="Move down">↓</Button>
                  </span>
                </div>
                {isSelected && unchecked.has(item.key) ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-warn/10 py-2 pl-4 pr-2 text-[13px]">
                    <span>Compare this with the original.</span>
                    <Button type="button" small onClick={() => approve(item.key)}>Looks right</Button>
                  </div>
                ) : null}
                {/* Closed blocks keep their fields, so the browser can still refuse to save one with no title. */}
                <div hidden={!isSelected} className="mt-4">
                <div className="grid gap-3 md:grid-cols-6">
                  <Field label="Section" className="md:col-span-2">
                    <Input value={item.section ?? ""} onChange={(e) => setItem(item.key, { section: e.target.value })} placeholder="Strength" />
                  </Field>
                  <Field label="Exercise (library)" className="md:col-span-2">
                    <Select value={item.exercise_id ?? ""} onChange={(e) => pickExercise(item, e.target.value)}>
                      <option value="">Custom / none</option>
                      {exercises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Title" className="md:col-span-2">
                    <Input value={item.title} onChange={(e) => setItem(item.key, { title: e.target.value })} placeholder="Back Squat" required />
                  </Field>
                  <Field label="Prescription" className="md:col-span-3">
                    <Textarea value={item.prescription ?? ""} onChange={(e) => setItem(item.key, { prescription: e.target.value })} placeholder="5 x 5 @ 75-80%" />
                  </Field>
                  <Field label="Scaling" className="md:col-span-3">
                    <Textarea value={item.scaling ?? ""} onChange={(e) => setItem(item.key, { scaling: e.target.value })} placeholder="How to adjust for newer athletes" />
                  </Field>
                  <Field label="Movement notes" className="md:col-span-3">
                    <Input value={item.notes ?? ""} onChange={(e) => setItem(item.key, { notes: e.target.value })} />
                  </Field>
                  <Field label="Instruction video URL" className="md:col-span-3">
                    <Input type="url" value={item.video_url ?? ""} onChange={(e) => setItem(item.key, { video_url: e.target.value })} placeholder="https://youtu.be/…" />
                  </Field>
                </div>
                {isSelected && !wide ? inspector("mt-5 border-t border-line pt-5") : null}
                <div className="mt-4 flex justify-end"><Button type="button" small variant="danger" onClick={() => remove(index)}>Remove block</Button></div>
                </div>
              </section>
            );
          })}

          <button type="button" onClick={() => addItem()} className="flex h-12 w-full items-center justify-center gap-2 rounded-[26px] font-semibold text-accent shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-surface">
            <Icon name="plus" size={18} />Add block
          </button>
        </div>

        {/* Inspector: logging for the selected block, then publishing */}
        <aside className="order-3 space-y-4 xl:order-none">
          {!selected ? (
            <section className="hidden rounded-[26px] bg-surface p-5 xl:block">
              <h2 className="mb-1 text-[17px] font-semibold">Logging</h2>
              <p className="text-sm text-muted">Add a block, then choose what athletes record.</p>
            </section>
          ) : wide ? inspector("rounded-[26px] bg-surface p-5") : null}

          <section className="rounded-[26px] bg-surface p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Publishing</h2>
            {workout.is_template ? (
              <p className="text-sm text-muted">Templates are never shown to athletes. Use one to start a dated workout.</p>
            ) : (
              <div className="space-y-3 text-[15px]">
                <label className="flex items-start gap-2.5">
                  <input type="radio" name="publish" checked={workout.publish === "draft"} onChange={() => set("publish", "draft")} className="mt-1 accent-[var(--color-accent)]" />
                  <span><span className="font-semibold">Draft</span><span className="block text-[13px] text-muted">Only staff can see it.</span></span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input type="radio" name="publish" checked={workout.publish === "now"} onChange={() => set("publish", "now")} className="mt-1 accent-[var(--color-accent)]" />
                  <span><span className="font-semibold">Publish now</span><span className="block text-[13px] text-muted">Visible in the app{isProgram ? " to enrolled athletes as their calendar unlocks it" : " and on the gym display straight away"}.</span></span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input type="radio" name="publish" checked={workout.publish === "schedule"} onChange={() => { set("publish", "schedule"); if (!workout.publish_time) set("publish_time", defaultPublishTime); }} className="mt-1 accent-[var(--color-accent)]" />
                  <span><span className="font-semibold">Schedule</span><span className="block text-[13px] text-muted">Stays hidden until the time you choose (gym time).</span></span>
                </label>
                {workout.publish === "schedule" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Publish date"><Input type="date" value={workout.publish_date ?? ""} onChange={(e) => set("publish_date", e.target.value)} required /></Field>
                    <Field label="Publish time"><Input type="time" value={workout.publish_time ?? ""} onChange={(e) => set("publish_time", e.target.value)} required /></Field>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </aside>
      </div>
    </ActionForm>
  );
}
