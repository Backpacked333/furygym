"use client";

import { useState, type PointerEvent } from "react";
import { cx } from "@/components/ui";
import { formatDate } from "@/lib/format";
import type { Lift } from "@/lib/lifts";

const RANGES = [["3M", 91], ["6M", 182], ["1Y", 365]] as const;
const W = 480, H = 190, LEFT = 40, RIGHT = 12, TOP = 14, BOTTOM = 24;
const at = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Round numbers around the values, three to five of them. */
function ticks(low: number, high: number) {
  const step = [5, 10, 20, 25, 50, 100, 200].find((s) => Math.ceil(high / s) - Math.floor(low / s) <= 4) ?? 500;
  const from = Math.floor(low / step), to = Math.max(Math.ceil(high / step), from + 1);
  return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

/** Estimated one-rep max over time, one lift at a time. */
export function LiftChart({ lifts, unit, today }: { lifts: Lift[]; unit: string; today: string }) {
  const [id, setId] = useState(lifts[0].id);
  const [days, setDays] = useState<number>(182);
  const [picked, setPicked] = useState<number | null>(null);
  const lift = lifts.find((l) => l.id === id) ?? lifts[0];
  const shown = lift.days.filter((d) => at(d.date) > at(today) - days);
  const scale = shown.length ? ticks(Math.min(...shown.map((d) => d.max)), Math.max(...shown.map((d) => d.max))) : [];
  const [first, last] = [at(shown[0]?.date ?? today), at(shown.at(-1)?.date ?? today)];
  const points = shown.map((d) => ({
    ...d,
    x: last === first ? (LEFT + W - RIGHT) / 2 : LEFT + ((at(d.date) - first) / (last - first)) * (W - LEFT - RIGHT),
    y: H - BOTTOM - ((d.max - scale[0]) / (scale.at(-1)! - scale[0])) * (H - TOP - BOTTOM),
  }));
  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const focus = points[picked ?? points.length - 1] ?? points.at(-1);
  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W;
    setPicked(points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0));
  };
  const short = (date: string) => formatDate(date, { month: "short", day: "numeric" });

  return (
    <section className="rounded-card bg-surface p-5" data-testid="lift-chart">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-1.5 text-[17px] font-semibold ">
          {lifts.length > 1 ? (
            <select aria-label="Lift" value={lift.id} onChange={(e) => { setId(e.target.value); setPicked(null); }} className="-ml-1 max-w-48 cursor-pointer truncate rounded-lg bg-transparent px-1 py-0.5 hover:bg-fill">
              {lifts.map((l) => <option key={l.id} value={l.id} className="bg-surface">{l.name}</option>)}
            </select>
          ) : lift.name}
          <span className="whitespace-nowrap">· est. 1RM</span>
        </h2>
        <div role="group" aria-label="Period" className="inline-flex h-9 rounded-control bg-fill p-[3px]">
          {RANGES.map(([label, length]) => (
            <button key={label} type="button" aria-pressed={days === length} onClick={() => { setDays(length); setPicked(null); }} className={cx("rounded-[8px] px-3 text-[13px] font-semibold transition-colors", days === length ? "bg-ink text-bg" : "text-muted hover:text-ink")}>{label}</button>
          ))}
        </div>
      </div>
      {focus ? (
        <>
          <p className="text-[13px] text-muted"><span className="num mr-1 text-[36px] font-bold leading-none text-ink">{focus.max} {unit}</span> · {formatDate(focus.date, { month: "short", day: "numeric", year: "numeric" })}</p>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full touch-pan-y" role="img" aria-label={`${lift.name}, estimated one-rep max: ${points[0].max} ${unit} on ${short(points[0].date)}, ${points.at(-1)!.max} ${unit} on ${short(points.at(-1)!.date)}`} onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setPicked(null)}>
            {scale.map((value) => {
              const y = H - BOTTOM - ((value - scale[0]) / (scale.at(-1)! - scale[0])) * (H - TOP - BOTTOM);
              return (
                <g key={value}>
                  <line x1={LEFT} x2={W - RIGHT} y1={y} y2={y} stroke="var(--color-line)" strokeWidth={0.75} />
                  <text x={LEFT - 8} y={y + 4} textAnchor="end" fontSize={11} fill="var(--color-muted)" className="tabular-nums">{value}</text>
                </g>
              );
            })}
            {points.length > 1 ? <polygon points={`${points[0].x},${H - BOTTOM} ${line} ${points.at(-1)!.x},${H - BOTTOM}`} fill="var(--color-accent)" opacity={0.14} /> : null}
            {picked != null ? <line x1={focus.x} x2={focus.x} y1={TOP} y2={H - BOTTOM} stroke="rgba(255,255,255,0.35)" /> : null}
            <polyline points={line} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.length <= 16 ? points.map((p) => <circle key={p.date} cx={p.x} cy={p.y} r={2.75} fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth={1.75} />) : null}
            <circle cx={focus.x} cy={focus.y} r={4.5} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
            <text x={points.length > 1 ? LEFT : focus.x} y={H - 6} textAnchor={points.length > 1 ? "start" : "middle"} fontSize={11} fill="var(--color-muted)">{short(points[0].date)}</text>
            {points.length > 1 ? <text x={W - RIGHT} y={H - 6} textAnchor="end" fontSize={11} fill="var(--color-muted)">{short(points.at(-1)!.date)}</text> : null}
          </svg>
          <details className="mt-1 text-[13px] text-muted">
            <summary className="cursor-pointer">Show as a table</summary>
            <table className="mt-2 w-full tabular-nums">
              <thead className="sr-only"><tr><th>Date</th><th>Estimated 1RM</th></tr></thead>
              <tbody>{points.slice().reverse().map((p) => <tr key={p.date}><td className="py-0.5">{short(p.date)}</td><td className="text-right text-ink">{p.max} {unit}</td></tr>)}</tbody>
            </table>
          </details>
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted">Not logged in this period.</p>
      )}
    </section>
  );
}
