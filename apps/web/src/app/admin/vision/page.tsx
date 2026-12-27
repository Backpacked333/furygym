import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { Badge, Card, Empty, Field, Input, PageHeader, Select, Stat, Table, Td, Textarea, Toggle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { inUnit } from "@/lib/lifts";
import { boxStatus, photosReady, STARTER_WORDING } from "@/lib/vision";
import { addVisionBox, addVisionZone, publishVisionWording, removeVisionZone, revokeVisionBox, saveVisionSettings } from "./actions";

export const metadata = { title: "Cameras" };

const KINDS: [string, string][] = [
  ["checkin", "Front desk (where codes are scanned)"],
  ["rack", "Rack or platform"],
  ["rig", "Rig or pull-up bar"],
  ["lane", "Lane (sled, lunges, carries)"],
  ["erg", "Rower, ski or bike"],
  ["station", "Station for one movement"],
  ["open", "Open floor"],
];
const kindName = Object.fromEntries(KINDS.map(([value, label]) => [value, label.replace(/ \(.*/, "")]));

type Overview = { tracking: number; face: number; photos: number; sessions_open: number; sets_today: number };

export default async function CamerasPage() {
  const { supabase, gym } = await requireAdmin();
  const [{ data: wording }, { data: boxes }, { data: zones }, { data: exercises }, { data: overview }] = await Promise.all([
    supabase.from("vision_policies").select("kind, title, body, version, created_at").eq("gym_id", gym.id).eq("active", true),
    supabase.from("vision_devices").select("id, name, created_at, last_seen_at, revoked_at").eq("gym_id", gym.id).is("revoked_at", null).order("created_at"),
    supabase.from("vision_zones").select("id, slug, name, kind, load_kg, exercises(name)").eq("gym_id", gym.id).order("position").order("name"),
    supabase.from("exercises").select("id, name").eq("gym_id", gym.id).eq("archived", false).order("name"),
    supabase.rpc("vision_overview", { p_gym: gym.id }),
  ]);
  const counts = (overview ?? { tracking: 0, face: 0, photos: 0, sessions_open: 0, sets_today: 0 }) as Overview;
  const published = Object.fromEntries((wording ?? []).map((w) => [w.kind, w]));
  const now = new Date().getTime();
  const running = (boxes ?? []).filter((box) => boxStatus(box.last_seen_at, now) === "online").length;
  const desk = (zones ?? []).some((zone) => zone.kind === "checkin");

  return (
    <>
      <PageHeader
        eyebrow="Facility"
        title="Cameras"
        description="Cameras note what members do (exercise, reps, weight, rest) so they do not have to type it in. Only for members who agreed in the app, and only they see it. No video is stored."
      />

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Members who agreed" value={counts.tracking} hint={`${counts.face} also gave a face photo`} />
        <Stat label="Visits under way" value={counts.sessions_open} hint="Started by a scan at the desk, by members who agreed" />
        <Stat label="Sets noted, last 24 hours" value={counts.sets_today} hint={`Deleted after ${gym.vision_retention_days} days`} />
        <Stat label="Boxes running" value={`${running} of ${boxes?.length ?? 0}`} tone={boxes?.length && running < boxes.length ? "warn" : undefined} hint="The computers that watch the cameras" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-[26px] bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--color-accent)]">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-raised"><Icon name="camera" size={22} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Camera tracking</p>
              <p className="truncate text-[13px] text-muted">{gym.vision_enabled ? "On for members who agreed" : "Off: nobody is followed"}</p>
            </div>
            <Badge tone={gym.vision_enabled ? "good" : "neutral"} dot>{gym.vision_enabled ? "On" : "Off"}</Badge>
          </div>

          <Card title="Settings">
            <ActionForm action={saveVisionSettings} resetOnSuccess={false}>
              <Toggle name="vision_enabled" label="Camera tracking" hint="Off stops every box within a few seconds. Members’ agreements are kept, so switching back on does not ask them again." on={gym.vision_enabled} />
              <Field label="Keep the cameras’ notes for (days)" hint="After this they are deleted, used or not. What a member saved to their log stays in their log. State this number in the wording." className="mt-3">
                <Input name="vision_retention_days" type="number" min={1} max={90} defaultValue={gym.vision_retention_days} />
              </Field>
              <div className="mt-4"><SubmitButton>Save</SubmitButton></div>
            </ActionForm>
          </Card>

          <Card title="Before you switch it on">
            <ul className="space-y-2 text-sm">
              <Check done={Boolean(published.tracking)}>Wording for camera tracking published. Have a lawyer for your state approve it first: this page cannot check that</Check>
              <Check done={Boolean(published.face)} optional>Wording for the face photo</Check>
              <Check done={photosReady()} optional>Photo key set on the website (<code className="text-xs">VISION_PHOTO_KEY</code>)</Check>
              <Check done={Boolean(boxes?.length)}>A box added below, and running in the gym</Check>
              <Check done={desk}>A front desk place, so a scan tells the cameras where to look</Check>
            </ul>
            <p className="mt-3 text-[13px] text-muted">Also needed, and not something this page can check: signs at the entrance saying cameras are used for workout tracking, and no camera pointing into changing rooms, toilets or showers.</p>
          </Card>

          <Card title="Boxes">
            {boxes?.length ? (
              <ul className="-my-2.5 divide-y divide-line">
                {boxes.map((box) => {
                  const status = boxStatus(box.last_seen_at, now);
                  return (
                    <li key={box.id} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold">{box.name}</p>
                        <p className="text-[13px] text-muted">{box.last_seen_at ? `Last heard from ${formatDateTime(box.last_seen_at, gym.timezone)}` : "Has not connected yet"}</p>
                      </div>
                      <Badge tone={status === "online" ? "good" : status === "offline" ? "warn" : "neutral"} dot>{status === "online" ? "Running" : status === "offline" ? "Not running" : "Not set up"}</Badge>
                      <ActionButton action={revokeVisionBox} fields={{ id: box.id }} variant="danger" confirm={`Remove “${box.name}”? It stops working at once and would need a new key.`}>Remove</ActionButton>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>No box yet. A box is the small computer in the gym that watches the cameras.</Empty>
            )}
            <ActionForm action={addVisionBox} className="mt-4">
              <Field label="Add a box" hint={`Its key is shown once. The box also needs this address: ${env.siteUrl}`}>
                <Input name="name" placeholder="Main floor" maxLength={60} required />
              </Field>
              <div className="mt-3"><SubmitButton variant="secondary">Add box</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Places on the floor">
            <p className="mb-3 text-[13px] text-muted">The box is told where each place is on each camera, under its short name. A scan at the front desk starts following a member there; a member the cameras lost can tap any other place in the app to be picked up again.</p>
            {zones?.length ? (
              <Table head={["Place", "Short name", "Kind", "Always", ""]}>
                {zones.map((zone) => (
                  <tr key={zone.id}>
                    <Td className="font-semibold">{zone.name}</Td>
                    <Td className="font-mono text-[13px]">{zone.slug}</Td>
                    <Td>{kindName[zone.kind] ?? zone.kind}</Td>
                    <Td className="text-muted">{[zone.exercises?.name, zone.load_kg != null ? `${inUnit(zone.load_kg, "lb")} lb` : null].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td className="text-right"><ActionButton action={removeVisionZone} fields={{ id: zone.id }} variant="danger" confirm={`Remove “${zone.name}”?`}>Remove</ActionButton></Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>No places yet. Start with the front desk.</Empty>
            )}
            <ActionForm action={addVisionZone} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <Field label="Name"><Input name="name" placeholder="Rack 1" maxLength={60} required /></Field>
              <Field label="Kind"><Select name="kind" defaultValue={desk ? "rack" : "checkin"}>{KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
              <Field label="Only one movement is done here" hint="For a station such as a sled lane. Leave empty elsewhere.">
                <Select name="exercise_id" defaultValue=""><option value="">Any movement</option>{(exercises ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
              </Field>
              <Field label="And always at this weight" hint="Optional. Members can correct it.">
                <div className="flex gap-2"><Input name="load" inputMode="decimal" placeholder="335" /><Select name="load_unit" defaultValue="lb" className="w-24" aria-label="Unit"><option value="lb">lb</option><option value="kg">kg</option></Select></div>
              </Field>
              <div className="md:col-span-2"><SubmitButton variant="secondary">Add place</SubmitButton></div>
            </ActionForm>
          </Card>

          {(["tracking", "face"] as const).map((kind) => {
            const current = published[kind];
            return (
              <Card
                key={kind}
                title={kind === "tracking" ? "Wording: camera tracking" : "Wording: face photo (optional)"}
                actions={current ? <Badge tone="good" dot>Version {current.version} in force</Badge> : <Badge tone="warn" dot>Not published</Badge>}
              >
                <p className="mb-3 text-[13px] text-muted">
                  {kind === "tracking"
                    ? "What a member reads and agrees to, with their typed name, before the cameras follow them. Kept apart from the liability waiver: nobody has to agree to this to train."
                    : "A second, separate agreement. A face photo is biometric information, with its own laws in several states. Leave this unpublished to not offer it."}
                  {current ? ` Published ${formatDateTime(current.created_at, gym.timezone)}.` : " The text below is a draft for a lawyer to work from."}
                </p>
                <ActionForm action={publishVisionWording} resetOnSuccess={false}>
                  <input type="hidden" name="kind" value={kind} />
                  <Field label="Title"><Input name="title" defaultValue={current?.title ?? STARTER_WORDING[kind].title} maxLength={120} required /></Field>
                  <Field label="Wording" className="mt-3"><Textarea name="body" defaultValue={current?.body ?? STARTER_WORDING[kind].body} className="min-h-72" required /></Field>
                  <div className="mt-4">
                    <SubmitButton variant="secondary" confirm={current ? "Publish new wording? Everyone who agreed to the current wording will be asked again before the cameras follow them." : undefined}>
                      {current ? "Publish new version" : "Publish"}
                    </SubmitButton>
                  </div>
                </ActionForm>
              </Card>
            );
          })}
        </div>
      </div>
    </>
  );
}

function Check({ done, optional, children }: { done: boolean; optional?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${done ? "bg-good/20 text-good" : "bg-fill text-muted"}`}>{done ? <Icon name="check" size={14} /> : null}</span>
      <span className={done ? "" : "text-muted"}>{children}{optional ? <span className="text-muted"> · optional</span> : null}</span>
    </li>
  );
}
