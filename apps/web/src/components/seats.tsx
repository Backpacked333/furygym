import { cx } from "@/components/ui";

const PEGS = 24;

/**
 * A class at a glance: one peg per place. Green is here, chalk is booked, hollow is open.
 * Past two dozen places the pegs would be slivers, so a large class is drawn as one split bar.
 */
export function Seats({ capacity, booked, here = 0, height = 14, className }: { capacity: number; booked: number; here?: number; height?: number; className?: string }) {
  const places = Math.max(capacity, booked);
  const label = `${booked} of ${capacity} places booked${here ? `, ${here} checked in` : ""}`;
  if (places > PEGS) {
    return (
      <span role="img" aria-label={label} className={cx("flex w-full gap-0.5 overflow-hidden rounded-[3px]", className)} style={{ height }}>
        {here ? <span className="bg-good" style={{ width: `${(here / places) * 100}%` }} /> : null}
        {booked > here ? <span className="bg-ink/60" style={{ width: `${((booked - here) / places) * 100}%` }} /> : null}
        <span className="flex-1 bg-fill" />
      </span>
    );
  }
  return (
    <span role="img" aria-label={label} className={cx("flex w-full", height > 20 ? "gap-1" : "gap-[3px]", className)} style={{ height }}>
      {Array.from({ length: places }, (_, i) => (
        <span
          key={i}
          style={{ "--i": i } as React.CSSProperties}
          className={cx("seat min-w-0 flex-1 origin-bottom", height > 20 ? "rounded-[4px]" : "rounded-[2px]", i < here ? "bg-good" : i < booked ? "bg-ink/60" : "bg-fill shadow-[inset_0_0_0_1px_var(--color-line)]")}
        />
      ))}
    </span>
  );
}

/** Seats with the count beside them, for a row in a list. */
export function SeatRow({ capacity, booked, here = 0, waiting = 0 }: { capacity: number; booked: number; here?: number; waiting?: number }) {
  const full = booked >= capacity;
  return (
    <span className="flex items-center gap-3">
      <span className="w-24 shrink-0 sm:w-28"><Seats capacity={capacity} booked={booked} here={here} height={12} /></span>
      <span className={cx("num w-11 text-[15px] font-semibold", full ? "text-warn" : "text-ink")}>{booked}/{capacity}</span>
      {waiting ? <span className="num text-[13px] font-semibold text-warn">+{waiting} waiting</span> : null}
    </span>
  );
}
