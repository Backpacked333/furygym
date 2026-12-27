"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { classTimer, clockOffset, formatResult, REFRESH_MS, ROTATE_MS, type DisplayPayload, type DisplayWorkout } from "@/lib/display";
import { Photo } from "@/components/photo";
import { Seats } from "@/components/seats";
import { dateInZone } from "@/lib/format";
import { photoFor } from "@/lib/photos";

const REQUEST_TIMEOUT_MS = 10_000;
const MIN_FIT = 0.5;

/** A viewport-relative size that shrinks with --fit when the workout is too long for the screen. */
const fit = (n: number) => `calc(${n.toFixed(2)}vw * var(--fit, 1))`;
/** The same, also scaled by a variable that is 1 when a workout has the screen to itself and smaller when it shares it. */
const dense = (n: number, by: string) => `calc(${n.toFixed(2)}vw * var(--fit, 1) * var(${by}, 1))`;

type View = {
  data: DisplayPayload;
  /** live: up to date. stale: refreshes are failing. revoked: the link was replaced. */
  status: "live" | "stale" | "revoked";
  /** Server clock minus this device's clock, in milliseconds. */
  offset: number;
  /** When the display last refreshed, on the server's clock. */
  refreshedAt: number;
};

/**
 * The workout as a coach would chalk it: columns split by a rule, not boxes, so the words get the room.
 * The first line of a block is what people look up for between sets, so it is set like a score.
 */
