import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "@/components/icons";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** The red rounded-square "F" app mark. */
export function AppMark({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="brand inline-flex shrink-0 items-center justify-center text-white"
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.25), fontSize: Math.round(size * 0.72), lineHeight: 1,
        background: "var(--color-accent-fill)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)",
      }}
    >
      F
    </span>
  );
}

/** "FURY CO. ATHLETICS" wordmark. */
export function Wordmark({ size = 16 }: { size?: number }) {
  return (
    <span className="inline-flex items-baseline" style={{ gap: Math.round(size * 0.35) }}>
      <span className="brand text-white" style={{ fontSize: Math.round(size * 1.25), lineHeight: 1 }}>Fury&nbsp;Co.</span>
      <span className="font-bold uppercase text-accent" style={{ fontSize: Math.round(size * 0.5), lineHeight: 1, letterSpacing: `${(size * 0.12).toFixed(1)}px` }}>Athletics</span>
    </span>
  );
}

export function PageHeader({ title, eyebrow, description, actions }: { title: string; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1.5 text-[13px] text-muted">{eyebrow}</p> : null}
        <h1 className="display text-balance text-[34px] uppercase md:text-[40px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-end gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("plane rounded-card p-5", className)}>
      {title || actions ? (
        <div className="mb-4 flex min-h-7 flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold tracking-[-0.2px]">{title}</h2>
          {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-[filter,background-color,transform] duration-150 active:scale-[0.97] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap";
const buttonVariants = {
  primary: "btn-filled text-white hover:brightness-115",
  secondary: "bg-fill text-white hover:bg-high",
  ghost: "text-muted hover:bg-fill hover:text-ink",
  danger: "bg-fill text-accent hover:bg-high",
  tinted: "bg-accent/15 text-accent-hi hover:bg-accent/25",
};
export type ButtonVariant = keyof typeof buttonVariants;

export function buttonClass(variant: ButtonVariant = "secondary", small = false): string {
  return cx(buttonBase, buttonVariants[variant], small ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[15px]");
}

export function Button({ variant = "secondary", small, className, ...props }: ComponentProps<"button"> & { variant?: ButtonVariant; small?: boolean }) {
  return <button className={cx(buttonClass(variant, small), className)} {...props} />;
}

export function LinkButton({ variant = "secondary", small, className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant; small?: boolean }) {
  return <Link className={cx(buttonClass(variant, small), className)} {...props} />;
}

export const inputClass =
  "w-full rounded-field bg-raised px-3.5 py-2.5 text-[15px] text-ink placeholder:text-faint shadow-[inset_0_0_0_1px_var(--color-line)] outline-none ring-0 transition-shadow focus:shadow-[inset_0_0_0_1px_var(--color-accent),0_0_0_3px_color-mix(in_srgb,var(--color-accent)_28%,transparent)]";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(inputClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cx(inputClass, "min-h-20", className)} {...props} />;
}

/** A named on/off switch for a form. The hint describes it without becoming part of its name. */
export function Toggle({ name, label, hint, on, id = `toggle-${name}` }: { name: string; label: string; hint?: ReactNode; on?: boolean; id?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-[15px]">{label}</label>
        {hint ? <div id={`${id}-hint`} className="mt-0.5 text-[13px] text-muted">{hint}</div> : null}
      </div>
      <span className="relative h-[31px] w-[51px] shrink-0">
        <input id={id} type="checkbox" name={name} defaultChecked={on} aria-describedby={hint ? `${id}-hint` : undefined} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
        <span aria-hidden className="absolute inset-0 rounded-full bg-fill transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-[27px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-accent-fill peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent" />
      </span>
    </div>
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cx(inputClass, className)} {...props} />;
}

const tones = {
  neutral: "bg-fill text-muted",
  good: "bg-good/[0.18] text-good",
  warn: "bg-warn/[0.18] text-warn",
  bad: "bg-bad/[0.18] text-bad",
  accent: "bg-accent/[0.18] text-accent",
  gold: "bg-gold/[0.18] text-gold",
  indigo: "bg-indigo/[0.18] text-indigo",
};
export type Tone = keyof typeof tones;

/** A small pill label: status, track or count. */
export function Badge({ tone = "neutral", dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx("inline-flex h-6 w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold", tones[tone])}>
      {dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** A track pill in the track's own colour. */
export function TrackChip({ name, color }: { name?: string | null; color?: string | null }) {
  const c = color ?? "#8e8e93";
  return (
    <span className="inline-flex h-6 w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold" style={{ color: c, background: `color-mix(in srgb, ${c} 18%, transparent)` }}>
      <span className="size-1.5 rounded-full" style={{ background: c }} />
      {name ?? "No track"}
    </span>
  );
}

/** Key figures side by side on one plane, so they read as one line and not as separate boxes. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("plane grid overflow-hidden rounded-card *:shadow-[0_0_0_0.5px_var(--color-line)]", className)}>{children}</div>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "accent" | "good" | "warn" }) {
  return (
    <div className="@container min-w-0 p-5">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cx("figure mt-1.5 text-[clamp(26px,19cqi,38px)] leading-none", tone === "accent" && "text-accent", tone === "good" && "text-good", tone === "warn" && "text-warn")}>{value}</div>
      {hint ? <div className="mt-2 text-[13px] text-muted">{hint}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-field bg-fill-soft px-4 py-7 text-center text-sm text-muted">{children}</p>;
}

/** `secondary` lists the columns, by index, that a phone leaves out; give their cells `max-md:hidden` too. */
export function Table({ head, children, secondary = [], className }: { head: ReactNode[]; children: ReactNode; secondary?: number[]; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={cx("w-full text-left text-[15px]", className)}>
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            {head.map((h, i) => (
              <th key={i} className={cx("px-1 pb-2.5 font-medium first:pl-0 last:pr-0", secondary.includes(i) && "max-md:hidden")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td className={cx("px-1 py-3 align-middle first:pl-0 last:pr-0", className)} {...props} />;
}

export function TrackDot({ color }: { color?: string | null }) {
  return <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: color ?? "#8e8e93" }} />;
}

/** The coloured bar at the left edge of a class or workout row. */
export function TrackBar({ color, className }: { color?: string | null; className?: string }) {
  return <span className={cx("inline-block w-[3px] shrink-0 self-stretch rounded-full", className)} style={{ background: color ?? "#8e8e93" }} />;
}

export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  const initials = (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  return (
    <span className="inline-flex shrink-0 items-center justify-center figure rounded-full bg-high text-white" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
      {initials}
    </span>
  );
}

/**
 * One slanted mark per place: green for people who are here, white for booked, orange once the class is
 * full. Past thirty places the marks would be too fine to count, so they become shares of thirty.
 */
export function SeatTicks({ booked, capacity, checkedIn = 0, className }: { booked: number; capacity: number; checkedIn?: number; className?: string }) {
  const shown = Math.min(Math.max(capacity, 1), 30);
  const scale = shown / Math.max(capacity, 1);
  const here = Math.round(checkedIn * scale), taken = Math.round(booked * scale);
  const full = booked >= capacity;
  return (
    <span aria-hidden className={cx("ticks", className)}>
      {Array.from({ length: shown }, (_, i) => <i key={i} data-on={i < here ? "in" : i < taken ? (full ? "full" : "booked") : undefined} />)}
    </span>
  );
}

/** Seats taken out of capacity; turns orange when full. */
export function CapacityBar({ booked, capacity, checkedIn }: { booked: number; capacity: number; checkedIn?: number }) {
  return (
    <span className="inline-flex items-center gap-3 tabular-nums">
      <SeatTicks booked={booked} capacity={capacity} checkedIn={checkedIn} className="max-sm:hidden" />
      <span className={cx("figure text-[17px]", booked >= capacity && "text-warn")}>{booked}<span className="text-muted">/{capacity}</span></span>
    </span>
  );
}

/** Pill-shaped filter/segment links. */
export function Segmented({ options, active }: { options: { label: string; href: string }[]; active: string }) {
  return (
    <div className="inline-flex h-10 max-w-full overflow-x-auto rounded-control bg-fill p-1 [scrollbar-width:none]">
      {options.map((o) => (
        <Link key={o.href} href={o.href} className={cx("inline-flex shrink-0 items-center rounded-[7px] px-3.5 text-[13px] font-semibold transition-colors", o.label === active ? "bg-ink text-bg" : "text-muted hover:text-ink")}>
          {o.label}
        </Link>
      ))}
    </div>
  );
}

const statusTones: Record<string, Tone> = {
  active: "good", past_due: "warn", frozen: "indigo", cancelled: "neutral", expired: "neutral",
  booked: "neutral", waitlisted: "warn", attended: "good", no_show: "bad",
  succeeded: "good", failed: "bad", refunded: "neutral", partially_refunded: "warn", pending: "warn",
  published: "good", draft: "neutral", archived: "neutral", paused: "neutral", completed: "neutral",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTones[status] ?? "neutral"}><span className="inline-block first-letter:uppercase">{status.replace(/_/g, " ")}</span></Badge>;
}

/** Where a workout is on its way to athletes. Published is the normal case, so it is the quiet one. */
export function PublishMark({ state }: { state: "live" | "scheduled" | "draft" }) {
  if (state === "live") return <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap text-xs text-muted"><Icon name="check" size={14} className="text-good" />Published</span>;
  return <Badge tone={state === "scheduled" ? "indigo" : "neutral"}>{state === "scheduled" ? <Icon name="clock" size={12} /> : null}{state === "scheduled" ? "Scheduled" : "Draft"}</Badge>;
}
