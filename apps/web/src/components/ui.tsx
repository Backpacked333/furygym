import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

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
        width: size, height: size, borderRadius: Math.round(size * 0.24), fontSize: Math.round(size * 0.62), lineHeight: 1,
        background: "#e0162c",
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
      <span className="brand text-white" style={{ fontSize: size, lineHeight: 1 }}>Fury&nbsp;Co.</span>
      <span className="font-bold uppercase text-accent" style={{ fontSize: Math.max(8, Math.round(size * 0.48)), lineHeight: 1, letterSpacing: `${(size * 0.1).toFixed(1)}px` }}>Athletics</span>
    </span>
  );
}

export function PageHeader({ title, eyebrow, description, actions }: { title: string; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1 text-[13px] text-muted">{eyebrow}</p> : null}
        <h1 className="wide text-balance text-[26px] font-bold leading-[1.15] sm:text-[30px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-pretty text-sm leading-5 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("rounded-card bg-surface p-5", className)}>
      {title || actions ? (
        <div className="mb-4 flex min-h-7 flex-wrap items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const buttonBase =
  "inline-flex select-none items-center justify-center gap-2 rounded-control font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap";
const buttonVariants = {
  primary: "bg-accent-fill text-white hover:bg-[#f2283c]",
  secondary: "bg-fill text-ink hover:bg-high",
  ghost: "text-muted hover:bg-fill hover:text-ink",
  danger: "bg-fill text-bad hover:bg-bad/20",
  tinted: "bg-accent/15 text-accent-hi hover:bg-accent/25",
  good: "bg-good/15 text-good hover:bg-good/25",
};
export type ButtonVariant = keyof typeof buttonVariants;

export function buttonClass(variant: ButtonVariant = "secondary", small = false): string {
  return cx(buttonBase, buttonVariants[variant], small ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]");
}

export function Button({ variant = "secondary", small, className, ...props }: ComponentProps<"button"> & { variant?: ButtonVariant; small?: boolean }) {
  return <button className={cx(buttonClass(variant, small), className)} {...props} />;
}

export function LinkButton({ variant = "secondary", small, className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant; small?: boolean }) {
  return <Link className={cx(buttonClass(variant, small), className)} {...props} />;
}

export const inputClass =
  "w-full rounded-control bg-raised px-3.5 py-2.5 text-[15px] leading-5 text-ink shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-faint outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_var(--color-accent-hi)] disabled:opacity-60";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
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
        <span aria-hidden className="absolute inset-0 rounded-full bg-fill transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-[27px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-accent-fill peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent-hi peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface" />
      </span>
    </div>
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cx(inputClass, className)} {...props} />;
}

const tones = {
  neutral: "bg-fill text-muted",
  good: "bg-good/[0.14] text-good",
  warn: "bg-warn/[0.14] text-warn",
  bad: "bg-bad/[0.15] text-bad",
  accent: "bg-accent/[0.15] text-accent-hi",
  gold: "bg-gold/[0.14] text-gold",
  indigo: "bg-indigo/[0.16] text-indigo",
};
export type Tone = keyof typeof tones;

/** A small label: status or count. */
export function Badge({ tone = "neutral", dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx("inline-flex h-[22px] w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold", tones[tone])}>
      {dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** A track, marked with its own colour. */
export function TrackChip({ name, color }: { name?: string | null; color?: string | null }) {
  return (
    <span className="inline-flex w-fit shrink-0 items-center gap-2 whitespace-nowrap text-[13px] font-semibold">
      <span className="h-3 w-[5px] -skew-x-12 rounded-[1px]" style={{ background: color ?? "#8e8e93" }} />
      {name ?? "No track"}
    </span>
  );
}

/** A row of figures that belong together, split by hairlines rather than boxed one by one. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("grid gap-px overflow-hidden rounded-card bg-line", className)}>{children}</div>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "accent" | "good" | "warn" }) {
  return (
    <div className="@container bg-surface p-5">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cx("num mt-1.5 text-[clamp(24px,19cqi,36px)] font-bold leading-none", tone === "accent" && "text-accent", tone === "good" && "text-good", tone === "warn" && "text-warn")}>{value}</div>
      {hint ? <div className="mt-2 text-[13px] leading-[18px] text-muted">{hint}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-balance rounded-field px-4 py-7 text-center text-sm text-muted shadow-[inset_0_0_0_1px_var(--color-line)]">{children}</p>;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="-mx-3 overflow-x-auto">
      <table className="w-full text-left text-[14px]">
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 pb-2.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&>tr]:transition-colors [&>tr:hover]:bg-fill-soft">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td className={cx("px-3 py-3 align-middle", className)} {...props} />;
}

export function TrackDot({ color }: { color?: string | null }) {
  return <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: color ?? "#8e8e93" }} />;
}

/** The coloured bar at the left edge of a class or workout row. */
export function TrackBar({ color, className }: { color?: string | null; className?: string }) {
  return <span className={cx("inline-block w-[3px] shrink-0 self-stretch rounded-full", className)} style={{ background: color ?? "#8e8e93" }} />;
}

const AVATARS = ["#4a2f33", "#3a3350", "#2c3f45", "#47392a", "#2f4234", "#472f45"];

/** Initials on a dim colour that stays the same for the same name, so a face can be found again in a list. */
export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  const initials = (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  const tint = AVATARS[[...(name ?? "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % AVATARS.length];
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-[30%] font-semibold text-white/90" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: tint }}>
      {initials}
    </span>
  );
}

/** Filter or period links, one of them chosen. */
export function Segmented({ options, active }: { options: { label: string; href: string }[]; active: string }) {
  return (
    <div className="inline-flex h-10 max-w-full overflow-x-auto rounded-control bg-fill p-[3px] [scrollbar-width:none]">
      {options.map((o) => (
        <Link key={o.href} href={o.href} aria-current={o.label === active ? "true" : undefined} className={cx("inline-flex shrink-0 items-center rounded-[8px] px-3.5 text-[13px] font-semibold transition-colors", o.label === active ? "bg-ink text-bg" : "text-muted hover:text-ink")}>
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
  return <Badge tone={statusTones[status] ?? "neutral"}>{status.replace(/_/g, " ")}</Badge>;
}
