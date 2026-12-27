import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { Badge, Card, Field, Input, LinkButton, PageHeader, Select, Toggle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { env } from "@/lib/env";
import { addDays, formatDate, formatDateTime, formatTime, todayInZone } from "@/lib/format";
import { screenStatus, type DisplayPayload } from "@/lib/display";
import { createPublicClient } from "@/lib/supabase/server";
import { rotateDisplayToken, saveDisplay } from "./actions";

export const metadata = { title: "Displays" };

export default async function DisplayControlPage() {
  const { supabase, gym, isAdmin } = await requireStaff();
  const today = todayInZone(gym.timezone);
  const [{ data: state }, { data: secret }, { data: tracks }, { data: workouts }] = await Promise.all([
    supabase.from("display_state").select("*").eq("gym_id", gym.id).single(),
    supabase.from("gym_secrets").select("display_token, display_seen_at").eq("gym_id", gym.id).single(),
    supabase.from("tracks").select("id, name").eq("kind", "facility").eq("active", true).order("position"),
    supabase
      .from("workouts")
      .select("id, title, scheduled_date, tracks(name)")
      .eq("status", "published")
      .lte("publish_at", new Date().toISOString())
      .gte("scheduled_date", addDays(today, -7))
      .lte("scheduled_date", addDays(today, 7))
      .order("scheduled_date", { ascending: false }),
  ]);
  const path = secret ? `/display/${secret.display_token}` : null;
  const preview = secret ? ((await createPublicClient().rpc("get_display", { p_token: secret.display_token })).data as unknown as DisplayPayload | null) : null;
  const showing = preview?.workouts[0];
  // Whether a TV is really running the link, which the chosen mode alone cannot tell staff.
  const screen = screenStatus(secret?.display_seen_at, new Date().getTime());

  return (
    <>
      <PageHeader title="Displays" description="What the gym screens show. Open the display link in a browser on each TV and leave it running." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--color-accent)]">
            <span className="flex size-11 items-center justify-center rounded-field bg-raised"><Icon name="display" size={22} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Gym display</p>
              <p className="truncate text-[13px] text-muted">
                {state?.mode === "off" ? "Blank screen" : state?.mode === "manual" ? "Pinned workout" : `Following the schedule${preview?.next_class ? ` · ${preview.next_class.title}` : ""}`}
              </p>
            </div>
            <Badge tone={state?.mode === "off" ? "neutral" : "good"} dot>{state?.mode === "off" ? "Blank" : "On"}</Badge>
          </div>

          <Card title="Screens">
            <div className="flex items-center justify-between gap-3" data-testid="screen-status">
              <p className="text-sm">
                {screen === "online" ? "A screen is showing this display." : screen === "offline" ? "No screen is showing this display right now." : "No screen has opened the display link yet."}
              </p>
              <Badge tone={screen === "online" ? "good" : screen === "offline" ? "warn" : "neutral"} dot>{screen === "online" ? "Connected" : screen === "offline" ? "Not connected" : "Not set up"}</Badge>
            </div>
            <p className="mt-2 text-[13px] text-muted">
              {secret?.display_seen_at ? `Last check-in from a screen: ${formatDateTime(secret.display_seen_at, gym.timezone)}. ` : ""}
              Screens check in every 30 seconds while the link is open. Reload this page for the latest status.
            </p>
          </Card>

          <Card title="Display link">
            {path ? (
              <>
                <p className="break-all rounded-field bg-raised px-3.5 py-2.5 font-mono text-xs" data-testid="display-url">{env.siteUrl}{path}</p>
                <p className="mt-2 text-[13px] text-muted">Anyone with this link can see the display, so share it only with gym devices. It needs no login.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <LinkButton href={`${path}?preview`} target="_blank" variant="tinted"><Icon name="external" size={18} />Open full preview</LinkButton>
                  {isAdmin ? (
                    <ActionButton action={rotateDisplayToken} fields={{}} variant="danger" small={false} confirm="Create a new link? Screens using the current link will go blank within 30 seconds and need the new link.">Replace link</ActionButton>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">No display link is configured.</p>
            )}
          </Card>
        </div>

        <Card title="Gym display">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="@container relative isolate aspect-video overflow-hidden rounded-field bg-black shadow-[0_0_0_1px_var(--color-high)]">
              <div className="flex h-full flex-col p-[4cqi]">
                <div className="flex items-center justify-between"><span className="brand text-[3.4cqi] leading-none">Fury Co.</span><span className="num text-[5cqi] font-bold leading-none">{state?.mode === "off" ? "" : formatTime(new Date().toISOString(), gym.timezone).split(" ")[0]}</span></div>
                {preview?.message && state?.mode !== "off" ? <p className="mt-[2cqi] truncate rounded-[1cqi] bg-accent-fill px-[2cqi] py-[1cqi] text-[2.8cqi] font-semibold">{preview.message}</p> : null}
                {showing ? (
                  <>
                    <p className="mt-[3.5cqi] flex items-baseline gap-[2cqi]"><span className="brand text-[8cqi] leading-none" style={{ color: showing.track_color ?? undefined }}>{showing.track ?? "Workout"}</span><span className="wide truncate text-[3cqi] font-semibold text-ink/85">{showing.title}</span></p>
                    <div className="mt-[3.5cqi] grid grid-cols-3 divide-x divide-white/20">
                      {showing.items.slice(0, 3).map((item, i) => (
                        <div key={item.id} className="min-w-0 px-[2cqi] first:pl-0">
                          <p className="truncate text-[2.8cqi] font-bold"><span className="brand mr-[1.2cqi]" style={{ color: showing.track_color ?? undefined }}>{String.fromCharCode(65 + i)}</span>{item.title}</p>
                          <p className="num mt-[1cqi] line-clamp-3 text-[3.6cqi] font-bold leading-[1.1]">{item.prescription?.split("\n").find((line) => line.trim())}</p>
                        </div>
                      ))}
                    </div>
                    {preview && preview.workouts.length > 1 ? <p className="mt-auto text-[2.6cqi] text-muted">and {preview.workouts.length - 1} more on screen</p> : null}
                  </>
                ) : (
                  <p className="m-auto text-[3.4cqi] text-muted">{state?.mode === "off" ? "Screen is blank" : "No published workout to show right now"}</p>
                )}
              </div>
            </div>

            <ActionForm action={saveDisplay} resetOnSuccess={false}>
              <fieldset>
                <legend className="mb-2 text-[13px] font-semibold text-muted">Mode</legend>
                <div className="grid grid-cols-3 gap-1 rounded-control bg-fill p-[3px] text-center text-[13px] font-semibold">
                  {[["auto", "Today’s workout"], ["manual", "Pinned"], ["off", "Off"]].map(([value, label]) => (
                    <label key={value} className="cursor-pointer rounded-[8px] px-2 py-1.5 text-muted transition-colors has-[:checked]:bg-ink has-[:checked]:text-bg has-[:focus-visible]:outline-2">
                      <input type="radio" name="mode" value={value} defaultChecked={state?.mode === value} className="sr-only" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="mt-3">
                <Toggle name="show_checked_in" label="Show checked-in athletes" hint="First name and last initial, for the current class. Only check-ins recorded in this app." on={state?.show_checked_in} />
                <Toggle name="show_results" label="Show today’s results" hint="The top five for each workout, once athletes log it. Only those who agreed in the app to appear on gym screens." on={state?.show_results} />
                <Toggle name="show_coach_notes" label="Show coach notes on screen" hint="Under each workout" on={state?.show_coach_notes} />
              </div>
              <div className="mt-3 space-y-3">
                <Field label="Track (today's workout mode)">
                  <Select name="track_id" defaultValue={state?.track_id ?? ""}>
                    <option value="">All facility tracks</option>
                    {(tracks ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} only</option>)}
                  </Select>
                </Field>
                <Field label="Pinned workout (pinned mode)" hint="Only published workouts can be shown.">
                  <Select name="workout_id" defaultValue={state?.workout_id ?? ""}>
                    <option value="">None</option>
                    {(workouts ?? []).map((w) => (
                      <option key={w.id} value={w.id}>{w.scheduled_date ? formatDate(w.scheduled_date) : ""} — {w.tracks?.name}: {w.title}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Message banner" hint="Optional. For example: “Open gym until 8pm”. Hidden while the display is Off.">
                  <Input name="message" defaultValue={state?.message ?? ""} maxLength={140} />
                </Field>
              </div>
              <div className="mt-4"><SubmitButton>Update display</SubmitButton></div>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
