import Link from "next/link";
import { Icon } from "@/components/icons";
import { Avatar, Badge, Card, Empty, LinkButton, PageHeader, Stat, Stats, TrackChip, cx } from "@/components/ui";
import { aiReady } from "@/lib/ai/client";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, formatDateTime, formatTime, todayInZone, zonedToUtc } from "@/lib/format";
import { publishState } from "@/lib/workouts";
import { NeedsAttention, SetupChecklist } from "./attention";
import { DayRail, FloorNow } from "./floor";
import { FeedbackForm } from "./members/[id]/feedback-form";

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

  const [sessions, coming, logs, enrollments, queue] = await Promise.all([
    supabase.from("class_session_overview").select("*").gte("starts_at", dayStart).lt("starts_at", dayEnd).order("starts_at"),
    // Once today is over, the page looks ahead to the next class instead of showing an empty floor.
    supabase.from("class_session_overview").select("*").eq("status", "scheduled").gt("starts_at", now.toISOString()).order("starts_at").limit(1),
    supabase
      .from("workout_logs")
      .select("id, user_id, performed_on, notes, created_at, profiles(full_name), workouts(title), workout_log_entries(load, load_unit, reps, time_seconds, distance_m, is_pr, set_index, workout_items(title)), coach_feedback(id)")
      .gte("performed_on", addDays(today, -7))
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("enrollments").select("id, start_date, program_id, programs(program_workouts(week, day)), workout_logs(id)").eq("status", "active").gte("expires_at", today),
    supabase
      .from("workouts")
      .select("id, title, status, publish_at, scheduled_date, tracks(name, color), workout_items(metrics)")
      .eq("is_template", false)
      .gte("scheduled_date", today)
      .lte("scheduled_date", addDays(today, 3))
      .order("scheduled_date"),
  ]);

  const classes = sessions.data ?? [];
  const booked = classes.reduce((n, s) => n + (s.booked_count ?? 0), 0);
  const checkedIn = classes.reduce((n, s) => n + (s.checked_in_count ?? 0), 0);
  const toReview = (logs.data ?? []).filter((l) => l.coach_feedback.length === 0);
  const floor = classes.find((s) => s.status === "scheduled" && new Date(s.starts_at!) <= now && new Date(s.ends_at!) > now) ?? coming.data?.[0];
  const canDraft = aiReady() && gym.ai_replies;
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
        eyebrow={formatDate(today, { weekday: "long", month: "long", day: "numeric" })}
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        actions={<LinkButton href={`/admin/programming/workouts/new?date=${today}`} variant="primary"><Icon name="plus" size={18} />New workout</LinkButton>}
      />
      {denied ? <p role="alert" className="mb-4 rounded-field bg-warn/15 px-4 py-3 text-sm text-warn">That area is limited to admins and owners.</p> : null}

      {isAdmin ? <SetupChecklist supabase={supabase} /> : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(340px,1fr)]">
        {floor ? <FloorNow session={floor} now={now} supabase={supabase} gym={gym} /> : (
          <Card className="grid place-items-center"><Empty>No classes are coming up. <Link href="/admin/schedule" className="font-semibold text-ink underline">Open the schedule</Link> to add some.</Empty></Card>
        )}
        <Card title="Today’s classes" actions={<LinkButton small variant="ghost" href="/admin/schedule">Full schedule</LinkButton>}>
          {classes.length ? <DayRail sessions={classes} now={now} zone={gym.timezone} /> : <Empty>No classes scheduled today.</Empty>}
        </Card>
      </div>

      <Stats className="mt-4 grid-cols-2 lg:grid-cols-4">
        <Stat label="Checked in today" value={checkedIn} hint={`${booked} booked across ${classes.length} ${classes.length === 1 ? "class" : "classes"}`} />
        <Stat label="Logs to review" value={toReview.length} hint={newPRs ? `${newPRs} with new records` : "Last 7 days"} />
        <Stat label="Online athletes behind" value={behind} tone={behind ? "warn" : undefined} hint="Missed 3 or more sessions" />
        <Stat
          label="Next publish"
          value={next?.publish_at ? formatTime(next.publish_at, gym.timezone) : "None"}
          hint={next ? `${next.tracks?.name ? `${next.tracks.name}, ` : ""}${next.title}` : "Nothing is scheduled"}
        />
      </Stats>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(340px,1fr)]">
        <Card title="Waiting for your reply" actions={<span className="num text-[15px] font-semibold text-muted">{toReview.length}</span>}>
          {toReview.length ? (
            <ul className="-my-5 divide-y divide-line">
              {toReview.slice(0, 6).map((log) => {
                const best = log.workout_log_entries.slice().sort((a, b) => Number(b.is_pr) - Number(a.is_pr) || a.set_index - b.set_index)[0];
                const pr = log.workout_log_entries.some((e) => e.is_pr);
                return (
                  <li key={log.id} className="flex gap-3.5 py-5" data-testid="review">
                    <Link href={`/admin/members/${log.user_id}`} tabIndex={-1} aria-hidden className="shrink-0"><Avatar name={log.profiles?.full_name} size={40} /></Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <Link href={`/admin/members/${log.user_id}`} className="font-semibold hover:underline">{log.profiles?.full_name}</Link>
                        <span className="text-[13px] text-muted">{log.workouts?.title}, {log.performed_on === today ? "today" : formatDate(log.performed_on, { weekday: "short", month: "short", day: "numeric" })}</span>
                      </div>
                      {best ? (
                        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="num text-[20px] font-bold leading-tight">{summarise(best)}</span>
                          <span className="text-[14px] text-muted">{best.workout_items?.title}</span>
                          {pr ? <Badge tone="gold"><Icon name="trophy" size={12} />New record</Badge> : null}
                        </p>
                      ) : null}
                      {log.notes ? <p className="mt-1.5 text-pretty text-[14px] text-ink/85">“{log.notes}”</p> : null}
                      <FeedbackForm logId={log.id} userId={log.user_id} canDraft={canDraft} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>{logs.data?.length ? "Every recent session has a reply." : "No workouts logged in the last 7 days."}</Empty>
          )}
          {toReview.length > 6 ? <p className="mt-8 border-t border-line pt-4 text-[13px] text-muted">{toReview.length - 6} more will move up as you reply.</p> : null}
        </Card>

        <div className="space-y-4">
          <NeedsAttention supabase={supabase} gym={gym} />

          <Card title="Coming up" actions={<LinkButton small variant="ghost" href="/admin/programming">Whole week</LinkButton>}>
            {queue.data?.length ? (
              <ul className="-my-3 divide-y divide-line">
                {queue.data.slice(0, 6).map((w) => {
                  const state = publishState(w, now);
                  const missing = state !== "live" && w.workout_items.every((i) => i.metrics.length === 0);
                  return (
                    <li key={w.id}>
                      <Link href={`/admin/programming/workouts/${w.id}`} className="group block py-3">
                        <span className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate font-semibold group-hover:underline">{w.title}</span>
                          <TrackChip name={w.tracks?.name} color={w.tracks?.color} />
                        </span>
                        <span className={cx("mt-0.5 block text-[13px]", missing || state === "draft" ? "text-warn" : "text-muted")}>
                          {w.scheduled_date === today ? "Today" : w.scheduled_date ? formatDate(w.scheduled_date, { weekday: "long" }) : ""}
                          {missing ? ", nothing for athletes to log yet" : state === "scheduled" ? `, publishes ${formatDateTime(w.publish_at, gym.timezone, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : state === "live" ? ", published" : ", still a draft"}
                        </span>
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
