import Link from "next/link";
import { ActionButton } from "@/components/forms";
import { FindRow } from "@/components/find-row";
import { Icon } from "@/components/icons";
import { Seats } from "@/components/seats";
import { Avatar, Card, Empty, LinkButton, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { dateInZone, formatDateTime, formatTime, todayInZone } from "@/lib/format";
import { setAttendance } from "../schedule/actions";
import { Scanner } from "./scanner";

export const metadata = { title: "Check-in" };

export default async function CheckInPage() {
  const { supabase, gym } = await requireStaff();
  const now = new Date();
  const today = todayInZone(gym.timezone);
  // The class on now and the one after it: early arrivals overlap with the class that is finishing.
  const { data: classes } = await supabase.from("class_session_overview").select("*").eq("status", "scheduled").gt("ends_at", now.toISOString()).order("starts_at").limit(2);
  const ids = (classes ?? []).map((c) => c.id!);
  const { data: waiting } = ids.length
    ? await supabase.from("bookings").select("id, session_id, user_id, profiles!bookings_user_id_fkey(full_name, email)").in("session_id", ids).eq("status", "booked")
    : { data: [] };
  const name = (b: NonNullable<typeof waiting>[number]) => b.profiles?.full_name || b.profiles?.email || "Member";

  return (
    <>
      <PageHeader title="Check-in" description="Scan the code in the athlete’s app. Codes change every 30 seconds, so a screenshot will not work." />
      <Scanner timeZone={gym.timezone} />

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        {(classes ?? []).map((c) => {
          const list = (waiting ?? []).filter((b) => b.session_id === c.id).sort((a, b) => name(a).localeCompare(name(b)));
          const live = new Date(c.starts_at!) <= now;
          return (
            <Card
              key={c.id}
              title={<span className="flex items-center gap-2.5">{live ? <span className="live-dot" /> : null}<span className="num text-[20px] font-bold">{dateInZone(new Date(c.starts_at!), gym.timezone) === today ? formatTime(c.starts_at!, gym.timezone) : formatDateTime(c.starts_at, gym.timezone, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>{c.title}</span>}
              actions={<LinkButton small variant="ghost" href={`/admin/schedule/sessions/${c.id}`}>Roster</LinkButton>}
            >
              <Seats capacity={c.capacity ?? 0} booked={c.booked_count ?? 0} here={c.checked_in_count ?? 0} height={22} />
              <div className="mt-4 flex items-center justify-between gap-3">
                {list.length ? <p className="text-[13px] text-muted">{list.length} not here yet. No phone? Check them in by name.</p> : null}
                {list.length > 4 ? <FindRow rows="li[data-name]" label="Find athlete" /> : null}
              </div>
              {list.length ? (
                <ul className="mt-1 max-h-[26rem] divide-y divide-line overflow-y-auto">
                  {list.map((b) => (
                    <li key={b.id} data-name={name(b)} className="flex items-center gap-3 py-2.5">
                      <Avatar name={name(b)} size={36} />
                      <Link href={`/admin/members/${b.user_id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{name(b)}</Link>
                      <ActionButton action={setAttendance} fields={{ booking_id: b.id, session_id: c.id!, status: "attended" }} variant="good" label={`Check in ${name(b)}`}><Icon name="check" size={15} />Check in</ActionButton>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>{c.booked_count ? "Everyone who booked is here." : "Nobody has booked yet."}</Empty>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
