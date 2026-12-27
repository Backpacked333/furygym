import Link from "next/link";
import { Icon } from "@/components/icons";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, CapacityBar, Card, Empty, Field, Input, PageHeader, Select, TrackBar, TrackDot } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { WEEKDAYS, addDays, dateInZone, formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/format";
import { addSession, deleteSchedule, generateSessions, saveSchedule } from "./actions";

export const metadata = { title: "Class schedule" };

export default async function SchedulePage() {
  const { supabase, gym, isAdmin } = await requireStaff();
  const today = todayInZone(gym.timezone);
  const from = zonedToUtc(today, "00:00", gym.timezone).toISOString();
  const to = zonedToUtc(addDays(today, 14), "00:00", gym.timezone).toISOString();

  const [{ data: sessions }, { data: schedules }, { data: tracks }, { data: staff }] = await Promise.all([
    supabase.from("class_session_overview").select("*").gte("starts_at", from).lt("starts_at", to).order("starts_at"),
    supabase.from("class_schedules").select("*, tracks(name, color)").order("weekday").order("start_time"),
    supabase.from("tracks").select("id, name").eq("active", true).order("position"),
    supabase.from("staff_directory").select("user_id, full_name"),
  ]);

  const byDay = new Map<string, NonNullable<typeof sessions>>();
  for (const s of sessions ?? []) {
    const day = dateInZone(new Date(s.starts_at!), gym.timezone);
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const strip = Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((day) => {
    const list = (byDay.get(day) ?? []).filter((s) => s.status !== "cancelled");
    return { day, places: list.reduce((n, s) => n + (s.capacity ?? 0), 0), booked: list.reduce((n, s) => n + (s.booked_count ?? 0), 0) };
  });
  const trackOptions = (tracks ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>);
  const coachOptions = (staff ?? []).map((c) => <option key={c.user_id} value={c.user_id!}>{c.full_name}</option>);

  return (
    <>
      <PageHeader eyebrow="Classes" title="Class schedule" description={`Next 14 days. Athletes can book up to ${gym.booking_window_days} days ahead and cancel without penalty until ${gym.cancel_cutoff_minutes} minutes before class.`} />

      {/* Two weeks at a glance: how full each day is, and a way straight to it. */}
      <nav aria-label="Days" className="plane mb-4 grid grid-cols-7 overflow-hidden rounded-card *:shadow-[0_0_0_0.5px_var(--color-line)] xl:grid-cols-14">
        {strip.map(({ day, places, booked }) => {
          const share = places ? Math.min(1, booked / places) : 0;
          const inside = (
            <>
              <span className="text-xs text-muted">{formatDate(day, { weekday: "short" })}</span>
              <span className="figure text-[22px] leading-none">{formatDate(day, { day: "numeric" })}</span>
              <span className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-fill" aria-hidden><span className={`block h-full rounded-full ${share >= 0.9 ? "bg-warn" : "bg-white/80"}`} style={{ width: `${share * 100}%` }} /></span>
              <span className="sr-only">{places ? `${booked} of ${places} places booked` : "No classes"}</span>
            </>
          );
          const cell = `flex min-w-0 flex-col items-start gap-1 px-2.5 py-3 sm:px-3.5 ${day === today ? "bg-fill" : ""}`;
          return places ? <a key={day} href={`#day-${day}`} className={`${cell} transition-colors hover:bg-fill`}>{inside}</a> : <span key={day} className={`${cell} opacity-45`}>{inside}</span>;
        })}
      </nav>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4">
          {byDay.size === 0 ? <Empty>No upcoming classes. Generate sessions from the weekly schedule.</Empty> : null}
          {[...byDay.entries()].map(([day, list]) => (
            <Card key={day} id={`day-${day}`} className="scroll-mt-4" title={<>{day === today ? "Today, " : ""}{formatDate(day, { weekday: "long", month: "short", day: "numeric" })}</>}>
              <ul className="-mx-2 -my-2">
                {list.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/schedule/sessions/${s.id}`} className={`flex items-center gap-4 rounded-field px-2 py-2.5 transition-colors hover:bg-fill-soft ${s.status === "cancelled" ? "opacity-55" : ""}`}>
                      <span className="figure w-[74px] shrink-0 text-right text-[19px]">{formatTime(s.starts_at!, gym.timezone)}</span>
                      <TrackBar color={s.track_color} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold leading-tight">{s.title}</span>
                        <span className={`text-[13px] ${s.coach_name ? "text-muted" : "text-warn"}`}>{s.coach_name ?? "No coach"}</span>
                      </span>
                      {s.status === "cancelled" ? <Badge tone="bad">Cancelled</Badge> : (
                        <>
                          {s.waitlist_count ? <span className="text-[13px] text-warn max-sm:sr-only">{s.waitlist_count} waiting</span> : null}
                          <CapacityBar booked={s.booked_count ?? 0} capacity={s.capacity ?? 0} checkedIn={s.checked_in_count ?? 0} />
                        </>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        {isAdmin ? (
          <div className="space-y-4">
            <Card title="Weekly schedule">
              {schedules?.length ? (
                <div className="-my-1 divide-y divide-line">
                  {WEEKDAYS.map((name, weekday) => ({ name, list: schedules.filter((s) => s.weekday === weekday) })).filter((d) => d.list.length).map(({ name, list }) => (
                    <details key={name} className="group py-1">
                      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-control px-1 py-2 text-[15px] [&::-webkit-details-marker]:hidden">
                        <span className="flex-1 font-semibold">{name}</span>
                        <span className="flex gap-1.5">{list.map((s) => <TrackDot key={s.id} color={s.tracks?.color} />)}</span>
                        <span className="w-16 text-right text-[13px] text-muted">{list.length} {list.length === 1 ? "class" : "classes"}</span>
                        <Icon name="chevronDown" size={14} className="text-muted transition-transform group-open:rotate-180" />
                      </summary>
                      <ul className="pb-2 text-sm">
                        {list.map((s) => (
                          <li key={s.id} className="flex items-center justify-between gap-2 py-1.5 pl-1">
                            <span>
                              <span className="inline-flex items-center gap-2"><TrackDot color={s.tracks?.color} />{s.title}</span>
                              <span className="block text-xs text-muted">{s.start_time.slice(0, 5)} · {s.duration_minutes} min · {s.capacity} places</span>
                            </span>
                            <ActionButton action={deleteSchedule} fields={{ id: s.id }} variant="ghost" confirm={`Remove ${s.title} on ${WEEKDAYS[s.weekday]} from the weekly schedule?`}>Remove</ActionButton>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              ) : (
                <Empty>No recurring classes yet.</Empty>
              )}
              <ActionForm action={generateSessions} className="mt-4 flex items-end gap-3 border-t border-line pt-4">
                <Field label="Generate bookable sessions for the next">
                  <Select name="weeks" defaultValue="4">
                    <option value="2">2 weeks</option>
                    <option value="4">4 weeks</option>
                    <option value="8">8 weeks</option>
                    <option value="12">12 weeks</option>
                  </Select>
                </Field>
                <SubmitButton variant="secondary">Generate</SubmitButton>
              </ActionForm>
            </Card>

            <Card title="Add a recurring class">
              <ActionForm action={saveSchedule} className="space-y-3">
                <Field label="Title"><Input name="title" placeholder="Strength 6AM" required /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Day">
                    <Select name="weekday" defaultValue="1">{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select>
                  </Field>
                  <Field label="Start time"><Input name="start_time" type="time" required /></Field>
                  <Field label="Minutes"><Input name="duration_minutes" type="number" min={15} defaultValue={60} /></Field>
                  <Field label="Places"><Input name="capacity" type="number" min={1} defaultValue={16} /></Field>
                  <Field label="Track"><Select name="track_id" defaultValue=""><option value="">None</option>{trackOptions}</Select></Field>
                  <Field label="Coach"><Select name="coach_id" defaultValue=""><option value="">Unassigned</option>{coachOptions}</Select></Field>
                </div>
                <SubmitButton variant="secondary">Add to weekly schedule</SubmitButton>
              </ActionForm>
            </Card>

            <Card title="Add a one-off class">
              <ActionForm action={addSession} className="space-y-3">
                <Field label="Title"><Input name="title" placeholder="Saturday Workshop" required /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><Input name="date" type="date" defaultValue={today} required /></Field>
                  <Field label="Start time"><Input name="start_time" type="time" required /></Field>
                  <Field label="Minutes"><Input name="duration_minutes" type="number" min={15} defaultValue={60} /></Field>
                  <Field label="Places"><Input name="capacity" type="number" min={1} defaultValue={16} /></Field>
                  <Field label="Track"><Select name="track_id" defaultValue=""><option value="">None</option>{trackOptions}</Select></Field>
                  <Field label="Coach"><Select name="coach_id" defaultValue=""><option value="">Unassigned</option>{coachOptions}</Select></Field>
                </div>
                <SubmitButton variant="secondary">Add class</SubmitButton>
              </ActionForm>
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
