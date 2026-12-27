import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Badge, Card, Empty, Field, Input, LinkButton, Select, TrackBar, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Seats, SeatRow } from "@/components/seats";
import { FindRow } from "@/components/find-row";
import { requireStaff } from "@/lib/auth";
import { addDays, dateInZone, formatDate, formatTime, zonedToUtc } from "@/lib/format";
import { pushReady } from "@/lib/push/apns";
import { setAttendance, staffBook, staffCancelBooking, updateSession } from "../../actions";

export const metadata = { title: "Class roster" };

export default async function SessionPage({ params }: PageProps<"/admin/schedule/sessions/[id]">) {
  const { supabase, gym, isAdmin } = await requireStaff();
  const { id } = await params;

  const { data: session } = await supabase.from("class_session_overview").select("*").eq("id", id).maybeSingle();
  if (!session) notFound();
  const day = dateInZone(new Date(session.starts_at!), gym.timezone);
  const dayStart = zonedToUtc(day, "00:00", gym.timezone).toISOString();
  const dayEnd = zonedToUtc(addDays(day, 1), "00:00", gym.timezone).toISOString();

  const [{ data: bookings }, { data: members }, { data: staff }, { data: siblings }] = await Promise.all([
    supabase.from("bookings").select("*, profiles!bookings_user_id_fkey(full_name, email)").eq("session_id", id).order("booked_at"),
    supabase.from("gym_members").select("user_id, profiles(full_name, email)").eq("status", "active"),
    supabase.from("staff_directory").select("user_id, full_name"),
    supabase.from("class_session_overview").select("id, title, starts_at, coach_name, track_color, booked_count, capacity").gte("starts_at", dayStart).lt("starts_at", dayEnd).order("starts_at"),
  ]);
  const live = (bookings ?? []).filter((b) => b.status !== "cancelled");
  const roster = live.filter((b) => b.status !== "waitlisted");
  const waitlist = live.filter((b) => b.status === "waitlisted");
  const lateCancels = (bookings ?? []).filter((b) => b.status === "cancelled" && b.late_cancel);
  // Athletes who held a place or a waitlist spot when the gym cancelled the class.
  const seen = new Set<string>();
  const toTell = session.status === "cancelled" ? (bookings ?? []).filter((b) => b.class_cancelled && !seen.has(b.user_id) && Boolean(seen.add(b.user_id))) : [];
  const emails = [...new Set(toTell.map((b) => b.profiles?.email).filter((e): e is string => Boolean(e)))];
  const classLabel = `${session.title} on ${formatDate(day, { weekday: "long", month: "short", day: "numeric" })} at ${formatTime(session.starts_at!, gym.timezone)}`;
  const mailto = `mailto:?bcc=${emails.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(`${session.title} is cancelled`)}&body=${encodeURIComponent(`Hi,\n\n${classLabel} has been cancelled. Your place has been released and any class credit you used has been returned.\n\nYou can book another class in the app.\n\n${gym.name}`)}`;
  const bookedIds = new Set(live.map((b) => b.user_id));

  // What each athlete is booked on, and whether this is their first class.
  const ids = [...new Set([...roster, ...lateCancels].map((b) => b.user_id))];
  const [{ data: memberships }, { data: history }] = await Promise.all([
    ids.length ? supabase.from("memberships").select("user_id, status, credits_remaining, membership_plans(name)").in("user_id", ids).in("status", ["active", "past_due"]) : Promise.resolve({ data: [] as never[] }),
    ids.length ? supabase.from("bookings").select("user_id").in("user_id", ids).eq("status", "attended") : Promise.resolve({ data: [] as never[] }),
  ]);
  const attended = new Set((history ?? []).map((h) => h.user_id));
  const membershipOf = (userId: string) => {
    const m = (memberships ?? []).find((x) => x.user_id === userId);
    if (!m) return "No membership · walk-in";
    return `${m.membership_plans?.name}${m.credits_remaining != null ? ` · ${m.credits_remaining} left` : ""}${m.status === "past_due" ? " · past due" : ""}`;
  };
  const [time, half] = formatTime(session.starts_at!, gym.timezone).split(" ");
  const capacity = session.capacity ?? 0, booked = session.booked_count ?? 0, here = session.checked_in_count ?? 0;
  const inProgress = new Date(session.starts_at!) <= new Date() && new Date(session.ends_at!) > new Date();
  const minutes = Math.round((new Date(session.starts_at!).getTime() - new Date().getTime()) / 60_000);

  return (
    <>
      <header className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="flex items-center gap-2 text-[13px] text-muted"><Link href="/admin/schedule" className="hover:text-ink hover:underline">Class schedule</Link><Icon name="chevronRight" size={13} />{formatDate(day, { weekday: "long", month: "long", day: "numeric" })}</p>
          <LinkButton href="/admin/checkin" variant="primary"><Icon name="qr" size={18} />Scan check-ins</LinkButton>
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-2">
          <p className="num text-[64px] font-bold leading-[0.85] sm:text-[76px]">{time}<span className="ml-1 text-[22px] font-semibold text-muted">{half}</span></p>
          <div className="min-w-0">
            <h1 className="wide text-[26px] font-bold leading-tight sm:text-[30px]">{session.title}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[15px] text-muted">
              {session.coach_name ? `Coach ${session.coach_name}` : "No coach assigned"}
              {session.status === "cancelled" ? <Badge tone="bad">Cancelled</Badge> : <span className={cx("flex items-center gap-2", inProgress && "font-semibold text-ink")}>{inProgress ? <span className="live-dot" /> : null}{minutes > 0 ? `Starts in ${minutes >= 60 * 36 ? `${Math.round(minutes / 1440)} days` : minutes >= 90 ? `${Math.round(minutes / 60)} hr` : `${minutes} min`}` : inProgress ? "In progress" : "Finished"}</span>}
            </p>
          </div>
        </div>
        <div className="mt-6 max-w-3xl">
          <Seats capacity={capacity} booked={booked} here={here} height={34} />
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-muted">
            <span className="text-good"><b className="num text-[17px]">{here}</b> checked in</span>
            <span><b className="num text-[17px] text-ink">{booked}</b> booked</span>
            <span><b className="num text-[17px] text-ink">{Math.max(0, capacity - booked)}</b> open</span>
            {waitlist.length ? <span className="text-warn"><b className="num text-[17px]">{waitlist.length}</b> waiting</span> : null}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {toTell.length ? (
            <Card title={`Tell ${toTell.length} ${toTell.length === 1 ? "athlete" : "athletes"} this class is cancelled`} actions={emails.length ? <LinkButton small variant="primary" href={mailto}>Email all</LinkButton> : null}>
              <p className="mb-3 text-[13px] text-muted">The app shows each of them a notice on their Today screen{pushReady() ? " and notifies those who allow it, though they may not see it in time" : ""}. Nothing is emailed automatically: “Email all” opens your own email with everyone in Bcc.</p>
              <ul className="divide-y divide-line" data-testid="cancelled-athletes">
                {toTell.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <Link href={`/admin/members/${b.user_id}`} className="font-medium hover:underline">{b.profiles?.full_name || "(no name)"}</Link>
                    {b.profiles?.email ? <a href={`mailto:${b.profiles.email}`} className="text-muted hover:underline">{b.profiles.email}</a> : <span className="text-faint">No email</span>}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card title="Roster" actions={roster.length > 1 ? <FindRow rows="li[data-name]" label="Find athlete" /> : null}>
            {roster.length || lateCancels.length ? (
              <ul className="-my-3 divide-y divide-line">
                {roster.map((b) => {
                  const name = b.profiles?.full_name || b.profiles?.email;
                  const isHere = b.status === "attended";
                  return (
                    <li key={b.id} data-testid="roster-row" data-name={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <Link href={`/admin/members/${b.user_id}`} className="group flex min-w-0 flex-1 basis-56 items-center gap-3.5">
                        <span className="relative">
                          <Avatar name={name} size={42} />
                          {isHere ? <span className="absolute -bottom-1 -right-1 flex size-[18px] items-center justify-center rounded-full bg-good text-black ring-2 ring-surface"><Icon name="check" size={11} /></span> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-2 text-[16px] font-semibold leading-tight group-hover:underline">{name}{!attended.has(b.user_id) && !isHere ? <Badge tone="indigo">First class</Badge> : null}</span>
                          <span className="block text-[13px] text-muted">{membershipOf(b.user_id)}{b.credit_used ? ", class credit" : ""}</span>
                        </span>
                      </Link>
                      <span className="ml-auto flex items-center gap-1">
                        {b.status === "booked" ? <span className="sr-only">booked</span> : null}
                        {b.status === "no_show" ? <Badge tone="bad">no show</Badge> : null}
                        {isHere ? <span className="px-2 text-[14px] font-semibold text-good"><span className="sr-only">attended</span>Checked in</span> : null}
                        <ActionButton action={staffCancelBooking} fields={{ booking_id: b.id, session_id: id }} variant="ghost" confirm="Remove this athlete from the class? Any class credit is returned.">Remove</ActionButton>
                        {b.status === "booked" ? <ActionButton action={setAttendance} fields={{ booking_id: b.id, session_id: id, status: "no_show" }} variant="ghost">No-show</ActionButton> : null}
                        {b.status !== "booked" ? <ActionButton action={setAttendance} fields={{ booking_id: b.id, session_id: id, status: "booked" }} variant="ghost">Undo</ActionButton> : null}
                        {!isHere ? <ActionButton action={setAttendance} fields={{ booking_id: b.id, session_id: id, status: "attended" }} variant="good" small={false}><Icon name="check" size={17} />Check in</ActionButton> : null}
                      </span>
                    </li>
                  );
                })}
                {lateCancels.map((b) => (
                  <li key={b.id} className="flex items-center gap-3.5 py-3 opacity-70" data-name={b.profiles?.full_name || b.profiles?.email}>
                    <Avatar name={b.profiles?.full_name || b.profiles?.email} size={42} />
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{b.profiles?.full_name || b.profiles?.email}</span><span className="block text-[13px] text-muted">{membershipOf(b.user_id)}</span></span>
                    <Badge tone="warn">Late cancel</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No one is booked yet.</Empty>
            )}
          </Card>

          {isAdmin ? (
            <Card title="Class settings">
              <ActionForm action={updateSession} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-4">
                <input type="hidden" name="id" value={id} />
                <Field label="Places"><Input name="capacity" type="number" min={1} defaultValue={session.capacity ?? 16} /></Field>
                <Field label="Coach">
                  <Select name="coach_id" defaultValue={session.coach_id ?? ""}>
                    <option value="">Unassigned</option>
                    {(staff ?? []).map((c) => <option key={c.user_id} value={c.user_id!}>{c.full_name}</option>)}
                  </Select>
                </Field>
                <Field label="Note for staff"><Input name="notes" defaultValue={session.notes ?? ""} /></Field>
                <Field label="Status">
                  <Select name="status" defaultValue={session.status ?? "scheduled"}>
                    <option value="scheduled">Scheduled</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                </Field>
                <div className="sm:col-span-4"><SubmitButton variant="secondary">Save</SubmitButton></div>
              </ActionForm>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4">
            <Card title="Add walk-in">
              <ActionForm action={staffBook} className="space-y-3">
                <input type="hidden" name="session_id" value={id} />
                <Field label="Member" hint="Staff can add walk-ins who have no membership yet.">
                  <Select name="user_id" defaultValue="" required>
                    <option value="" disabled>Choose…</option>
                    {(members ?? []).filter((m) => !bookedIds.has(m.user_id)).map((m) => (
                      <option key={m.user_id} value={m.user_id}>{m.profiles?.full_name || m.profiles?.email}</option>
                    ))}
                  </Select>
                </Field>
                <SubmitButton variant="primary">Add to class</SubmitButton>
              </ActionForm>
            </Card>

            <Card title={`Waitlist (${waitlist.length})`}>
              {waitlist.length ? (
                <ol className="space-y-2">
                  {waitlist.map((b, i) => (
                    <li key={b.id} className="flex items-center justify-between gap-2">
                      <span><span className="mr-2 text-muted">{i + 1}.</span>{b.profiles?.full_name || b.profiles?.email}</span>
                      <ActionButton action={staffCancelBooking} fields={{ booking_id: b.id, session_id: id }} variant="ghost">Remove</ActionButton>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Nobody is waiting.</p>
              )}
              <p className="mt-3 text-[13px] text-muted">The first person in line is moved into the class automatically when a place opens.</p>
            </Card>

          <Card title="Same day">
            <ul className="-mx-2">
              {(siblings ?? []).map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/schedule/sessions/${s.id}`} aria-current={s.id === id ? "page" : undefined} className={cx("flex items-stretch gap-3 rounded-control px-2 py-2.5", s.id === id ? "bg-fill" : "hover:bg-fill-soft")}>
                    <span className="num w-11 shrink-0 text-right text-[16px] font-bold">{formatTime(s.starts_at!, gym.timezone).split(" ")[0]}</span>
                    <TrackBar color={s.track_color} />
                    <span className="min-w-0 flex-1"><span className="mb-1.5 block truncate font-semibold leading-tight">{s.title}</span><SeatRow capacity={s.capacity ?? 0} booked={s.booked_count ?? 0} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </>
  );
}
