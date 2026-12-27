import { notFound } from "next/navigation";
import { ProgramPurchase } from "@/components/checkout-button";
import { Photo } from "@/components/photo";
import { Card, LinkButton, TrackDot } from "@/components/ui";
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
      <div className="relative h-[46svh] min-h-72">
        <Photo name={photoFor(program.name, program.tracks?.name)} sizes="100vw" priority />
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-black/20 to-transparent" />
      </div>
      <div className="relative mx-auto -mt-20 max-w-2xl px-6 pb-14">
        <p className="flex items-center gap-2 text-[15px] text-white/80"><TrackDot color={program.tracks?.color} />{program.tracks?.name ?? "Fury Co."} program</p>
        <h1 className="display mt-2 text-balance text-[clamp(44px,8vw,72px)] uppercase leading-[0.9]">{program.name}</h1>
        <p className="mt-4 text-[17px] text-muted">{program.summary}</p>
        <dl className="plane mt-7 grid grid-cols-3 rounded-card *:p-4 *:not-first:border-l *:not-first:border-line sm:*:p-5">
          <div><dt className="text-[13px] text-muted">Length</dt><dd className="figure mt-1 text-[clamp(20px,4.6vw,28px)] leading-none">{program.duration_weeks} weeks</dd></div>
          <div><dt className="text-[13px] text-muted">Sessions</dt><dd className="figure mt-1 text-[clamp(20px,4.6vw,28px)] leading-none">{program.days_per_week} a week</dd></div>
          <div><dt className="text-[13px] text-muted">Price</dt><dd className="figure mt-1 text-[clamp(20px,4.6vw,28px)] leading-none">{money(program.price_cents, program.currency)}</dd></div>
        </dl>
        {program.description ? <p className="mt-6 whitespace-pre-line leading-relaxed">{program.description}</p> : null}
        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[15px] text-muted">
          <li>Start on any date you choose — your calendar is built from your own start date.</li>
          <li>{unlock} Missed sessions stay available.</li>
          <li>Access continues for {program.grace_days} days after the final week.</li>
          <li>Follow and log every session in the Fury Co. app.</li>
        </ul>

        <Card className="mt-8">
          {enrolled ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm">You are enrolled. Open the Fury Co. app to train.</p>
              <LinkButton href="/account">Your account</LinkButton>
            </div>
          ) : viewer ? (
            <ProgramPurchase programId={program.id} today={today} maxDate={addDays(today, 90)} priceLabel={money(program.price_cents, program.currency)} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">Create an account or sign in to enrol.</p>
              <span className="flex gap-2">
                <LinkButton href={`/join?next=/programs/${program.slug}`} variant="primary">Create account</LinkButton>
                <LinkButton href={`/login?next=/programs/${program.slug}`}>Sign in</LinkButton>
              </span>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
