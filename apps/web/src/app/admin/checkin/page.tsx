import Link from "next/link";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, SeatTicks, TrackDot } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatTime } from "@/lib/format";
import { ClassClock } from "../countdown";
import { Scanner } from "./scanner";

export const metadata = { title: "Check-in" };

export default async function CheckInPage() {
  const { supabase, gym } = await requireStaff();
  const now = new Date();
  // The classes people are arriving for: on now, or starting within the next three hours.
  const { data: classes } = await supabase
    .from("class_session_overview")
    .select("id, title, starts_at, ends_at, track_color, coach_name, booked_count, checked_in_count, capacity")
    .eq("status", "scheduled")
    .gt("ends_at", now.toISOString())
    .lt("starts_at", new Date(now.getTime() + 3 * 3_600_000).toISOString())
    .order("starts_at")
    .limit(3);

  return (
    <>
      <PageHeader
        eyebrow="Facility"
        title="Check-in"
        description="Scan an athlete’s code to check them in to the class they booked. Codes change every 30 seconds, so a screenshot will not work."
      />
      <Scanner timeZone={gym.timezone}>
        {classes?.length ? (
          <ul className="space-y-3">
            {classes.map((s, i) => (
              <li key={s.id}>
                <Link href={`/admin/schedule/sessions/${s.id}`} className="plane block rounded-card p-5 transition-colors hover:bg-raised">
                  <span className="flex items-start justify-between gap-4">
                    <span className="min-w-0">
                      <span className="mb-1 flex items-center gap-2 text-[13px] text-muted"><TrackDot color={s.track_color} />{formatTime(s.starts_at!, gym.timezone)}{s.coach_name ? ` · ${s.coach_name}` : ""}</span>
                      <span className="display block truncate text-[26px]">{s.title}</span>
                    </span>
                    <span className="shrink-0 text-right text-[13px] text-muted">
                      <span className="figure block text-[26px] leading-none text-ink">{s.checked_in_count ?? 0}<span className="text-muted">/{s.booked_count ?? 0}</span></span>
                      here
                    </span>
                  </span>
                  <SeatTicks booked={s.booked_count ?? 0} capacity={s.capacity ?? 0} checkedIn={s.checked_in_count ?? 0} className="mt-4 w-full [--tick-gap:4px] [--tick-height:18px] *:flex-1" />
                  {/* One clock is enough: it also refreshes the page. */}
                  {i === 0 ? <div className="mt-3"><ClassClock startsAt={s.starts_at!} endsAt={s.ends_at!} servedAt={now.getTime()} /></div> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="plane rounded-card p-5">
            <p className="font-semibold">No classes in the next three hours</p>
            <p className="mb-4 mt-1 text-sm text-muted">The next class appears here as it gets close.</p>
            <LinkButton href="/admin/schedule" small><Icon name="calendar" size={16} />Class schedule</LinkButton>
          </div>
        )}
      </Scanner>
    </>
  );
}
