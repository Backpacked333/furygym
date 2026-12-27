import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Empty, Field, Input, LinkButton, PageHeader, Select, Stat, StatusBadge, Table, Td } from "@/components/ui";
import { aiReady } from "@/lib/ai/client";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, formatDateTime, dateInZone, groupEntries, money, titleCase, todayInZone } from "@/lib/format";
import { inUnit, liftTrends, sinceLast } from "@/lib/lifts";
import { deleteVisionData } from "../../vision/actions";
import { grantMembership, refundPayment, setRole, updateMembership } from "../actions";
import { FeedbackForm } from "./feedback-form";
import { LiftChart } from "./lift-chart";

export const metadata = { title: "Member" };

export default async function MemberPage({ params }: PageProps<"/admin/members/[id]">) {
  const { supabase, gym, isAdmin, user } = await requireStaff();
  const { id } = await params;
  const today = todayInZone(gym.timezone);
  const canDraft = aiReady() && gym.ai_replies;

  const [{ data: member }, { data: memberships }, { data: enrollments }, { data: bookings }, { data: logs }, { data: signatures }, { data: plans }, payments, { data: records }, { count: logCount }, { data: adherence }, { data: lifts }, { data: lastVisit }, { data: cameraConsents }] = await Promise.all([
    supabase.from("gym_members").select("role, status, joined_at, profiles(*)").eq("user_id", id).maybeSingle(),
    supabase.from("memberships").select("*, membership_plans(name, kind)").eq("user_id", id).order("created_at", { ascending: false }),
    supabase.from("enrollments").select("*, programs(id, name)").eq("user_id", id).order("created_at", { ascending: false }),
    supabase.from("bookings").select("id, status, late_cancel, class_sessions(id, title, starts_at)").eq("user_id", id).order("booked_at", { ascending: false }).limit(12),
    supabase
      .from("workout_logs")
      .select("id, performed_on, notes, rpe, tier, duration_seconds, workouts(title), workout_log_entries(id, workout_item_id, set_index, load, load_unit, reps, sets, time_seconds, distance_m, pace_seconds, pace_unit, splits, rpe, is_pr, exercise_id, workout_items(title, position)), coach_feedback(id, body, created_at)")
      .eq("user_id", id)
      .order("performed_on", { ascending: false })
      .limit(8),
    supabase.from("waiver_signatures").select("signed_name, signed_at, waivers(title, version)").eq("user_id", id),
    supabase.from("membership_plans").select("id, name").eq("active", true).order("position"),
    isAdmin ? supabase.from("payments").select("*").eq("user_id", id).order("paid_at", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: null }),
    supabase.from("personal_records").select("exercise_id, exercise_name, reps, load, load_unit, load_kg, performed_on").eq("user_id", id).order("exercise_name"),
    supabase.from("workout_logs").select("id", { count: "exact", head: true }).eq("user_id", id),
    supabase.rpc("athlete_adherence", { p_gym: gym.id, p_user: id }).maybeSingle(),
    // Newest first, so a long history loses its oldest sets and not this week's.
    supabase.from("workout_log_entries").select("exercise_id, load_kg, load_unit, reps, performed_on, log_id, workout_logs(created_at), exercises(name)").eq("user_id", id).is("benchmark_name", null)
      .gt("load_kg", 0).gte("performed_on", addDays(today, -365)).order("performed_on", { ascending: false }).limit(1000),
    supabase.from("bookings").select("checked_in_at, class_sessions(title, starts_at)").eq("user_id", id).eq("status", "attended").order("checked_in_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
    // Admins only, by the database's rules: a coach gets an empty list.
    supabase.from("vision_consents").select("kind, signed_name, signed_at, withdrawn_at, vision_policies(version)").eq("user_id", id).eq("gym_id", gym.id).order("signed_at", { ascending: false }),
  ]);
  if (!member?.profiles) notFound();
  const profile = member.profiles;
  // Loads are shown in the unit this athlete logs in.
  const unit = lifts?.[0]?.load_unit ?? logs?.flatMap((l) => l.workout_log_entries).find((e) => e.load != null)?.load_unit ?? "lb";
  const trends = liftTrends(lifts ?? [], unit);
  const main = trends[0];
  const best = main ? (records ?? []).filter((r) => r.exercise_id === main.id && r.load_kg).sort((a, b) => b.load_kg! - a.load_kg!)[0] : undefined;
  const waiver = signatures?.slice().sort((a, b) => b.signed_at.localeCompare(a.signed_at))[0];
  const cameras = (cameraConsents ?? []).filter((c) => !c.withdrawn_at);
  const share = adherence?.scheduled ? Math.round((adherence.completed / adherence.scheduled) * 100) : null;
  const visit = lastVisit?.class_sessions;

  return (
    <>
      <PageHeader
        eyebrow="Athletes"
        title={profile.full_name || profile.email || "Member"}
        description={[profile.email, profile.phone].filter(Boolean).join(" · ")}
        actions={
          <>
            {profile.email ? <LinkButton href={`mailto:${profile.email}`}>Email</LinkButton> : null}
            {isAdmin ? <LinkButton href="#payments">View billing</LinkButton> : null}
            <LinkButton href="/admin/members">All members</LinkButton>
            <Badge tone={member.role === "athlete" ? "neutral" : "accent"}>{titleCase(member.role)}</Badge>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-4 *:last:col-span-2 sm:grid-cols-3 sm:*:last:col-span-1">
        <Stat label="Adherence · 12 wk" value={<span data-testid="adherence">{share != null ? `${share}%` : "—"}</span>} tone="accent" hint={adherence?.scheduled ? `${adherence.completed} of ${adherence.scheduled} sessions` : "Nothing scheduled yet"} />
        <Stat
          label={best ? `${best.exercise_name}${best.reps ? ` ${best.reps}RM` : ""}` : "Personal records"}
          value={best ? `${inUnit(best.load_kg!, unit)} ${unit}` : "—"}
          hint={best?.performed_on ? `Set ${formatDate(best.performed_on, { month: "short", day: "numeric" })}` : "No lifts logged yet"}
        />
        <Stat
          label="Plan"
          value={<span className="text-[26px] leading-8">{memberships?.find((m) => ["active", "past_due", "frozen"].includes(m.status))?.membership_plans?.name ?? "None"}</span>}
          hint={enrollments?.filter((e) => e.status === "active").map((e) => `+ ${e.programs?.name}`).join(" ") || undefined}
        />
      </div>

      {/* Two columns of their own, so a tall card does not leave a gap beside it. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
        <div className="space-y-4">
          <Card title="Recent training" actions={<span className="text-[13px] text-muted"><span data-testid="workouts-logged">{logCount ?? logs?.length ?? 0}</span> logged</span>}>
            {logs?.length ? (
              <ul className="-my-4 divide-y divide-line">
                {logs.map((log) => (
                  <li key={log.id} className="py-4 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="text-[15px] font-semibold">{log.workouts?.title}</span>
                      <span className="text-xs text-muted">{formatDate(log.performed_on)}{log.tier ? ` · ${log.tier === "rx" ? "Rx" : "Scaled"}` : ""}{log.duration_seconds ? ` · ${Math.max(1, Math.round(log.duration_seconds / 60))} min` : ""}{log.rpe != null ? ` · RPE ${log.rpe}` : ""}</span>
                    </div>
                    {log.workout_log_entries.length ? (
                      <table className="mt-2 w-full text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-line text-[11px] uppercase tracking-[0.4px] text-muted">
                            <th className="w-[34%] pb-1.5 pr-3 font-semibold">Block</th><th className="pb-1.5 pr-3 font-semibold">Result</th><th className="pb-1.5 text-right font-semibold">Vs last</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {groupEntries(log.workout_log_entries).map((group) => {
                            const exercise = log.workout_log_entries.find((e) => (e.workout_item_id ?? "") === group.id && e.exercise_id && e.load != null)?.exercise_id;
                            const change = exercise ? sinceLast(lifts ?? [], exercise, log.id, unit) : null;
                            return (
                              <tr key={group.id} className="align-top">
                                <td className="py-1.5 pr-3 text-muted">{group.title}</td>
                                <td className="py-1.5 pr-3 tabular-nums">
                                  {group.lines.map((line, i) => (
                                    <span key={i} className="block">{line.sets > 1 ? <span className="text-muted">{line.sets} × </span> : null}{line.text}{line.pr ? <span className="ml-1.5 font-semibold text-gold">PR</span> : null}</span>
                                  ))}
                                </td>
                                <td className={`whitespace-nowrap py-1.5 text-right tabular-nums ${change && change > 0 ? "text-good" : "text-muted"}`}>{change == null ? "—" : change === 0 ? "Same" : `${change > 0 ? "+" : "−"}${Math.abs(change)} ${unit}`}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : null}
                    {log.notes ? <p className="mt-2 rounded-2xl bg-raised px-3.5 py-2 text-[13px] text-white/85">“{log.notes}”</p> : null}
                    {log.coach_feedback.map((f) => (
                      <p key={f.id} className="mt-2 whitespace-pre-line rounded-2xl bg-accent/10 px-3.5 py-2 text-[13px]">Coach: {f.body}</p>
                    ))}
                    <FeedbackForm logId={log.id} userId={id} canDraft={canDraft} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No workouts logged yet.</Empty>
            )}
          </Card>

          <Card title="Memberships">
          {memberships?.length ? (
            <ul className="space-y-3">
              {memberships.map((m) => (
                <li key={m.id} className="rounded-2xl bg-raised p-3.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{m.membership_plans?.name}</span>
                    <span className="flex items-center gap-2"><Badge>{m.source}</Badge><StatusBadge status={m.status} /></span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Started {formatDateTime(m.started_at, gym.timezone)}
                    {m.current_period_end ? ` · renews ${formatDateTime(m.current_period_end, gym.timezone)}` : ""}
                    {m.ends_at ? ` · ends ${formatDateTime(m.ends_at, gym.timezone)}` : ""}
                    {m.credits_remaining != null ? ` · ${m.credits_remaining} class credits left` : ""}
                    {m.frozen_until ? ` · frozen until ${formatDate(m.frozen_until)}` : ""}
                    {m.cancel_at_period_end ? " · cancels at period end" : ""}
                  </p>
                  {isAdmin && ["active", "past_due", "frozen"].includes(m.status) ? (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      {m.status === "frozen" ? (
                        <ActionButton action={updateMembership} fields={{ id: m.id, op: "unfreeze" }}>Unfreeze</ActionButton>
                      ) : (
                        <ActionForm action={updateMembership} resetOnSuccess={false} className="flex items-end gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <input type="hidden" name="op" value="freeze" />
                          <Field label="Freeze until"><Input type="date" name="frozen_until" min={addDays(today, 7)} max={addDays(today, 92)} required className="bg-high! py-1 text-xs" /></Field>
                          <SubmitButton small variant="secondary">Freeze</SubmitButton>
                        </ActionForm>
                      )}
                      {m.stripe_subscription_id && !m.cancel_at_period_end ? (
                        <ActionButton action={updateMembership} fields={{ id: m.id, op: "cancel_at_period_end" }} confirm="Stop this membership at the end of the paid period?">Cancel at period end</ActionButton>
                      ) : null}
                      <ActionButton action={updateMembership} fields={{ id: m.id, op: "cancel_now" }} variant="danger" confirm="Cancel this membership immediately? Access ends now.">Cancel now</ActionButton>
                      {m.credits_remaining != null ? (
                        <ActionForm action={updateMembership} resetOnSuccess={false} className="flex items-end gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <input type="hidden" name="op" value="set_credits" />
                          <Field label="Credits"><Input type="number" name="credits" min={0} defaultValue={m.credits_remaining} className="w-20 bg-high! py-1 text-xs" /></Field>
                          <SubmitButton small variant="secondary">Set</SubmitButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No memberships.</Empty>
          )}
          {isAdmin ? (
            <ActionForm action={grantMembership} className="mt-4 grid items-end gap-3 border-t border-line pt-4 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
              <input type="hidden" name="user_id" value={id} />
              <Field label="Add a membership without payment">
                <Select name="plan_id" defaultValue="" required>
                  <option value="" disabled>Choose a plan…</option>
                  {(plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </Field>
              <Field label="Reason">
                <Select name="source" defaultValue="comp"><option value="comp">Complimentary</option><option value="migrated">Carried over from Wodify</option></Select>
              </Field>
              <SubmitButton variant="secondary">Add</SubmitButton>
            </ActionForm>
          ) : null}
        </Card>
        </div>

        <div className="space-y-4">
          {main ? <LiftChart lifts={trends} unit={unit} today={today} /> : null}

          <Card title="Profile">
            <dl className="-my-2.5 divide-y divide-line text-[15px] *:flex *:justify-between *:gap-4 *:py-2.5 [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-muted">
              <div><dt>Member since</dt><dd>{formatDate(dateInZone(new Date(member.joined_at), gym.timezone), { month: "short", day: "numeric", year: "numeric" })}</dd></div>
              <div><dt>Workouts logged</dt><dd className="tabular-nums">{logCount ?? 0}</dd></div>
              <div><dt>Emergency contact</dt><dd>{[profile.emergency_contact_name, profile.emergency_contact_phone].filter(Boolean).join(" · ") || "Not given"}</dd></div>
              <div><dt>Waiver</dt>{waiver ? <dd>Signed v{waiver.waivers?.version}<span className="block text-[13px] text-muted">“{waiver.signed_name}” · {formatDateTime(waiver.signed_at, gym.timezone)}</span></dd> : <dd className="text-warn">Not signed. Cannot book classes until they sign in the app.</dd>}</div>
              <div><dt>Last visit</dt><dd>{visit ? `${formatDateTime(visit.starts_at, gym.timezone)} · ${visit.title}` : "None yet"}</dd></div>
            </dl>
          </Card>

          {isAdmin && cameraConsents?.length ? (
            <Card title="Camera tracking">
              {cameras.length ? (
                <ul className="space-y-1.5 text-sm">
                  {cameras.map((c) => (
                    <li key={c.kind}>
                      {c.kind === "face" ? "Face photo" : "Followed by the cameras"}: agreed to version {c.vision_policies?.version}
                      <span className="block text-[13px] text-muted">“{c.signed_name}” · {formatDateTime(c.signed_at, gym.timezone)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Agreed before, and has since taken it back. The cameras do not follow them.</p>
              )}
              {cameras.length ? (
                <div className="mt-3">
                  <ActionButton action={deleteVisionData} fields={{ user_id: id }} variant="danger" confirm="End their agreement and delete what the cameras hold about them, including any face photo? Their training log is not touched.">
                    End and delete camera data
                  </ActionButton>
                </div>
              ) : null}
            </Card>
          ) : null}

          {isAdmin && id !== user.id ? (
            <Card title="Role">
              <ActionForm action={setRole} resetOnSuccess={false} resetKey={member.role} className="flex items-end gap-3">
                <input type="hidden" name="user_id" value={id} />
                <Field label="Access level" hint="Coaches write programming and run classes. Admins also manage members, money and settings." className="flex-1">
                  <Select name="role" defaultValue={member.role}>
                    <option value="athlete">Athlete</option>
                    <option value="coach">Coach</option>
                    <option value="admin">Admin</option>
                    <option value="owner">Owner</option>
                  </Select>
                </Field>
                <SubmitButton variant="secondary">Save</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}

          <Card title="Online programs">
            {enrollments?.length ? (
              <ul className="space-y-2 text-sm">
                {enrollments.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/admin/programs/${e.programs?.id}`} className="hover:underline">{e.programs?.name}</Link>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {formatDate(e.start_date, { month: "short", day: "numeric" })} → {e.expires_at ? formatDate(e.expires_at, { month: "short", day: "numeric" }) : "—"}
                      <StatusBadge status={e.status === "active" && e.expires_at && e.expires_at < today ? "expired" : e.status} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Not enrolled in any program. Enrol from the program page.</Empty>
            )}
          </Card>

          <Card title="Personal records">
            {records?.length ? (
              <Table head={["Exercise", "Reps", "Best", "Date"]}>
                {records.map((r, i) => (
                  <tr key={i}>
                    <Td>{r.exercise_name}</Td>
                    <Td className="tabular-nums">{r.reps ?? "—"}</Td>
                    <Td className="tabular-nums">{r.load} {r.load_unit}</Td>
                    <Td className="text-muted">{r.performed_on ? formatDate(r.performed_on) : ""}</Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>No records yet.</Empty>
            )}
          </Card>

          <Card title="Recent classes">
            {bookings?.length ? (
              <ul className="space-y-1 text-sm">
                {bookings.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2">
                    <Link href={`/admin/schedule/sessions/${b.class_sessions?.id}`} className="hover:underline">
                      {b.class_sessions?.title} <span className="text-xs text-muted">{formatDateTime(b.class_sessions?.starts_at, gym.timezone)}</span>
                    </Link>
                    <span className="flex items-center gap-1">{b.late_cancel ? <Badge tone="warn">late cancel</Badge> : null}<StatusBadge status={b.status} /></span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No bookings yet.</Empty>
            )}
          </Card>
        </div>

        {isAdmin ? (
          <Card title="Payments" id="payments" className="scroll-mt-4 xl:col-span-2">
            {payments.data?.length ? (
              <Table head={["Date", "For", "Charged", "Fee", "Refunded", "Status", ""]}>
                {payments.data.map((p) => (
                  <tr key={p.id}>
                    <Td className="whitespace-nowrap pr-3 text-muted">{formatDateTime(p.paid_at ?? p.created_at, gym.timezone)}</Td>
                    <Td>{p.description}</Td>
                    <Td className="tabular-nums">{money(p.amount_cents, p.currency)}</Td>
                    <Td className="tabular-nums text-muted">{money(p.fee_cents, p.currency)}</Td>
                    <Td className="tabular-nums text-muted">{p.refunded_cents ? money(p.refunded_cents, p.currency) : "—"}</Td>
                    <Td><StatusBadge status={p.status} />{p.failure_reason ? <span className="ml-1 text-xs text-muted">{p.failure_reason}</span> : null}</Td>
                    <Td className="text-right">
                      {p.status === "succeeded" && p.stripe_payment_intent_id ? (
                        <ActionButton action={refundPayment} fields={{ id: p.id }} variant="danger" confirm={`Refund ${money(p.amount_cents, p.currency)} to the customer?`}>Refund</ActionButton>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>No payments recorded.</Empty>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
