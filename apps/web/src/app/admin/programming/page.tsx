import Link from "next/link";
import { Icon } from "@/components/icons";
import { Card, Empty, LinkButton, PageHeader, TrackChip, cx } from "@/components/ui";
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
      .select("id, title, status, publish_at, scheduled_date, track_id, workout_items(id, title, prescription, position)")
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
        title={`Week of ${formatDate(monday, { month: "long", day: "numeric" })}`}
        description="What athletes see each day. Open a workout to change it, or press + to write one."
        actions={
          <>
            <LinkButton href={`/admin/programming?week=${addDays(monday, -7)}`} aria-label="Previous week" className="px-3"><Icon name="chevronLeft" size={18} /></LinkButton>
            <LinkButton href="/admin/programming">This week</LinkButton>
            <LinkButton href={`/admin/programming?week=${addDays(monday, 7)}`} aria-label="Next week" className="px-3"><Icon name="chevronRight" size={18} /></LinkButton>
            <LinkButton href={`/admin/programming/workouts/new?date=${today}`} variant="primary"><Icon name="plus" size={18} />New workout</LinkButton>
          </>
        }
      />

      {/* Track rows × day columns on a wide screen; one day under another on a phone. */}
      <div className="overflow-x-auto pb-2">
        <div className="max-lg:flex max-lg:flex-col lg:grid lg:min-w-[1060px] lg:grid-cols-[92px_repeat(7,minmax(0,1fr))] lg:gap-x-2 lg:gap-y-3">
          {rows.map((track, row) => (
            <div key={track.id ?? "other"} className="hidden pt-3 lg:col-start-1 lg:row-(--row) lg:block" style={{ "--row": row + 2 } as React.CSSProperties}><TrackChip name={track.name} color={track.color} /></div>
          ))}
          {days.map((day, column) => {
            const [weekday, date] = [formatDate(day, { weekday: "short" }), formatDate(day, { day: "numeric" })];
            return (
              <section key={day} aria-label={formatDate(day, { weekday: "long", month: "long", day: "numeric" })} className={cx("max-lg:mb-6 lg:contents", day < today && "max-lg:order-last")} style={{ "--col": column + 2 } as React.CSSProperties}>
                <div className={cx("flex items-baseline gap-2 max-lg:mb-2 lg:col-(--col) lg:row-start-1 lg:border-b-2 lg:px-1 lg:pb-2", day === today ? "lg:border-accent" : "lg:border-line")}>
                  <span className={cx("num text-[24px] font-bold leading-none", day < today && "text-muted")}>{date}</span>
                  <span className={cx("text-[13px]", day === today ? "font-semibold text-accent-hi" : "text-muted")}>{day === today ? "Today" : weekday}</span>
                </div>
                {rows.map((track, row) => {
                  const list = (workouts ?? []).filter((w) => w.scheduled_date === day && (known.has(w.track_id) ? w.track_id : null) === track.id);
                  return (
                    <div key={track.id ?? "other"} className="flex min-w-0 flex-col gap-1.5 max-lg:mb-2 lg:col-(--col) lg:row-(--row) lg:min-h-36" style={{ "--row": row + 2 } as React.CSSProperties}>
                      {list.map((w) => {
                        const state = publishState(w);
                        const blocks = w.workout_items.slice().sort((a, b) => a.position - b.position);
                        return (
                          <Link
                            key={w.id}
                            href={`/admin/programming/workouts/${w.id}`}
                            className={cx("group flex flex-1 flex-col rounded-field p-3 transition-colors", state === "draft" ? "shadow-[inset_0_0_0_1px_var(--color-high)] hover:bg-surface" : "bg-surface hover:bg-raised")}
                          >
                            <span className="mb-2 lg:hidden"><TrackChip name={track.name} color={track.color} /></span>
                            <span className="text-[15px] font-semibold leading-tight">{w.title}</span>
                            <span className="mt-2 space-y-1.5 text-[13px] leading-[17px]">
                              {blocks.slice(0, 3).map((block) => (
                                <span key={block.id} className="block">
                                  <span className="block truncate text-ink/85">{block.title}</span>
                                  <span className="num block truncate text-muted">{block.prescription?.split("\n").find((line) => line.trim())}</span>
                                </span>
                              ))}
                              {blocks.length > 3 ? <span className="block text-faint">+{blocks.length - 3} more</span> : null}
                              {blocks.length === 0 ? <span className="block text-warn">No blocks yet</span> : null}
                            </span>
                            <span className={cx("mt-auto flex items-center gap-1.5 pt-3 text-xs", state === "live" ? "text-faint" : state === "scheduled" ? "text-ink/85" : "font-semibold text-warn")}>
                              {state === "live" ? <Icon name="check" size={13} className="text-good" /> : state === "scheduled" ? <Icon name="clock" size={13} className="text-accent-hi" /> : null}
                              {state === "live" ? "Published" : state === "scheduled" ? `Scheduled, ${formatDateTime(w.publish_at, gym.timezone, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "Draft"}
                            </span>
                          </Link>
                        );
                      })}
                      <Link
                        href={`/admin/programming/workouts/new?date=${day}${track.id ? `&track=${track.id}` : ""}`}
                        aria-label={`Add ${track.name} workout for ${formatDate(day)}`}
                        className={cx("flex items-center justify-center gap-2 rounded-field text-[13px] text-faint transition-colors hover:bg-fill-soft hover:text-ink", list.length ? "h-7 max-lg:hidden" : "h-12 shadow-[inset_0_0_0_1px_var(--color-line)] lg:h-auto lg:flex-1")}
                      >
                        <Icon name="plus" size={16} />
                        <span className="lg:sr-only">{track.name}</span>
                      </Link>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>

      <Card title="Templates" className="mt-6" actions={<LinkButton small href="/admin/programming/workouts/new?template=1">New template</LinkButton>}>
        {templates?.length ? (
          <ul className="divide-y divide-line">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <span className="inline-flex items-center gap-3"><TrackChip name={t.tracks?.name} color={t.tracks?.color} /><span className="font-semibold">{t.title}</span></span>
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
