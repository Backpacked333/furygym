import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { appleStandIn } from "../tests/apple-stand-in";
import { asUser, db, signIn } from "./helpers";

const ALEX = "alex@hyrox.test";

/** Runs SQL as the database's owner, as whoever sets up the job does in Supabase's SQL editor. */
const sql = (text: string) => execFileSync("docker", ["exec", "-i", "supabase_db_hyroxgym", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", text]).toString().trim();
const forgetSecrets = () => sql("delete from vault.secrets where name in ('push_site_url', 'push_secret')");

// The whole way: staff cancel a class, the database's job calls the website, and the phone's
// notification arrives at a stand-in for Apple. Only Apple itself is not real.
test("cancelling a class notifies the athlete's phone", async ({ page }) => {
  test.setTimeout(120_000);
  const apple = await appleStandIn(4011);
  const app = await asUser(ALEX);
  const token = randomBytes(32).toString("hex");
  const { data: gym } = await db().from("gyms").select("id").eq("is_default", true).single().throwOnError();
  const { data: alex } = await db().from("profiles").select("id").eq("email", ALEX).single().throwOnError();
  const starts = new Date(Date.now() + 3 * 86_400_000);
  const { data: session } = await db().from("class_sessions")
    .insert({ gym_id: gym!.id, title: "Push Me Conditioning", starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 3600_000).toISOString(), capacity: 8 })
    .select("id").single().throwOnError();
  try {
    await app.rpc("register_push_device", { p_token: token }).throwOnError();
    await db().from("bookings").insert({ gym_id: gym!.id, session_id: session!.id, user_id: alex!.id, status: "booked" }).throwOnError();

    await signIn(page, "owner@hyrox.test");
    await page.goto(`/admin/schedule/sessions/${session!.id}`);
    await page.getByLabel("Status").selectOption("cancelled");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("notifies those who allow it")).toBeVisible();

    // Without its two secrets the job calls nobody.
    sql("select private.run_push()");
    expect(sql("select count(*) from net.http_request_queue")).toBe("0");
    forgetSecrets();
    sql("select vault.create_secret('http://host.docker.internal:3000/', 'push_site_url'), vault.create_secret('test-push-secret', 'push_secret')");
    // Nothing here starts the job: it is the database's own schedule, once a minute.
    await expect.poll(() => apple.sent.filter((p) => p.token === token).length, { timeout: 75_000, intervals: [1000] }).toBe(1);

    const [{ payload, headers }] = apple.sent.filter((p) => p.token === token);
    expect(payload).toMatchObject({ kind: "cancelled", id: session!.id, aps: { alert: { title: "Class cancelled" } } });
    expect(payload.aps.alert.body).toMatch(/^Push Me Conditioning, \w{3}, \w{3} \d+ at \d+:\d\d [AP]M\.$/);
    expect(headers["apns-topic"]).toBe("com.hyroxgym.athletics");
    await expect.poll(async () => (await db().from("push_queue").select("result").eq("token", token).single()).data?.result).toBe("sent");
  } finally {
    forgetSecrets();
    await db().from("push_devices").delete().eq("token", token);
    await db().from("bookings").delete().eq("session_id", session!.id);
    await db().from("class_sessions").delete().eq("id", session!.id);
    await apple.close();
  }
});
