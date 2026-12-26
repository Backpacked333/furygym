import Link from "next/link";
import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/legal";
import { Photo } from "@/components/photo";
import { LinkButton, TrackDot } from "@/components/ui";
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
        <Photo name="squat" sizes="100vw" priority className="-z-20 object-[50%_30%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/45 to-black/10" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-bg to-transparent" />
        <div className="mx-auto flex min-h-[78svh] max-w-6xl flex-col justify-end px-6 pb-14 pt-32">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent-hi">Fury Co. Athletics</p>
          <h1 className="mt-3 text-balance text-5xl font-extrabold tracking-tight sm:text-7xl">Train with Fury Co.</h1>
          <p className="mt-4 max-w-xl text-white/80">Coached classes at the gym and structured programs you can follow anywhere. Get the Fury Co. app to book classes, see your training and log every session.</p>
          <div className="mt-6 flex gap-3">
            <LinkButton href="/join" variant="primary">Create an account</LinkButton>
            <LinkButton href="/login">Sign in</LinkButton>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 pb-16">
        <h2 className="mt-10 text-lg font-semibold">Online programs</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(programs ?? []).map((p) => (
            <Link key={p.id} href={`/programs/${p.slug}`} className="overflow-hidden rounded-[26px] bg-surface transition-colors hover:bg-raised">
              <div className="relative h-48">
                <Photo name={photoFor(p.name, p.tracks?.name)} sizes="(min-width: 1024px) 33vw, 100vw" />
                <div className="absolute inset-0 bg-gradient-to-t from-surface to-transparent to-60%" />
              </div>
              <div className="p-5 pt-3">
                <p className="flex items-center gap-2 text-xs text-muted"><TrackDot color={p.tracks?.color} />{p.tracks?.name}</p>
                <p className="mt-1 text-lg font-semibold">{p.name}</p>
                <p className="mt-1 text-sm text-muted">{p.summary}</p>
                <p className="mt-3 text-sm">{p.duration_weeks} weeks · {p.days_per_week} sessions a week · <span className="font-semibold">{money(p.price_cents, p.currency)}</span></p>
              </div>
            </Link>
          ))}
          {programs?.length ? null : <p className="text-sm text-muted">Programs are coming soon.</p>}
        </div>

        <h2 className="mt-14 text-lg font-semibold">Gym memberships</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(plans ?? []).map((p) => (
            <div key={p.id} className="rounded-[26px] bg-surface p-5">
              <p className="font-semibold">{p.name}</p>
              <p className="mt-1 text-sm text-muted">{p.description}</p>
              <p className="mt-3 text-sm font-semibold">{money(p.price_cents, p.currency)}{p.billing_interval ? ` / ${p.billing_interval}` : ""}</p>
            </div>
          ))}
          {plans?.length ? null : <p className="text-sm text-muted">Membership options will be listed here soon.</p>}
        </div>
        <LegalLinks className="mt-16 border-t border-line pt-6" />
      </div>
    </main>
  );
}
