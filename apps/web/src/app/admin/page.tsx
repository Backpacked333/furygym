import Link from "next/link";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/photo";
import { Avatar, Badge, CapacityBar, Card, Empty, LinkButton, PageHeader, PublishMark, SeatTicks, Stat, Stats, TrackBar, TrackDot, cx } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, formatDateTime, formatTime, todayInZone, zonedToUtc } from "@/lib/format";
import { photoFor } from "@/lib/photos";
import { publishState } from "@/lib/workouts";
import { ClassClock } from "./countdown";
import { NeedsAttention, SetupChecklist } from "./attention";

export const metadata = { title: "Dashboard" };

function summarise(e: { load: number | null; load_unit: string; reps: number | null; time_seconds: number | null; distance_m: number | null }) {
  if (e.load != null) return `${e.load} ${e.load_unit}${e.reps != null ? ` × ${e.reps}` : ""}`;
  if (e.time_seconds != null) return `${Math.floor(e.time_seconds / 60)}:${String(Math.round(e.time_seconds % 60)).padStart(2, "0")}`;
  if (e.distance_m != null) return `${e.distance_m} m`;
  if (e.reps != null) return `${e.reps} reps`;
  return "";
}

export default async function Dashboard({ searchParams }: PageProps<"/admin">) {
  const { supabase, gym, profile, isAdmin } = await requireStaff();
  const { denied } = await searchParams;
  const today = todayInZone(gym.timezone);
  const dayStart = zonedToUtc(today, "00:00", gym.timezone).toISOString();
  const dayEnd = zonedToUtc(addDays(today, 1), "00:00", gym.timezone).toISOString();
  const now = new Date();

  const [sessions, logs, enrollments, queue] = await Promise.all([
    supabase.from("class_session_overview").select("*").gte("starts_at", dayStart).lt("starts_at", dayEnd).order("starts_at"),
    supabase
      .from("workout_logs")
      .select("id, user_id, performed_on, notes, created_at, profiles(full_name), workouts(title), workout_log_entries(load, load_unit, reps, time_seconds, distance_m, is_pr, set_index, workout_items(title)), coach_feedback(id)")
      .gte("performed_on", addDays(today, -7))
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("enrollments").select("id, start_date, program_id, programs(program_workouts(week, day)), workout_logs(id)").eq("status", "active").gte("expires_at", today),
    supabase
      .from("workouts")
      .select("id, title, status, publish_at, scheduled_date, track_id, tracks(name, color), workout_items(id, title, prescription, position, metrics)")
      .eq("is_template", false)
      .gte("scheduled_date", today)
      .lte("scheduled_date", addDays(today, 3))
      .order("scheduled_date"),
  ]);

  const classes = sessions.data ?? [];
  // The class on the floor now, or the next one today.
  const upNext = classes.find((s) => s.status !== "cancelled" && new Date(s.ends_at!).getTime() > now.getTime());
  const itsWorkout = upNext ? (queue.data ?? []).find((w) => w.scheduled_date === today && w.track_id === upNext.track_id && publishState(w, now) === "live") : undefined;
  const booked = classes.reduce((n, s) => n + (s.booked_count ?? 0), 0);
  const checkedIn = classes.reduce((n, s) => n + (s.checked_in_count ?? 0), 0);
  const toReview = (logs.data ?? []).filter((l) => l.coach_feedback.length === 0);
  const newPRs = toReview.filter((l) => l.workout_log_entries.some((e) => e.is_pr)).length;

  // An online athlete is "behind" when three or more of their due sessions are not logged.
  const behind = (enrollments.data ?? []).filter((e) => {
    const start = new Date(`${e.start_date}T00:00:00Z`).getTime();
    const due = (e.programs?.program_workouts ?? []).filter((pw) => start + ((pw.week - 1) * 7 + (pw.day - 1)) * 86_400_000 < new Date(`${today}T00:00:00Z`).getTime()).length;
    return due - e.workout_logs.length >= 3;
  }).length;

  const scheduled = (queue.data ?? []).filter((w) => publishState(w, now) === "scheduled").sort((a, b) => (a.publish_at ?? "").localeCompare(b.publish_at ?? ""));
  const next = scheduled[0];
  const firstName = profile?.full_name?.split(" ")[0];
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: gym.timezone, hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader
        eyebrow={formatDate(today, { weekday: "long", month: "short", day: "numeric" })}
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        actions={<LinkButton href={`/admin/programming/workouts/new?date=${today}`} variant={upNext ? "secondary" : "primary"}><Icon name="plus" size={18} />New workout</LinkButton>}
      />
      {denied ? <p className="mb-4 rounded-field bg-warn/15 px-4 py-3 text-sm text-warn">That area is limited to admins and owners.</p> : null}

      {isAdmin ? <SetupChecklist supabase={supabase} /> : null}

      {upNext ? (
        <section aria-label="Up next" className="plane relative isolate mb-4 overflow-hidden rounded-card">
          <Photo name={photoFor(upNext.title ?? "", upNext.track_name)} sizes="(min-width: 768px) 60vw, 100vw" priority className="-z-20 object-[50%_35%] opacity-90 lg:max-w-[62%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-surface via-surface/55 to-transparent lg:bg-[linear-gradient(to_right,var(--color-surface)_4%,color-mix(in_srgb,var(--color-surface)_45%,transparent)_45%,var(--color-surface)_62%)]" />
          <div className="grid lg:grid-cols-[1.25fr_1fr]">
            <div className="flex flex-col justify-end p-5 md:p-7">
              <ClassClock startsAt={upNext.starts_at!} endsAt={upNext.ends_at!} servedAt={now.getTime()} />
              <h2 className="display mt-3 text-balance text-[clamp(36px,4.4vw,60px)] uppercase leading-[0.92]">
                <Link href={`/admin/schedule/sessions/${upNext.id}`} className="hover:text-white/80">{upNext.title}</Link>
              </h2>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-white/85">
                <span className="tabular-nums">{formatTime(upNext.starts_at!, gym.timezone)}</span>
                <span className="inline-flex items-center gap-2"><TrackDot color={upNext.track_color} />{upNext.track_name ?? "No track"}</span>
                <span>{upNext.coach_name ? `Coach ${upNext.coach_name}` : <span className="text-warn">No coach assigned</span>}</span>
              </p>
              <SeatTicks booked={upNext.booked_count ?? 0} capacity={upNext.capacity ?? 0} checkedIn={upNext.checked_in_count ?? 0} className="mt-6 [--tick-gap:5px] [--tick-height:30px] [--tick-width:9px] max-sm:[--tick-gap:3px] max-sm:[--tick-width:7px]" />
              <p className="mt-3 text-[15px]">
                <span className="font-semibold text-good">{upNext.checked_in_count ?? 0} here</span>
                <span className="text-muted"> · {Math.max(0, (upNext.booked_count ?? 0) - (upNext.checked_in_count ?? 0))} still to come · </span>
                {(upNext.booked_count ?? 0) >= (upNext.capacity ?? 0)
                  ? <span className="text-warn">full{upNext.waitlist_count ? `, ${upNext.waitlist_count} waiting` : ""}</span>
                  : <span className="text-muted">{(upNext.capacity ?? 0) - (upNext.booked_count ?? 0)} open</span>}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <LinkButton href="/admin/checkin" variant="primary"><Icon name="qr" size={18} />Check people in</LinkButton>
                <LinkButton href={`/admin/schedule/sessions/${upNext.id}`}>Open roster</LinkButton>
              </div>
            </div>
            <div className="border-t border-line bg-surface p-5 md:p-7 lg:border-l lg:border-t-0">
              {itsWorkout ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[17px] font-semibold">{itsWorkout.title}</h3>
                    <Link href={`/admin/programming/workouts/${itsWorkout.id}`} className="text-sm text-muted hover:text-ink">Edit</Link>
                  </div>
                  <ol className="mt-3 divide-y divide-line">
                    {itsWorkout.workout_items.slice().sort((a, b) => a.position - b.position).slice(0, 5).map((item, i) => (
                      <li key={item.id} className="flex gap-4 py-3">
                        <span className="display w-5 shrink-0 text-[22px] text-faint" aria-hidden>{String.fromCharCode(65 + i)}</span>
                        <span className="min-w-0">
                          <span className="block font-semibold leading-snug">{item.title}</span>
                          {item.prescription ? <span className="line-clamp-2 whitespace-pre-line text-sm text-muted">{item.prescription}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <div className="flex h-full flex-col items-start justify-center gap-3">
                  <p className="text-[17px] font-semibold">No workout published for this class</p>
                  <p className="text-sm text-muted">Athletes and the gym TV have nothing to follow yet.</p>
                  <LinkButton href={`/admin/programming/workouts/new?date=${today}${upNext.track_id ? `&track=${upNext.track_id}` : ""}`}>Write one</LinkButton>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <Stats className="grid-cols-2 xl:grid-cols-4">
        <Stat label="Checked in today" value={checkedIn} hint={`${booked} booked across ${classes.length} ${classes.length === 1 ? "class" : "classes"}`} />
        <Stat label="Logs to review" value={toReview.length} hint={newPRs ? `${newPRs} with new PRs` : "Last 7 days"} />
        <Stat label="Online athletes behind" value={behind} tone={behind ? "warn" : undefined} hint="Missed 3+ sessions" />
        <Stat
          label="Next publish"
          value={next?.publish_at ? formatTime(next.publish_at, gym.timezone) : "—"}
          hint={next ? `${next.tracks?.name ?? ""} · ${next.title}` : "Nothing scheduled"}
        />
      </Stats>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <NeedsAttention supabase={supabase} gym={gym} />

          <Card title="Needs review" actions={<span className="text-muted">{toReview.length} {toReview.length === 1 ? "log" : "logs"}</span>}>
            {toReview.length ? (
              <ul className="-my-3 divide-y divide-line">
                {toReview.slice(0, 6).map((log) => {
                  const top = log.workout_log_entries.slice().sort((a, b) => Number(b.is_pr) - Number(a.is_pr) || a.set_index - b.set_index)[0];
                  return (
                    <li key={log.id} className="flex items-center gap-3 py-3">
                      <Avatar name={log.profiles?.full_name} size={38} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold leading-tight">
                          {log.profiles?.full_name}
                          {log.workout_log_entries.some((e) => e.is_pr) ? <Badge tone="gold"><Icon name="trophy" size={12} />PR</Badge> : null}
                        </p>
                        <p className="mt-0.5 text-[13px] text-muted">{top ? top.workout_items?.title ?? log.workouts?.title : log.workouts?.title}{log.notes ? <span className="text-ink/85"> “{log.notes}”</span> : null}</p>
                      </div>
                      {top ? <span className="figure shrink-0 text-[17px] max-sm:hidden">{summarise(top)}</span> : null}
                      <LinkButton small href={`/admin/members/${log.user_id}`} aria-label={`Reply to ${log.profiles?.full_name ?? "this athlete"}`}>Reply</LinkButton>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>{logs.data?.length ? "Every recent log has feedback." : "No workouts logged in the last 7 days."}</Empty>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Today’s classes" actions={<LinkButton small href="/admin/schedule">Schedule</LinkButton>}>
            {classes.length ? (
              <ul className="-mx-2 -my-2">
                {classes.map((s) => {
                  const over = new Date(s.ends_at!).getTime() <= now.getTime();
                  return (
                    <li key={s.id}>
                      <Link href={`/admin/schedule/sessions/${s.id}`} className={cx("flex items-center gap-4 rounded-field px-2 py-2.5 transition-colors hover:bg-fill-soft", s.id === upNext?.id && "bg-fill-soft", (over || s.status === "cancelled") && "opacity-55")}>
                        <span className="figure w-12 shrink-0 text-right text-[19px]">{formatTime(s.starts_at!, gym.timezone).replace(/ [AP]M/, "")}</span>
                        <TrackBar color={s.track_color} />
                        <span className="min-w-0 flex-1"><span className="block truncate font-semibold leading-tight">{s.title}</span><span className="text-[13px] text-muted">{s.status === "cancelled" ? "Cancelled" : s.coach_name ?? "No coach"}</span></span>
                        <CapacityBar booked={s.booked_count ?? 0} capacity={s.capacity ?? 0} checkedIn={s.checked_in_count ?? 0} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>No classes scheduled today.</Empty>
            )}
          </Card>

          <Card title="Publish queue" actions={<LinkButton small href="/admin/programming">Programming</LinkButton>}>
            {queue.data?.length ? (
              <ul className="-mx-2 -my-2">
                {queue.data.slice(0, 7).map((w) => {
                  const state = publishState(w, now);
                  const missing = state !== "live" && w.workout_items.every((i) => i.metrics.length === 0);
                  return (
                    <li key={w.id}>
                      <Link href={`/admin/programming/workouts/${w.id}`} className="flex items-center gap-4 rounded-field px-2 py-2.5 transition-colors hover:bg-fill-soft">
                        <span className="w-12 shrink-0 text-right text-[13px] text-muted">{w.scheduled_date === today ? "Today" : w.scheduled_date ? formatDate(w.scheduled_date, { weekday: "short" }) : ""}</span>
                        <TrackBar color={w.tracks?.color} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold leading-tight">{w.title}</span>
                          <span className={missing ? "text-[13px] text-warn" : "text-[13px] text-muted"}>
                            {missing ? "Missing logging fields" : state === "scheduled" ? `Publishes ${formatDateTime(w.publish_at, gym.timezone).replace(/, \d{4}/, "")}` : state === "live" ? w.tracks?.name ?? "No track" : "Not scheduled yet"}
                          </span>
                        </span>
                        <PublishMark state={state} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>Nothing programmed for the next few days.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
