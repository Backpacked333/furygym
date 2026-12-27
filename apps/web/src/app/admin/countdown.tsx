"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** "42 min" or "1 hr 5 min": how long from `now` until `at`. */
function until(at: number, now: number) {
  const minutes = Math.max(0, Math.ceil((at - now) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${rest ? ` ${rest} min` : ""}`;
}

/**
 * How long until a class starts, or how long is left of it, kept right while the page is open. It also
 * brings in new check-ins each minute, so a console left open on the desk does not go out of date.
 */
export function ClassClock({ startsAt, endsAt, servedAt }: { startsAt: string; endsAt: string; servedAt: number }) {
  const router = useRouter();
  const [now, setNow] = useState(servedAt);
  useEffect(() => {
    const offset = servedAt - Date.now();
    const tick = setInterval(() => setNow(Date.now() + offset), 10_000);
    const refresh = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60_000);
    return () => { clearInterval(tick); clearInterval(refresh); };
  }, [servedAt, router]);

  const starts = new Date(startsAt).getTime(), ends = new Date(endsAt).getTime();
  const on = now >= starts;
  return (
    <p className="flex items-center gap-2 text-[15px] font-semibold">
      <span className={`size-2 rounded-full ${on ? "bg-good" : "bg-accent"}`} aria-hidden />
      {on ? <>On now <span className="font-normal text-muted">{until(ends, now)} left</span></> : <>Starts in {until(starts, now)}</>}
    </p>
  );
}
