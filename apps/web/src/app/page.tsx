import Link from "next/link";
import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/legal";
import { Photo } from "@/components/photo";
import { AppMark, LinkButton, TrackDot, Wordmark } from "@/components/ui";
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
      <section className="relative isolate overflow-hidden">
        <header className="absolute inset-x-0 top-0">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
            <span className="inline-flex items-center gap-2.5"><AppMark size={36} /><Wordmark size={18} /></span>
            <LinkButton href="/login">Sign in</LinkButton>
          </div>
        </header>
        <Photo name="squat" sizes="100vw" priority className="-z-20 object-[50%_30%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/45 to-black/10" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-bg to-transparent" />
        <div className="mx-auto flex min-h-[78svh] max-w-6xl flex-col justify-end px-6 pb-14 pt-32">
          <h1 className="display text-balance text-[clamp(60px,11vw,148px)] uppercase leading-[0.86]">Train with Fury Co.</h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-white/80">Coached classes at the gym and structured programs you can follow anywhere. Get the Fury Co. app to book classes, see your training and log every session.</p>
          <div className="mt-7 flex gap-3">
            <LinkButton href="/join" variant="primary" className="h-12 px-6">Create an account</LinkButton>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 pb-16">
        <h2 className="display mt-14 text-[34px] uppercase">Online programs</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(programs ?? []).map((p) => (
            <Link key={p.id} href={`/programs/${p.slug}`} className="plane group relative isolate flex min-h-[380px] flex-col justify-end overflow-hidden rounded-card">
              <Photo name={photoFor(p.name, p.tracks?.name)} sizes="(min-width: 1024px) 33vw, 100vw" className="-z-20 transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transform-none" />
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/60 via-45% to-black/5" />
              <div className="p-5">
                <p className="flex items-center gap-2 text-[13px] text-white/75"><TrackDot color={p.tracks?.color} />{p.tracks?.name}</p>
                <p className="display mt-2 text-balance text-[32px] uppercase leading-[0.95]">{p.name}</p>
                <p className="mt-2 text-sm text-white/75">{p.summary}</p>
                <p className="mt-4 flex items-baseline justify-between gap-3 text-sm text-white/75"><span>{p.duration_weeks} weeks · {p.days_per_week} sessions a week</span><span className="figure text-[22px] text-ink">{money(p.price_cents, p.currency)}</span></p>
              </div>
            </Link>
          ))}
          {programs?.length ? null : <p className="text-sm text-muted">Programs are coming soon.</p>}
        </div>

        <h2 className="display mt-20 text-[34px] uppercase">Gym memberships</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(plans ?? []).map((p) => (
            <div key={p.id} className="plane flex flex-col rounded-card p-5">
              <p className="text-[17px] font-semibold">{p.name}</p>
              <p className="mt-1 text-sm text-muted">{p.description}</p>
              <p className="mt-auto pt-5"><span className="figure text-[34px] leading-none">{money(p.price_cents, p.currency)}</span>{p.billing_interval ? <span className="text-sm text-muted"> / {p.billing_interval}</span> : null}</p>
            </div>
          ))}
          {plans?.length ? null : <p className="text-sm text-muted">Membership options will be listed here soon.</p>}
        </div>
        <LegalLinks className="mt-16 border-t border-line pt-6" />
      </div>
    </main>
  );
}
