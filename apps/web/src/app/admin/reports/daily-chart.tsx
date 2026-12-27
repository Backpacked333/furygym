"use client";

import { useState, type PointerEvent } from "react";
import { cx } from "@/components/ui";
import { formatDate, money } from "@/lib/format";

export type Bucket = { from: string; to: string; cents: Record<string, number> };
type Stream = { key: string; label: string; color: string };

/** Round dollar steps, three to five of them, from zero. */
function scaleFor(high: number) {
  const base = 10 ** Math.floor(Math.log10(Math.max(high, 100)));
  const step = [0.25, 0.5, 1, 2, 2.5, 5].map((m) => m * base).find((s) => high / s <= 4) ?? base * 10;
  return Array.from({ length: Math.max(1, Math.ceil(high / step)) + 1 }, (_, i) => i * step);
}
const short = (cents: number) => (cents >= 100_000 ? `$${(cents / 100_000).toFixed(cents % 100_000 ? 1 : 0)}k` : `$${Math.round(cents / 100)}`);

/** Gross sales over the period, stacked by stream. Point at a column, or use the arrow keys, to read it. */
export function DailyChart({ buckets, streams, unit }: { buckets: Bucket[]; streams: Stream[]; unit: "day" | "week" | "month" }) {
  const [picked, setPicked] = useState<number | null>(null);
  const total = (b: Bucket) => streams.reduce((n, s) => n + (b.cents[s.key] ?? 0), 0);
  const scale = scaleFor(Math.max(...buckets.map(total)));
  const top = scale.at(-1)!;
  const focus = picked == null ? null : buckets[picked];
  const name = (b: Bucket) => (b.from === b.to ? formatDate(b.from, { weekday: "short", month: "short", day: "numeric" }) : `${formatDate(b.from, { month: "short", day: "numeric" })} – ${formatDate(b.to, { month: "short", day: "numeric" })}`);
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setPicked(Math.max(0, Math.min(buckets.length - 1, Math.floor(((event.clientX - box.left) / box.width) * buckets.length))));
  };
  const best = buckets.reduce((a, b) => (total(b) > total(a) ? b : a));
  return (
    <div data-testid="revenue-chart">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div aria-live="polite">
          <p className="text-[13px] text-muted">{focus ? name(focus) : `Gross sales by ${unit}`}</p>
          <p className="num mt-1 text-[36px] font-bold leading-none">{money(focus ? total(focus) : buckets.reduce((n, b) => n + total(b), 0))}</p>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
          {streams.map((s) => (
            <li key={s.key} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px]" style={{ background: s.color }} /><span className="text-muted">{s.label}</span><span className="num text-[15px] font-semibold">{money(focus ? (focus.cents[s.key] ?? 0) : buckets.reduce((n, b) => n + (b.cents[s.key] ?? 0), 0))}</span></li>
          ))}
        </ul>
      </div>
      <div className="flex gap-3">
        <div aria-hidden className="num relative h-52 w-9 shrink-0 text-right text-xs text-muted">
          {scale.map((v) => <span key={v} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(v / top) * 100}%` }}>{short(v)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="img"
            tabIndex={0}
            aria-label={`Gross sales by ${unit}. Highest: ${money(total(best))}, ${name(best)}. The table below has every figure.`}
            className="relative h-52 touch-pan-y rounded-sm"
            onPointerMove={follow}
            onPointerDown={follow}
            onPointerLeave={() => setPicked(null)}
            onBlur={() => setPicked(null)}
            onKeyDown={(event) => {
              const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!by) return;
              event.preventDefault();
              setPicked((p) => Math.max(0, Math.min(buckets.length - 1, p == null ? (by > 0 ? 0 : buckets.length - 1) : p + by)));
            }}
          >
            {scale.map((v) => <span key={v} className={cx("absolute inset-x-0 h-px", v ? "bg-line" : "bg-high")} style={{ bottom: `${(v / top) * 100}%` }} />)}
            <div className="absolute inset-0 flex items-end">
              {buckets.map((b, i) => {
                const parts = streams.filter((s) => b.cents[s.key]);
                return (
                  <div key={b.from} className={cx("flex h-full flex-1 items-end justify-center px-px transition-opacity", picked != null && picked !== i && "opacity-40")}>
                    <div className="flex w-full max-w-6 flex-col-reverse gap-0.5" style={{ height: `${(total(b) / top) * 100}%` }}>
                      {parts.map((s, at) => <span key={s.key} className={cx("min-h-0.5", at === parts.length - 1 && "rounded-t-[4px]")} style={{ background: s.color, flexGrow: b.cents[s.key], flexBasis: 0 }} />)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div aria-hidden className="mt-2 flex justify-between text-xs text-muted">
            <span>{formatDate(buckets[0].from, { month: "short", day: "numeric" })}</span>
            {buckets.length > 8 ? <span>{formatDate(buckets[Math.floor(buckets.length / 2)].from, { month: "short", day: "numeric" })}</span> : null}
            <span>{formatDate(buckets.at(-1)!.to, { month: "short", day: "numeric" })}</span>
          </div>
        </div>
      </div>
      <details className="mt-3 text-[13px] text-muted">
        <summary className="w-fit cursor-pointer">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead><tr className="border-b border-line"><th className="py-1.5 font-medium">Period</th>{streams.map((s) => <th key={s.key} className="py-1.5 text-right font-medium">{s.label}</th>)}<th className="py-1.5 text-right font-medium">Total</th></tr></thead>
            <tbody>{buckets.slice().reverse().filter((b) => total(b)).map((b) => <tr key={b.from}><td className="py-1">{name(b)}</td>{streams.map((s) => <td key={s.key} className="text-right">{money(b.cents[s.key] ?? 0)}</td>)}<td className="text-right text-ink">{money(total(b))}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