function Blocks({ workout }: { workout: DisplayWorkout }) {
  const vw = (n: number) => dense(n, "--dense");
  const color = workout.track_color ?? "#ff4245";
  const columns = Math.min(Math.max(workout.items.length, 1), 4);
  return (
    <div className="grid flex-1" style={{ rowGap: fit(2), gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {workout.items.map((item, index) => {
        const [lead, ...rest] = (item.prescription ?? "").split("\n").filter((line, i, all) => line.trim() || (i > 0 && i < all.length - 1));
        return (
          <section key={item.id} style={{ padding: index % columns === 0 ? `0 ${vw(1.8)} 0 0` : `0 ${vw(1.8)}`, borderLeft: index % columns === 0 ? "none" : "0.12vw solid rgba(255,232,232,0.16)" }}>
            <div className="flex items-start" style={{ gap: vw(0.9) }}>
              <span className="brand leading-none" style={{ fontSize: vw(3), color }}>{String.fromCharCode(65 + index)}</span>
              <div className="min-w-0">
                <p className="wide font-bold leading-[1.1]" style={{ fontSize: vw(2) }}>{item.title}</p>
                {item.section ? <p className="text-white/65" style={{ fontSize: vw(1.3), marginTop: vw(0.2) }}>{item.section}</p> : null}
              </div>
            </div>
            {lead ? <p className="num text-balance font-bold leading-[1.08]" style={{ fontSize: vw(lead.length > 26 ? 2.5 : 3.3), marginTop: vw(1.3) }}>{lead}</p> : null}
            {rest.length ? <p className="whitespace-pre-line font-medium leading-[1.42] text-white/90" style={{ fontSize: vw(1.85), marginTop: vw(0.8) }}>{rest.join("\n")}</p> : null}
            {item.scaling ? <p className="leading-[1.35] text-white/65" style={{ fontSize: vw(1.35), marginTop: vw(0.9) }}>Scale: {item.scaling}</p> : null}
          </section>
        );
      })}
    </div>
  );
}

function Notice({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
      <p className="wide text-[3.4vw] font-bold">{title}</p>
      <p className="mt-[1vw] text-[1.8vw] text-white/65">{detail}</p>
    </div>
  );
}

export function DisplayBoard({ token, preview = false, initial }: { token: string; preview?: boolean; initial: DisplayPayload }) {
  const [view, setView] = useState<View>(() => {
    const served = new Date(initial.server_time).getTime();
    return { data: initial, status: "live", offset: 0, refreshedAt: Number.isFinite(served) ? served : 0 };
  });
  const [now, setNow] = useState<number | null>(null);
  const board = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
      const sent = Date.now();
      try {
        const res = await fetch(`/api/display/${token}${preview ? "?preview" : ""}`, { cache: "no-store", signal: abort.signal });
        if (res.status === 404) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          if (body?.error !== "not_found") throw new Error("404");
          // The link was replaced: stop showing what it used to show.
          if (!cancelled) setView((v) => ({ ...v, status: "revoked" }));
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as DisplayPayload;
        const offset = clockOffset(next.server_time, sent, Date.now());
        if (!cancelled) setView((v) => ({ data: next, status: "live", offset: offset ?? v.offset, refreshedAt: Date.now() + (offset ?? v.offset) }));
      } catch {
        // Keep showing the last good workout if the network drops mid-class.
        if (!cancelled) setView((v) => (v.status === "live" ? { ...v, status: "stale" } : v));
      } finally {
        clearTimeout(timeout);
        busy = false;
      }
    };
    const wake = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    // Refresh straight away: it reports the screen as connected and reads the server's clock.
    const first = setTimeout(() => {
      const loaded = Date.now();
      // Until the first reply, take the server's clock from the page itself, so a TV with the wrong
      // date does not judge today's workout as yesterday's if that reply never comes.
      setView((v) => {
        const served = new Date(v.data.server_time).getTime();
        return v.offset === 0 && Number.isFinite(served) ? { ...v, offset: served - loaded } : v;
      });
      setNow(loaded);
      void refresh();
    }, 0);
    const poll = setInterval(refresh, REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [token, preview]);

  // A TV cannot scroll. When the day's workouts do not fit side by side at full size they take turns, one
  // at a time, instead of all shrinking. A single workout that is still too long is shrunk until it fits;
  // below MIN_FIT the text is too small to read across a room, so past that the screen says it is cut off.
  const fitToScreen = useCallback(() => {
    const el = board.current;
    if (!el) return;
    const shared = el.querySelectorAll("[data-workout]").length > 1;
    const share = (on: boolean) => {
      el.style.setProperty("--dense", on ? "0.72" : "1");
      el.style.setProperty("--dense-title", on ? "0.53" : "1");
      el.style.setProperty("--dense-sub", on ? "0.83" : "1");
    };
    let scale = 1;
    el.style.setProperty("--fit", "1");
    el.removeAttribute("data-paged");
    share(shared);
    if (shared && el.scrollHeight > el.clientHeight + 1) {
      el.setAttribute("data-paged", "");
      share(false);
    }
    while (el.scrollHeight > el.clientHeight + 1 && scale > MIN_FIT) {
      scale = Math.max(MIN_FIT, scale - 0.04);
      el.style.setProperty("--fit", scale.toFixed(2));
    }
    el.toggleAttribute("data-overflow", el.scrollHeight > el.clientHeight + 1);
  }, []);
  const turn = now === null ? 0 : Math.floor((now + view.offset) / ROTATE_MS);
  useLayoutEffect(fitToScreen, [fitToScreen, view.data, view.status, turn]);
  useEffect(() => {
    window.addEventListener("resize", fitToScreen);
    return () => window.removeEventListener("resize", fitToScreen);
  }, [fitToScreen]);

  const { data, status } = view;
  const time = now === null ? null : now + view.offset;
  const timeZone = data.timezone || "UTC";
  const hourMinute = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  // Yesterday's workout is worse than none: a screen that has been cut off overnight stops showing it.
  const expired = status === "stale" && time !== null && dateInZone(new Date(time), timeZone) !== data.date;
  const hidden = status === "revoked" || expired;

  const date = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${time === null || status === "live" ? data.date : dateInZone(new Date(time), timeZone)}T00:00:00Z`));
  const clock = time ? hourMinute.format(time).replace(/ [AP]M/, "") : "";
  const timer = data.next_class && time !== null ? classTimer(data.next_class, time) : null;
  // Once its class has ended the card goes, even if the screen cannot reach the server to learn what is next.
  const next = hidden || (time !== null && !timer) ? null : data.next_class;
  const classTime = next ? hourMinute.format(new Date(next.starts_at)) : null;
  const classEnd = next ? hourMinute.format(new Date(next.ends_at)) : null;
  // Lead with the workout for the class that is about to start.
  const workouts = hidden ? [] : [...data.workouts].sort((a, b) => Number(b.track === next?.track) - Number(a.track === next?.track));
  const showing = workouts.length ? turn % workouts.length : 0;
  // Off means a blank screen, so the banner goes too.
  const message = hidden || data.mode === "off" ? null : data.message;
  // As many names as there is room for under the class, so none is cut in half.
  const names = (timer?.live ? 6 : 7) - (message ? 2 : 0);

  return (
    <main ref={board} data-status={status} className="relative isolate flex h-screen flex-col overflow-hidden bg-black px-[3.6vw] py-[2.8vw] text-white">
      {/* The gym, dimmed until it is only atmosphere: the words have to be read from the back of the room. */}
      {data.mode === "off" || hidden ? null : (
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-3/5 overflow-hidden">
          <Photo name={photoFor(workouts[showing]?.title, workouts[showing]?.track, next?.title)} sizes="60vw" className="opacity-35" />
          <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent" />
        </div>
      )}
      <header className="flex shrink-0 items-center justify-between gap-[3vw]">
        <div className="flex items-center gap-[1.4vw]">
          <span className="brand flex items-center justify-center bg-accent-fill text-white" style={{ width: "3.8vw", height: "3.8vw", borderRadius: "0.9vw", fontSize: "2.4vw", lineHeight: 1 }}>F</span>
          <span className="brand text-[2.4vw] leading-none">{data.gym.replace(/ athletics$/i, "")}</span>
          <span className="text-[1.2vw] font-bold uppercase leading-none tracking-[0.3vw] text-accent">Athletics</span>
        </div>
        <div className="flex items-center gap-[2.2vw]">
          <div className="text-right text-[1.6vw] leading-[1.25] text-white/75">
            <p suppressHydrationWarning>{date}</p>
            {next?.coach ? <p>Coach {next.coach}</p> : null}
          </div>
          <p className="num text-[6vw] font-bold leading-[0.85]" suppressHydrationWarning>{clock}</p>
        </div>
      </header>

      {message ? (
        <p className="mt-[2vw] shrink-0 rounded-[0.8vw] bg-accent-fill px-[1.6vw] py-[0.8vw] text-[2vw] font-semibold">{message}</p>
      ) : null}

      {status === "revoked" ? (
        <Notice title="This display link is no longer active" detail="Open the current link from Displays in the staff console." />
      ) : expired ? (
        <Notice title="Display offline" detail="Today’s workout will appear when the connection is back." />
      ) : workouts.length ? (
        <div className="mt-[2.4vw] flex min-h-0 flex-1 gap-[2.4vw]">
          <div className="flex min-w-0 flex-1 flex-col" style={{ gap: fit(2) }}>
            {workouts.map((workout, index) => (
              <article key={workout.id} data-testid="display-workout" data-workout data-active={index === showing} className="flex flex-1 flex-col">
                <div className="flex flex-wrap items-baseline gap-x-[1.6vw]" style={{ marginBottom: fit(1.6) }}>
                  <p className="brand leading-[0.95]" style={{ fontSize: dense(7.4, "--dense-title"), color: workout.track_color ?? "#fff" }}>{workout.track ?? "Workout"}</p>
                  <h2 className="wide font-semibold text-white/85" style={{ fontSize: dense(2.3, "--dense-sub") }}>
                    {index === 0 && classTime && workout.track === next?.track ? `${classTime} · ` : ""}{workout.title}
                  </h2>
                  <p data-testid="display-turn" className="ml-auto hidden font-semibold tabular-nums text-white/55 [[data-paged]_&]:block" style={{ fontSize: fit(1.6) }}>{index + 1} of {workouts.length}</p>
                </div>
                <Blocks workout={workout} />
                {workout.results ? (
                  <section data-testid="display-results" className="flex flex-wrap items-baseline border-t-[0.12vw] border-white/15" style={{ marginTop: fit(1.4), paddingTop: fit(1.2), columnGap: dense(2.4, "--dense"), rowGap: fit(0.4) }}>
                    <h3 className="wide font-bold" style={{ fontSize: dense(1.7, "--dense") }}>{workout.results.title}{workout.results.tier ? ` · ${workout.results.tier === "rx" ? "Rx" : "Scaled"}` : ""}</h3>
                    {workout.results.rows.map((row, i) => (
                      <p key={`${row.name}-${i}`} className="font-semibold" style={{ fontSize: dense(1.9, "--dense") }}>
                        <span className={`num font-bold ${row.rank === 1 ? "text-[#ffd23d]" : "text-white/65"}`}>{row.rank}</span> {row.name} <span className="num font-bold text-white/85">{formatResult(workout.results!.score, row.value)}</span>
                      </p>
                    ))}
                  </section>
                ) : null}
                {workout.coach_notes ? <p className="text-white/80" style={{ marginTop: fit(1.2), fontSize: fit(1.6) }}>Coach: {workout.coach_notes}</p> : null}
              </article>
            ))}
          </div>

          {next ? (
            <aside className="flex min-h-0 w-[23vw] shrink-0 flex-col rounded-[1.2vw] bg-[#161415]/90 p-[1.8vw]" data-testid="display-class">
              <p className="flex items-center gap-[0.7vw] text-[1.5vw] font-semibold text-white/75">{timer?.live ? <span className="live-dot" style={{ width: "0.8vw", height: "0.8vw" }} /> : null}{timer?.live ? "On the floor" : (timer?.label ?? "Next class")}</p>
              <p className={`num mt-[0.6vw] font-bold leading-[0.85] ${timer?.live ? "text-[3.2vw]" : "text-[7vw] text-accent"}`} suppressHydrationWarning>{timer?.value ?? classTime}</p>
              <p className="wide mt-[1vw] text-[1.7vw] font-bold leading-[1.15]">{next.title}</p>
              <p className="mt-[0.2vw] text-[1.4vw] text-white/70" suppressHydrationWarning>{timer?.live ? `until ${classEnd}` : classTime}</p>
              {timer?.live && time !== null ? (
                <div aria-hidden className="mt-[1vw] h-[0.45vw] overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, ((time - Date.parse(next.starts_at)) / Math.max(1, Date.parse(next.ends_at) - Date.parse(next.starts_at))) * 100)}%` }} /></div>
              ) : null}
              {/* Attendance kept in another system never reaches this screen, so an empty roster shows nothing rather than "0 / 0". */}
              {next.booked > 0 || next.checked_in > 0 ? (
                <div className="mt-[1.8vw] min-h-0 flex-1 overflow-hidden">
                  <div className="h-[1.9vw]"><Seats capacity={next.capacity} booked={Math.max(next.booked, next.checked_in)} here={next.checked_in} className="h-full!" /></div>
                  <p className="mt-[0.9vw] text-[1.4vw] text-white/75">Checked in <span className="num text-[1.7vw] font-bold text-white">{next.checked_in} / {next.booked}</span></p>
                  <ul className="mt-[0.9vw] space-y-[0.45vw] text-[1.75vw] font-semibold leading-[1.2]">
                    {next.checked_in_names.slice(0, names).map((name, i) => <li key={`${name}-${i}`} className="truncate">{name}</li>)}
                    {next.checked_in_names.length > names ? <li className="text-white/60">+{next.checked_in_names.length - names} more</li> : null}
                  </ul>
                </div>
              ) : null}
            </aside>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-center">
          <p className="wide text-[3vw] font-bold text-white/75">{data.mode === "off" || data.message ? "" : "No workout published for today yet."}</p>
        </div>
      )}

      <p role="status" data-testid="display-overflow" className="fixed bottom-[1.4vw] left-[1.8vw] hidden rounded-full bg-[#3a2a00] px-[1.3vw] py-[0.5vw] text-[1.3vw] font-semibold text-[#ffd600] shadow-[inset_0_0_0_1.5px_rgba(255,214,0,0.45)] [[data-overflow]_&]:block">
        Too long to fit on this screen · shorten the workout or split it into two
      </p>

      {status === "stale" ? (
        <p role="status" className="fixed bottom-[1.4vw] right-[1.8vw] rounded-full bg-[#3a2a00] px-[1.3vw] py-[0.5vw] text-[1.3vw] font-semibold text-[#ffd600] shadow-[inset_0_0_0_1.5px_rgba(255,214,0,0.45)]">
          Offline · last updated {hourMinute.format(view.refreshedAt)} · reconnecting
        </p>
      ) : null}
    </main>
  );
}
