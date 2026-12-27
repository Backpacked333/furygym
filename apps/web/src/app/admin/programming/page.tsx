import Link from "next/link";
import { Icon } from "@/components/icons";
import { ScrollToToday } from "@/components/scroll-to-today";
import { Card, Empty, LinkButton, PageHeader, PublishMark, TrackBar, TrackChip } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, formatDateTime, startOfWeek, todayInZone } from "@/lib/format";
import { publishState } from "@/lib/workouts";

export const metadata = { title: "Programming" };

export default async function ProgrammingPage({ searchParams }: PageProps<"/admin/programming">) {
  const { supabase, gym } = await requireStaff();
  const params = await searchParams;
  const today = todayInZone(gym.timezone);
  const anchor = typeof params.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.week) ? params.week : today;
  const monday = startOfWeek(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const [{ data: tracks }, { data: workouts }, { data: templates }] = await Promise.all([
    supabase.from("tracks").select("*").eq("active", true).order("position"),
    supabase
      .from("workouts")
      .select("id, title, status, publish_at, scheduled_date, track_id, workout_items(id, title, position)")
      .gte("scheduled_date", days[0])
      .lte("scheduled_date", days[6])
      .eq("is_template", false)
      .order("created_at"),
    supabase.from("workouts").select("id, title, track_id, tracks(name, color)").eq("is_template", true).order("title"),
  ]);
  // A workout saved without a track, or on one that was since retired, gets a row of its own. Otherwise
  // it would be live for athletes and nowhere to be found here.
  const facilityTracks: { id: string | null; name: string; color: string | null }[] = (tracks ?? []).filter((t) => t.kind === "facility");
  const known = new Set(facilityTracks.map((t) => t.id));
  const rows = (workouts ?? []).some((w) => !known.has(w.track_id)) ? [...facilityTracks, { id: null, name: "Other", color: null }] : facilityTracks;

  return (
    <>
      <PageHeader
        eyebrow="Programming"
        title={`Week of ${formatDate(monday, { month: "short", day: "numeric" })}`}
        actions={
          <>
            <LinkButton href={`/admin/programming?week=${addDays(monday, -7)}`} aria-label="Previous week"><Icon name="chevronLeft" size={18} /></LinkButton>
            <LinkButton href="/admin/programming">This week</LinkButton>
            <LinkButton href={`/admin/programming?week=${addDays(monday, 7)}`} aria-label="Next week"><Icon name="chevronRight" size={18} /></LinkButton>
            <LinkButton href={`/admin/programming/workouts/new?date=${today}`} variant="primary"><Icon name="plus" size={18} />New workout</LinkButton>
          </>
        }
      />

      {/* Track rows × day columns. Each cell is a workout card or an empty slot. */}
      <div data-week className="relative -mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
        <div className="grid min-w-[1040px] grid-cols-[repeat(7,minmax(0,1fr))] gap-x-2 gap-y-2">
          {days.map((day) => (
            <div key={day} className={`relative flex items-baseline gap-2 border-b-2 px-1 pb-2 ${day === today ? "border-accent" : "border-line"}`}>
              {day === today ? <ScrollToToday /> : null}
              <span className="figure text-[24px] leading-none">{formatDate(day, { day: "numeric" })}</span>
              <span className={`text-[13px] ${day === today ? "font-semibold text-ink" : "text-muted"}`}>{day === today ? "Today" : formatDate(day, { weekday: "short" })}</span>
            </div>
          ))}
          {rows.map((track) => (
            <div key={track.id} className="contents">
              <div className="col-span-7 pt-4 first:pt-2"><TrackChip name={track.name} color={track.color} /></div>
              {days.map((day) => {
                const list = (workouts ?? []).filter((w) => w.scheduled_date === day && (known.has(w.track_id) ? w.track_id : null) === track.id);
                return (
                  <div key={day} className={`group flex min-h-32 flex-col gap-2 rounded-field ${day < today ? "opacity-60" : ""}`}>
                    {list.map((w) => {
                      const state = publishState(w);
                      const blocks = w.workout_items.slice().sort((a, b) => a.position - b.position);
                      return (
                        <Link
                          key={w.id}
                          href={`/admin/programming/workouts/${w.id}`}
                          className="plane flex flex-1 flex-col rounded-field p-3 transition-colors hover:bg-raised"
                        >
                          <span className="text-[15px] font-semibold leading-tight">{w.title}</span>
                          <span className="mb-3 mt-1.5 space-y-0.5 text-[13px] leading-snug text-muted">
                            {blocks.slice(0, 3).map((b) => <span key={b.id} className="block truncate">{b.title}</span>)}
                            {blocks.length > 3 ? <span className="block">+{blocks.length - 3} more</span> : null}
                            {blocks.length ? null : <span className="block text-warn">No blocks yet</span>}
                          </span>
                          <span className="mt-auto">
                            <PublishMark state={state} />
                            {state === "scheduled" ? <span className="mt-1 block text-xs text-muted">{formatDateTime(w.publish_at, gym.timezone).replace(/, \d{4}/, "")}</span> : null}
                          </span>
                        </Link>
                      );
                    })}
                    <Link
                      href={`/admin/programming/workouts/new?date=${day}${track.id ? `&track=${track.id}` : ""}`}
                      aria-label={`Add ${track.name} workout for ${formatDate(day)}`}
                      className={`flex items-center justify-center rounded-field text-faint transition-colors hover:bg-fill-soft hover:text-ink ${list.length ? "h-7" : "flex-1 shadow-[inset_0_0_0_1px_var(--color-line)]"}`}
                    >
                      <Icon name="plus" size={16} />
                      <span className="sr-only">+ Add</span>
                    </Link>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <Card title="Templates" className="mt-6" actions={<LinkButton small href="/admin/programming/workouts/new?template=1">New template</LinkButton>}>
        {templates?.length ? (
          <ul className="divide-y divide-line">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <span className="flex items-center gap-3"><TrackBar color={t.tracks?.color} className="h-9" /><span><span className="block font-semibold leading-tight">{t.title}</span><span className="text-[13px] text-muted">{t.tracks?.name ?? "No track"}</span></span></span>
                <span className="flex gap-2">
                  <LinkButton small href={`/admin/programming/workouts/new?from=${t.id}&date=${today}`}>Use for a date</LinkButton>
                  <LinkButton small variant="ghost" href={`/admin/programming/workouts/${t.id}`}>Edit</LinkButton>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No templates yet. Save a workout as a template to reuse it.</Empty>
        )}
      </Card>
    </>
  );
}
