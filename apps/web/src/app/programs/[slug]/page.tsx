import { notFound } from "next/navigation";
import { ProgramPurchase } from "@/components/checkout-button";
import { Icon } from "@/components/icons";
import { Photo } from "@/components/photo";
import { PublicHeader } from "@/components/public-shell";
import { LinkButton, TrackChip } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { addDays, money, todayInZone } from "@/lib/format";
import { photoFor } from "@/lib/photos";
import { createPublicClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: PageProps<"/programs/[slug]">) {
  const { slug } = await params;
  const { data } = await createPublicClient().from("programs").select("name, summary").eq("slug", slug).maybeSingle();
  return { title: data?.name ?? "Program", description: data?.summary ?? undefined };
}

export default async function ProgramPage({ params }: PageProps<"/programs/[slug]">) {
  const { slug } = await params;
  const supabase = createPublicClient();
  const [{ data: program }, { data: gym }] = await Promise.all([
    supabase.from("programs").select("*, tracks(name, color)").eq("slug", slug).maybeSingle(),
    supabase.from("gyms").select("timezone").eq("is_default", true).single(),
  ]);
  if (!program) notFound();

  const viewer = await getViewer();
  const today = todayInZone(gym?.timezone ?? "UTC");
  let enrolled = false;
  if (viewer) {
    const { data } = await viewer.supabase.from("enrollments").select("id").eq("program_id", program.id).eq("user_id", viewer.user.id).eq("status", "active").maybeSingle();
    enrolled = Boolean(data);
  }
  const unlock = { weekly: "Each week unlocks on its first day.", daily: "Each session unlocks on its day.", all: "Every session is available from day one." }[program.unlock_mode];

  return (
    <main>
      <PublicHeader signedIn={Boolean(viewer)} />
      <div className="relative isolate">
        <Photo name={photoFor(program.name, program.tracks?.name)} sizes="100vw" priority className="-z-20 object-[50%_35%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/55 to-bg/20" />
        <div className="mx-auto flex min-h-[62svh] max-w-6xl flex-col justify-end px-5 pb-10 pt-28 sm:px-8">
          <TrackChip name={program.tracks?.name ?? "Fury Co."} color={program.tracks?.color} />
          <h1 className="wide mt-3 max-w-4xl text-balance text-[clamp(36px,6.4vw,76px)] font-extrabold leading-[0.98]">{program.name}</h1>
          <p className="mt-4 max-w-2xl text-pretty text-[17px] leading-7 text-ink/90">{program.summary}</p>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl items-start gap-x-14 gap-y-10 px-5 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="max-lg:order-last">
          <dl className="grid grid-cols-3 divide-x divide-line border-y border-line py-5 *:px-5 *:first:pl-0">
            <div><dt className="text-[13px] text-muted">Length</dt><dd className="mt-1"><span className="num text-[34px] font-bold leading-none">{program.duration_weeks}</span> weeks</dd></div>
            <div><dt className="text-[13px] text-muted">Every week</dt><dd className="mt-1"><span className="num text-[34px] font-bold leading-none">{program.days_per_week}</span> sessions</dd></div>
            <div><dt className="text-[13px] text-muted">In all</dt><dd className="mt-1"><span className="num text-[34px] font-bold leading-none">{program.duration_weeks * program.days_per_week}</span> sessions</dd></div>
          </dl>
          {program.description ? <p className="mt-8 max-w-[65ch] whitespace-pre-line text-pretty text-[17px] leading-[1.7]">{program.description}</p> : null}
          <h2 className="mt-10 text-[19px] font-semibold">How it works</h2>
          <ul className="mt-3 max-w-[65ch] divide-y divide-line">
            {[
              "Start on any date you choose. Your calendar is built from your own start date.",
              `${unlock} Missed sessions stay available.`,
              "Follow and log every session in the Fury Co. app.",
              `Access continues for ${program.grace_days} days after the final week.`,
            ].map((line) => <li key={line} className="flex gap-3 py-3.5"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-good" />{line}</li>)}
          </ul>
        </div>

        <div className="rounded-card bg-surface p-6 lg:sticky lg:top-6">
          {enrolled ? (
            <>
              <p className="flex items-center gap-2 text-[19px] font-semibold"><Icon name="check" size={20} className="text-good" />You are enrolled</p>
              <p className="mt-1 text-muted">Open the Fury Co. app to train.</p>
              <LinkButton href="/account" className="mt-5 w-full">Your account</LinkButton>
            </>
          ) : viewer ? (
            <ProgramPurchase programId={program.id} today={today} maxDate={addDays(today, 90)} priceLabel={money(program.price_cents, program.currency)} />
          ) : (
            <>
              <p className="num text-[48px] font-bold leading-none">{money(program.price_cents, program.currency)}</p>
              <p className="mt-2 text-muted">One payment for the whole program. Create an account or sign in to enrol.</p>
              <LinkButton href={`/join?next=/programs/${program.slug}`} variant="primary" className="mt-5 h-12! w-full text-[16px]!">Create account</LinkButton>
              <LinkButton href={`/login?next=/programs/${program.slug}`} className="mt-2 h-12! w-full text-[16px]!">Sign in</LinkButton>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
