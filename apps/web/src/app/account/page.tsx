import { CheckoutButton } from "@/components/checkout-button";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/photo";
import { AppMark, Avatar, Card, Empty, Field, Input, LinkButton, StatusBadge, Wordmark, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime, money, todayInZone } from "@/lib/format";
import { changeStartDate, signWaiver } from "./actions";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const { supabase, user, gym, profile, isStaff } = await requireUser();
  const today = todayInZone(gym.timezone);

  const [{ data: waivers }, { data: signatures }, { data: memberships }, { data: enrollments }, { data: plans }, { data: programs }, { data: customer }] = await Promise.all([
    supabase.from("waivers").select("*").eq("active", true).eq("required", true),
    supabase.from("waiver_signatures").select("waiver_id").eq("user_id", user.id),
    supabase.from("memberships").select("*, membership_plans(name, kind)").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("enrollments").select("*, programs(name, slug, duration_weeks)").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("membership_plans").select("*").eq("active", true).eq("is_public", true).order("position"),
    supabase.from("programs").select("id, name, slug, summary, price_cents, currency").eq("status", "published").order("position"),
    supabase.from("stripe_customers").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const signed = new Set((signatures ?? []).map((s) => s.waiver_id));
  const unsigned = (waivers ?? []).filter((w) => !signed.has(w.id));
  const current = (memberships ?? []).filter((m) => ["active", "past_due", "frozen"].includes(m.status));
  const hasRecurring = current.some((m) => m.membership_plans?.kind === "recurring");
  const enrolledIds = new Set((enrollments ?? []).filter((e) => e.status === "active").map((e) => e.program_id));

  return (
    <main>
      <div className="relative isolate">
        <Photo name="welcome" sizes="100vw" priority className="-z-20 object-[50%_30%] opacity-70" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/70 to-bg/20" />
        <header className="mx-auto max-w-5xl px-5 pb-8 sm:px-8">
          <div className="flex h-20 items-center justify-between gap-4">
            <span className="flex items-center gap-2.5"><AppMark size={34} /><Wordmark size={19} /></span>
            <div className="flex items-center gap-1">
              {isStaff ? <LinkButton href="/admin">Staff console</LinkButton> : null}
              <form action="/auth/signout" method="post"><button className={buttonClass("ghost")}>Sign out</button></form>
            </div>
          </div>
          <div className="mt-16 flex items-end gap-4 sm:mt-24 sm:gap-5">
            <Avatar name={profile?.full_name || user.email} size={72} />
            <div className="min-w-0">
              <h1 className="wide text-balance text-[30px] font-bold leading-[1.08] sm:text-[42px]">{profile?.full_name || user.email}</h1>
              <p className="mt-1 truncate text-muted">{user.email}</p>
            </div>
          </div>
        </header>
      </div>

      <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] items-start gap-4 px-5 pb-16 sm:px-8">
      {unsigned.map((waiver) => (
        <Card key={waiver.id} title={`Please sign: ${waiver.title}`} className="shadow-[inset_0_0_0_1.5px_var(--color-accent)]">
          <div className="max-h-56 overflow-y-auto whitespace-pre-line rounded-field bg-raised p-3.5 text-sm text-muted">{waiver.body}</div>
          <ActionForm action={signWaiver} className="mt-4 space-y-3">
            <input type="hidden" name="waiver_id" value={waiver.id} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="agree" className="mt-1" required /> I have read and agree to the above.</label>
            <Field label="Type your full legal name to sign"><Input name="signed_name" autoComplete="name" required /></Field>
            <SubmitButton>Sign agreement</SubmitButton>
          </ActionForm>
        </Card>
      ))}

      <Card title="Membership" actions={customer ? <CheckoutButton endpoint="/api/stripe/portal" body={{}} variant="secondary">Manage billing</CheckoutButton> : null}>
        {current.length ? (
          <ul className="divide-y divide-line">
            {current.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0">
                <span>
                  <span className="wide block text-[24px] font-bold leading-tight">{m.membership_plans?.name}</span>
                  <span className="mt-1 block text-[14px] text-muted">
                    {m.credits_remaining != null ? <><b className="num text-[17px] text-ink">{m.credits_remaining}</b> classes left, </> : ""}
                    {m.cancel_at_period_end && m.ends_at ? `ends ${formatDateTime(m.ends_at, gym.timezone)}` : m.current_period_end ? `renews ${formatDateTime(m.current_period_end, gym.timezone)}` : m.ends_at ? `valid until ${formatDateTime(m.ends_at, gym.timezone)}` : ""}
                  </span>
                </span>
                <StatusBadge status={m.status} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>You do not have a membership yet.</Empty>
        )}
        {unsigned.length ? (
          <p className="mt-4 text-sm text-warn">Sign the agreement above to buy a membership.</p>
        ) : (
          <div className="mt-4 divide-y divide-line border-t border-line">
            {(plans ?? []).filter((p) => !(hasRecurring && p.kind === "recurring")).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 last:pb-0">
                <div className="min-w-0 flex-1 basis-60"><p className="font-semibold">{p.name}</p><p className="text-[14px] text-muted">{p.description}</p></div>
                <div><CheckoutButton body={{ kind: "plan", id: p.id }} variant="secondary">{money(p.price_cents, p.currency)}{p.billing_interval ? ` / ${p.billing_interval}` : ""}</CheckoutButton></div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Online programs">
        {enrollments?.length ? (
          <ul className="space-y-3 text-sm">
            {enrollments.map((e) => {
              const ended = e.status === "active" && e.expires_at != null && e.expires_at < today;
              const notStarted = e.status === "active" && e.start_date > today;
              return (
                <li key={e.id} className="rounded-field bg-raised p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{e.programs?.name}</span>
                    <StatusBadge status={ended ? "expired" : e.status} />
                  </div>
                  <p className="text-xs text-muted">
                    {notStarted ? "Starts" : "Started"} {formatDate(e.start_date, { month: "long", day: "numeric" })}
                    {e.expires_at ? ` · access until ${formatDate(e.expires_at, { month: "long", day: "numeric" })}` : ""}
                  </p>
                  {notStarted ? (
                    <ActionForm action={changeStartDate} className="mt-2 flex items-end gap-2">
                      <input type="hidden" name="id" value={e.id} />
                      <Field label="Change start date"><Input type="date" name="start_date" defaultValue={e.start_date} min={today} className="py-1 text-xs" /></Field>
                      <SubmitButton small variant="secondary">Save</SubmitButton>
                    </ActionForm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>You are not enrolled in a program.</Empty>
        )}
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {(programs ?? []).filter((p) => !enrolledIds.has(p.id)).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 last:pb-0">
              <span className="min-w-0 flex-1 basis-60"><span className="block font-semibold">{p.name}</span><span className="block text-[14px] text-muted">{p.summary}</span></span>
              <LinkButton href={`/programs/${p.slug}`}>{money(p.price_cents, p.currency)}<Icon name="chevronRight" size={16} /></LinkButton>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-2 max-w-2xl text-pretty text-[14px] text-muted">
        Training happens in the Fury Co. app: your calendar, workout logging, class booking and progress. This page is for your membership, programs and billing.
      </p>
      </div>
    </main>
  );
}
