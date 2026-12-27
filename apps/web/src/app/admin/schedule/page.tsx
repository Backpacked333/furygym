import Link from "next/link";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { SeatRow } from "@/components/seats";
import { Badge, Card, Empty, Field, Input, LinkButton, PageHeader, Select, TrackBar, cx } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { WEEKDAYS, addDays, dateInZone, formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/format";
import { addSession, deleteSchedule, generateSessions, saveSchedule } from "./actions";

export const metadata = { title: "Class schedule" };

/** "17:30:00" to "5:30 PM". */
const wallTime = (time: string) => {
  const [h, m] = time.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
};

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
  const trackOptions = (tracks ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>);
  const coachOptions = (staff ?? []).map((c) => <option key={c.user_id} value={c.user_id!}>{c.full_name}</option>);

  const days = [...byDay.entries()];
  const nextWeek = addDays(today, 7);
  const renderDay = ([day, list]: (typeof days)[number]) => (
      <section key={day} className="grid gap-x-8 gap-y-3 py-5 first:pt-0 md:grid-cols-[120px_minmax(0,1fr)]">
        <h2 className="flex items-baseline gap-2.5 md:block">
          <span className={cx("num block text-[40px] font-bold leading-none", day === today && "text-accent")}>{formatDate(day, { day: "numeric" })}</span>
          <span className="block text-[14px] font-semibold md:mt-1.5">{day === today ? "Today" : formatDate(day, { weekday: "long" })}</span>
          <span className="block text-[13px] text-muted">{formatDate(day, { month: "long" })}</span>
        </h2>
        <ul className="grid content-start gap-2 lg:grid-cols-2 2xl:grid-cols-3">
          {list.map((s) => {
            const [time, half] = formatTime(s.starts_at!, gym.timezone).split(" ");
            const cancelled = s.status === "cancelled";
            return (
              <li key={s.id}>
                <Link href={`/admin/schedule/sessions/${s.id}`} aria-label={`${s.title}, ${time} ${half}, roster`} className={cx("flex items-stretch gap-3.5 rounded-field bg-surface p-3.5 transition-colors hover:bg-raised", cancelled && "opacity-60")}>
                  <span className="w-[52px] shrink-0 text-right">
                    <span className="num block text-[21px] font-bold leading-6">{time}</span>
                    <span className="block text-xs text-muted">{half}</span>
                  </span>
                  <TrackBar color={s.track_color} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3"><span className={cx("truncate font-semibold", cancelled && "line-through")}>{s.title}</span><span className="shrink-0 text-[13px] text-muted">{s.coach_name ?? "No coach"}</span></span>
                    <span className="mt-2 block">
                      {cancelled ? <Badge tone="bad">Cancelled</Badge> : <SeatRow capacity={s.capacity ?? 0} booked={s.booked_count ?? 0} here={s.checked_in_count ?? 0} waiting={s.waitlist_count ?? 0} />}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
  );

  return (
    <>
      <PageHeader
        title="Class schedule"
        actions={isAdmin ? <><LinkButton href="#weekly">Weekly template</LinkButton><LinkButton href="#add-class" variant="primary"><Icon name="plus" size={18} />Add a class</LinkButton></> : null}
        description={`Next 14 days. Athletes can book up to ${gym.booking_window_days} days ahead and cancel without penalty until ${gym.cancel_cutoff_minutes} minutes before class.`} />

      {byDay.size === 0 ? <Empty>No upcoming classes. Generate sessions from the weekly schedule.</Empty> : null}
      <div className="divide-y divide-line">{days.filter(([day]) => day < nextWeek).map(renderDay)}</div>
      {days.some(([day]) => day >= nextWeek) ? (
        <details className="group mt-2 border-t border-line">
          <summary className="flex h-14 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
            <Icon name="chevronDown" size={18} className="text-muted transition-transform group-open:rotate-180" />
            The week after
            <span className="font-normal text-muted">{days.filter(([day]) => day >= nextWeek).reduce((n, [, list]) => n + list.length, 0)} classes</span>
          </summary>
          <div className="divide-y divide-line pt-3">{days.filter(([day]) => day >= nextWeek).map(renderDay)}</div>
        </details>
      ) : null}

        {isAdmin ? (
          <div className="mt-8 space-y-4">
            <Card id="weekly" title="Weekly template" className="scroll-mt-6">
              <p className="-mt-2 mb-4 max-w-2xl text-[13px] text-muted">The classes that repeat. Changing this does not touch classes already on the calendar.</p>
              {schedules?.length ? (
                <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                  {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
                    const list = schedules.filter((s) => s.weekday === weekday);
                    return (
                      <div key={weekday} className="min-w-0">
                        <h3 className="border-b border-line pb-2 text-[13px] font-semibold">{WEEKDAYS[weekday]}</h3>
                        <ul className="mt-1">
                          {list.map((s) => (
                            <li key={s.id} className="flex items-stretch gap-2.5 py-2">
                              <TrackBar color={s.tracks?.color} />
                              <span className="min-w-0 flex-1 leading-tight">
                                <span className="num block text-[15px] font-bold">{wallTime(s.start_time)}</span>
                                <span className="block truncate text-[13px]" title={s.title}>{s.title}</span>
                                <span className="block truncate text-xs text-muted">{s.duration_minutes} min · {s.capacity} places</span>
                              </span>
                              <ActionButton action={deleteSchedule} fields={{ id: s.id }} variant="ghost" className="size-8 px-0!" label={`Remove ${s.title}, ${WEEKDAYS[s.weekday]} ${wallTime(s.start_time)}`} confirm={`Remove ${s.title} on ${WEEKDAYS[s.weekday]} from the weekly schedule?`}><Icon name="close" size={15} /></ActionButton>
                            </li>
                          ))}
                          {list.length === 0 ? <li className="py-2 text-[13px] text-faint">Closed</li> : null}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <Empty>No recurring classes yet.</Empty>
              )}
              <ActionForm action={generateSessions} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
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

            <div id="add-class" className="grid scroll-mt-6 gap-4 lg:grid-cols-2">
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

            </div>
          </div>
        ) : null}
    </>
  );
}
