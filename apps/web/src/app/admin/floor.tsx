import Link from "next/link";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/photo";
import { Seats, SeatRow } from "@/components/seats";
import { Avatar, Badge, LinkButton, TrackBar, cx } from "@/components/ui";
import type { requireStaff } from "@/lib/auth";
import { dateInZone, formatDate, formatTime, todayInZone } from "@/lib/format";
import { photoFor } from "@/lib/photos";
import type { Database } from "@/lib/database.types";

type Viewer = Awaited<ReturnType<typeof requireStaff>>;
export type Session = Database["public"]["Views"]["class_session_overview"]["Row"];

const clock = (iso: string, zone: string) => {
  const [time, half] = formatTime(iso, zone).split(" ");
  return { time, half };
};

/** "in 24 min", "in 3 hr". Close enough for someone walking past the desk. */
function until(iso: string, now: Date) {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  return minutes < 1 ? "now" : minutes < 90 ? `in ${minutes} min` : `in ${Math.round(minutes / 60)} hr`;
}

/** The class on the floor, or the next one: who is in, who is still to come, and what they are doing. */
export async function FloorNow({ session, now, supabase, gym }: { session: Session; now: Date } & Pick<Viewer, "supabase" | "gym">) {
  const day = dateInZone(new Date(session.starts_at!), gym.timezone);
  const [{ data: bookings }, { data: workout }] = await Promise.all([
    supabase.from("bookings").select("id, status, user_id, profiles!bookings_user_id_fkey(full_name, email)").eq("session_id", session.id!).eq("status", "booked").order("booked_at"),
    session.track_id
      ? supabase.from("workouts").select("id, title, workout_items(id, title, prescription, position)").eq("scheduled_date", day).eq("track_id", session.track_id).eq("is_template", false).eq("status", "published").order("created_at").limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const live = new Date(session.starts_at!) <= now;
  const booked = session.booked_count ?? 0, capacity = session.capacity ?? 0, here = session.checked_in_count ?? 0;
  const open = Math.max(0, capacity - booked);
  const missing = bookings ?? [];
  const { time, half } = clock(session.starts_at!, gym.timezone);
  const today = day === todayInZone(gym.timezone);
  const blocks = (workout?.workout_items ?? []).slice().sort((a, b) => a.position - b.position);

  return (
    <section aria-label={live ? "On the floor now" : "Next class"} className="relative isolate flex flex-col overflow-hidden rounded-card bg-surface">
      <div className="absolute inset-0 -z-10">
        <Photo name={photoFor(workout?.title, session.title)} sizes="(min-width: 1280px) 60vw, 100vw" className="object-[60%_35%]" priority />
        <div className="absolute inset-0 bg-gradient-to-r from-surface via-surface/85 to-surface/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/70 to-transparent" />
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-7">
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          {live ? <><span className="live-dot" />On the floor until {formatTime(session.ends_at!, gym.timezone)}</> : <span className="text-ink/85">Up next, {today ? until(session.starts_at!, now) : formatDate(day, { weekday: "long" })}</span>}
        </p>
        <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-2">
          <p className="num text-[72px] font-bold leading-[0.8] sm:text-[92px]">{time}<span className="ml-1.5 align-baseline text-[22px] font-semibold text-muted sm:text-[26px]">{half}</span></p>
          <div className="min-w-0">
            <h2 className="wide text-[22px] font-bold leading-tight sm:text-[26px]">{session.title}</h2>
            <p className="mt-0.5 text-[15px] text-ink/75">{session.coach_name ? `Coach ${session.coach_name}` : "No coach assigned"}</p>
          </div>
        </div>

        <div className="mt-7 max-w-2xl">
          <Seats capacity={capacity} booked={booked} here={here} height={38} />
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
            <span className="text-good"><b className="num text-[17px]">{here}</b> here</span>
            <span><b className="num text-[17px]">{Math.max(0, booked - here)}</b> <span className="text-ink/75">to come</span></span>
            <span><b className={cx("num text-[17px]", !open && "text-warn")}>{open}</b> <span className="text-ink/75">{open === 1 ? "place" : "places"} open</span></span>
            {session.waitlist_count ? <span className="text-warn"><b className="num text-[17px]">{session.waitlist_count}</b> waiting</span> : null}
          </p>
        </div>

        {missing.length && here ? (
          <div className="mt-5">
            <p className="mb-2 text-[13px] text-ink/75">Not here yet</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {missing.slice(0, 6).map((b) => (
                <li key={b.id}><Link href={`/admin/members/${b.user_id}`} className="flex items-center gap-2 text-sm font-medium hover:underline"><Avatar name={b.profiles?.full_name || b.profiles?.email} size={26} />{b.profiles?.full_name || b.profiles?.email}</Link></li>
              ))}
              {missing.length > 6 ? <li className="self-center text-sm text-muted">and {missing.length - 6} more</li> : null}
            </ul>
          </div>
        ) : null}

        {workout && blocks.length ? (
          <Link href={`/admin/programming/workouts/${workout.id}`} className="group mt-6 block max-w-2xl">
            <p className="text-sm font-semibold group-hover:underline">{workout.title}</p>
            <ol className="mt-2 grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-3">
              {blocks.slice(0, 3).map((item, i) => (
                <li key={item.id} className="min-w-0">
                  <span className="block truncate text-ink/90"><span className="mr-1.5 text-faint">{String.fromCharCode(65 + i)}</span>{item.title}</span>
                  <span className="block truncate text-[13px] text-ink/65">{item.prescription?.split("\n").find((l) => l.trim())}</span>
                </li>
              ))}
            </ol>
          </Link>
        ) : null}

        <div className="mt-auto flex flex-wrap gap-2 pt-7">
          <LinkButton href="/admin/checkin" variant="primary"><Icon name="qr" size={18} />Scan check-ins</LinkButton>
          <LinkButton href={`/admin/schedule/sessions/${session.id}`}>Open roster</LinkButton>
        </div>
      </div>
    </section>
  );
}

/** The day down the side of the page, with a line where the clock is. */
export function DayRail({ sessions, now, zone }: { sessions: Session[]; now: Date; zone: string }) {
  const ahead = sessions.findIndex((s) => new Date(s.starts_at!) > now);
  const line = (
    <li key="now" aria-hidden className="flex items-center gap-3 py-1">
      <span className="num w-11 text-right text-[13px] font-bold text-accent-hi">{clock(now.toISOString(), zone).time}</span>
      <span className="h-px flex-1 bg-accent" />
    </li>
  );
  return (
    <ol className="-mx-2">
      {sessions.map((s, i) => {
        const over = new Date(s.ends_at!) <= now;
        const cancelled = s.status === "cancelled";
        return [
          i === ahead && i > 0 ? line : null,
          <li key={s.id}>
            <Link href={`/admin/schedule/sessions/${s.id}`} className={cx("flex items-stretch gap-3 rounded-control px-2 py-2.5 transition-colors hover:bg-fill-soft", (over || cancelled) && "opacity-60")}>
              <span className="num w-11 shrink-0 pt-px text-right text-[17px] font-bold">{clock(s.starts_at!, zone).time}</span>
              <TrackBar color={s.track_color} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold leading-tight">{s.title}</span>
                  <span className="shrink-0 text-[13px] text-muted">{s.coach_name?.split(" ")[0] ?? "No coach"}</span>
                </span>
                <span className="mt-2 block">
                  {cancelled ? <Badge tone="bad">Cancelled</Badge> : <SeatRow capacity={s.capacity ?? 0} booked={s.booked_count ?? 0} here={s.checked_in_count ?? 0} waiting={s.waitlist_count ?? 0} />}
                </span>
              </span>
            </Link>
          </li>,
        ];
      })}
    </ol>
  );
}
