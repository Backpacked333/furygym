import Link from "next/link";
import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/legal";
import { Photo } from "@/components/photo";
import { PublicHeader } from "@/components/public-shell";
import { LinkButton, TrackChip } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { money } from "@/lib/format";
import { photoFor } from "@/lib/photos";
import { createPublicClient } from "@/lib/supabase/server";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer) redirect(viewer.isStaff ? "/admin" : "/account");

  const supabase = createPublicClient();
  const [{ data: plans }, { data: programs }] = await Promise.all([
    supabase.from("membership_plans").select("id, name, description, price_cents, currency, billing_interval").order("position"),
    supabase.from("programs").select("id, name, slug, summary, duration_weeks, days_per_week, price_cents, currency, tracks(name, color)").order("position"),
  ]);

  return (
    <main>
      <PublicHeader />
      <section className="relative isolate overflow-hidden">
        <Photo name="squat" sizes="100vw" priority className="-z-20 object-[50%_30%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg/90 via-bg/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
        <div className="mx-auto flex min-h-[92svh] max-w-6xl flex-col justify-end px-5 pb-16 pt-32 sm:px-8">
          <h1 className="brand text-[clamp(50px,9.6vw,124px)] leading-[0.86]">Train with<br /> Fury Co.</h1>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
            <p className="max-w-lg text-pretty text-[17px] leading-7 text-ink/90">Coached classes at the gym and structured programs you can follow anywhere. Get the Fury Co. app to book classes, see your training and log every session.</p>
            <div className="flex flex-wrap gap-2.5">
              <LinkButton href="/join" variant="primary" className="h-13! px-6! text-[16px]!">Create an account</LinkButton>
              {programs?.length ? <LinkButton href="#programs" className="h-13! bg-white/15! px-6! text-[16px]! backdrop-blur-md hover:bg-white/25!">See programs</LinkButton> : null}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 pb-14 sm:px-8">
        <h2 id="programs" className="wide scroll-mt-10 pt-14 text-[30px] font-bold leading-tight sm:text-[40px]">Online programs</h2>
        <p className="mt-2 max-w-xl text-muted">Start on the day you choose. Your calendar is built from there.</p>
        <div className="mt-7 grid gap-4 md:grid-cols-2 md:*:first:last:col-span-2 md:*:[&:nth-child(3n+1)]:col-span-2">
          {(programs ?? []).map((p) => (
            <Link key={p.id} href={`/programs/${p.slug}`} className="group relative isolate flex min-h-[380px] flex-col justify-end overflow-hidden rounded-card bg-surface p-6 sm:min-h-[440px] sm:p-8">
              <Photo name={photoFor(p.name, p.tracks?.name)} sizes="(min-width: 768px) 1100px, 100vw" className="-z-20 transition-transform duration-700 ease-(--ease-out) group-hover:scale-[1.03] motion-reduce:transform-none" />
              <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/50 to-black/5" />
              <TrackChip name={p.tracks?.name} color={p.tracks?.color} />
              <span className="wide mt-2 text-[28px] font-bold leading-[1.08] sm:text-[38px]">{p.name}</span>
              <span className="mt-2 max-w-xl text-pretty text-ink/85">{p.summary}</span>
              <span className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-3 border-t border-white/20 pt-5">
                <Figure value={String(p.duration_weeks)} label={p.duration_weeks === 1 ? "week" : "weeks"} />
                <Figure value={String(p.days_per_week)} label="sessions a week" />
                <span className="ml-auto"><Figure value={money(p.price_cents, p.currency).replace(/\.00$/, "")} label="one payment" /></span>
              </span>
            </Link>
          ))}
          {programs?.length ? null : <p className="text-muted">Programs are coming soon.</p>}
        </div>

        <h2 className="wide pt-20 text-[30px] font-bold leading-tight sm:text-[40px]">Gym memberships</h2>
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {(plans ?? []).map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 py-5">
              <span className="min-w-0 flex-1 basis-72">
                <span className="block text-[19px] font-semibold">{p.name}</span>
                <span className="mt-0.5 block text-pretty text-muted">{p.description}</span>
              </span>
              <span className="num whitespace-nowrap text-[30px] font-bold leading-none">{money(p.price_cents, p.currency).replace(/\.00$/, "")}{p.billing_interval ? <span className="text-[17px] font-medium text-muted"> / {p.billing_interval}</span> : null}</span>
            </li>
          ))}
          {plans?.length ? null : <li className="py-5 text-muted">Membership options will be listed here soon.</li>}
        </ul>
        {plans?.length ? <p className="mt-5 text-muted">Already training with us? <Link href="/login" className="text-ink underline underline-offset-4">Sign in</Link> to manage your membership.</p> : null}
        <LegalLinks className="mt-20 border-t border-line pt-6" />
      </div>
    </main>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return <span className="block"><span className="num block text-[34px] font-bold leading-none">{value}</span><span className="mt-1 block text-[13px] text-ink/75">{label}</span></span>;
}
