import { spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { asUser, db, signIn } from "./helpers";

const ALEX = "alex@furyco.test";
const VISION = path.resolve(__dirname, "../../../services/vision");
// The box's own Python if it has been set up here, otherwise the machine's (CI installs the package into it).
const PYTHON = process.env.FURY_VISION_PYTHON ?? (existsSync(`${VISION}/.venv/bin/python`) ? `${VISION}/.venv/bin/python` : "python3");

const codeFor = (secret: string) => createHmac("sha256", secret).update(String(Math.floor(Date.now() / 30_000))).digest("hex").slice(0, 10);

async function cleanUp() {
  const client = db();
  const { data: gym } = await client.from("gyms").select("id").eq("is_default", true).single();
  for (const table of ["vision_sessions", "vision_consents", "vision_zones", "vision_devices", "vision_policies"]) await client.from(table).delete().eq("gym_id", gym!.id);
  await client.from("gyms").update({ vision_enabled: false, vision_retention_days: 14 }).eq("id", gym!.id);
}

test.beforeAll(cleanUp);
test.afterAll(cleanUp);

// The whole way round with no camera: an admin sets the gym up, a member agrees, the front desk
// scans them in, and the box's own code (fed a stick figure instead of a camera) follows that
// "person" through two sets of squats and one of presses and sends what it saw. Only the pictures
// are not real.
test("camera tracking, from the Cameras page to a member's own sets", async ({ page }) => {
  test.setTimeout(180_000);
  const app = await asUser(ALEX);
  const sam = await asUser("sam@furyco.test");
  const coach = await asUser("coach@furyco.test");
  const { data: alex } = await db().from("profiles").select("id").eq("email", ALEX).single().throwOnError();
  const { data: gym } = await db().from("gyms").select("id").eq("is_default", true).single().throwOnError();

  await signIn(page, "owner@furyco.test");
  await page.getByRole("link", { name: "Cameras" }).click();
  await expect(page.getByRole("heading", { name: "Cameras" })).toBeVisible();
  await expect(page.getByText("Off: nobody is followed")).toBeVisible();

  // It cannot be switched on before there is wording for members to agree to, and the draft is not wording.
  const settings = page.locator("form").filter({ has: page.locator("#toggle-vision_enabled") });
  await settings.locator("#toggle-vision_enabled").check({ force: true });
  await settings.getByRole("button", { name: "Save", exact: true }).click();
  await expect(settings.getByRole("alert")).toContainText("wording");
  const wording = page.locator("form").filter({ has: page.locator('input[name="kind"][value="tracking"]') });
  await wording.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(wording.getByRole("alert")).toContainText("draft");
  await wording.getByLabel("Wording").fill("Cameras in the training area note your exercises, reps and times. Only you see it. Notes are deleted after 14 days. You can stop at any time.");
  await wording.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Version 1 in force")).toBeVisible();

  await settings.locator("#toggle-vision_enabled").check({ force: true });
  await settings.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("On for members who agreed")).toBeVisible();

  const boxes = page.locator("form").filter({ hasText: "Add a box" });
  await boxes.getByLabel("Add a box").fill("Main floor");
  await boxes.getByRole("button", { name: "Add box" }).click();
  const key = (await boxes.getByRole("status").innerText()).match(/fvb_[0-9a-f]{64}/)?.[0];
  expect(key).toBeTruthy();
  await expect(page.getByText("Has not connected yet")).toBeVisible();
  // Only its fingerprint is kept: the key itself is nowhere in the database.
  const { data: devices } = await db().from("vision_devices").select("*").eq("gym_id", gym!.id);
  expect(JSON.stringify(devices)).not.toContain(key!);

  const places = page.locator("form").filter({ hasText: "Add place" });
  for (const [name, kind] of [["Front desk", "checkin"], ["Rack 1", "rack"]]) {
    await places.getByLabel("Name").fill(name);
    await places.getByLabel("Kind").selectOption(kind);
    await places.getByRole("button", { name: "Add place" }).click();
    await expect(page.getByRole("cell", { name, exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("cell", { name: "front-desk" })).toBeVisible();

  // The public privacy page now says so, in the gym's own words.
  await page.goto("/privacy#cameras");
  await expect(page.getByText("Only you see it. Notes are deleted after 14 days.")).toBeVisible();

  // The member reads the wording in the app and agrees, with their name.
  const mine = (await app.rpc("my_vision", { p_gym: gym!.id }).throwOnError()).data as { enabled: boolean; tracking: boolean; policies: { tracking: { body: string } } };
  expect(mine).toMatchObject({ enabled: true, tracking: false });
  expect(mine.policies.tracking.body).toContain("You can stop at any time");
  await app.rpc("give_vision_consent", { p_gym: gym!.id, p_kind: "tracking", p_signed_name: "Alex Athlete", p_adult: true }).throwOnError();

  // The front desk scans their code, as on any other day.
  const secret = (await app.rpc("my_checkin_secret").throwOnError()).data as string;
  await page.goto("/admin/checkin");
  await page.getByLabel("Check-in code").fill(`FC1:${alex!.id}:${codeFor(secret)}`);
  await page.getByLabel("Check-in code").press("Enter");
  await expect(page.getByTestId("scan-tracked")).toBeVisible();

  // The box takes it from there.
  const simulate = spawnSync(PYTHON, ["-m", "fury_vision", "simulate", "--url", "http://localhost:3000"], { cwd: VISION, env: { ...process.env, FURY_BOX_KEY: key! }, timeout: 120_000, encoding: "utf8" });
  expect(simulate.status, `${simulate.stdout}\n${simulate.stderr}`).toBe(0);
  const told = JSON.parse(simulate.stdout) as { accepted: number; ignored: number; events: string[]; sets: { exercise: string; reps: number; zone: string | null }[] };
  expect(told.events).toEqual(["bound", "set", "set", "set", "lost"]);
  expect(told).toMatchObject({ accepted: 5, ignored: 0 });
  expect(told.sets.map((s) => s.reps)).toEqual([5, 5, 3]);
  expect(new Set(told.sets.map((s) => s.zone))).toEqual(new Set(["rack-1"]));

  // The member finds three sets waiting, with times, and with no weight guessed.
  const { data: sets } = await app.from("vision_sets").select("exercise_key, reps, load_kg, status, started_at, ended_at, reps_confidence, vision_zones(slug)").order("started_at").throwOnError();
  expect(sets!.map((s) => [s.reps, s.load_kg, s.status])).toEqual([[5, null, "pending"], [5, null, "pending"], [3, null, "pending"]]);
  expect(sets![0].exercise_key).toBe(sets![1].exercise_key);
  expect(sets![2].exercise_key).not.toBe(sets![0].exercise_key);
  expect(sets!.every((s) => Number(s.reps_confidence) > 0.6)).toBe(true);
  const rest = (new Date(sets![1].started_at).getTime() - new Date(sets![0].ended_at).getTime()) / 1000;
  expect(rest).toBeGreaterThan(15);
  expect(rest).toBeLessThan(25);
  // Nobody else does: not another member, not a coach, not the owner.
  expect((await sam.from("vision_sets").select("id")).data).toEqual([]);
  expect((await coach.from("vision_sets").select("id")).data).toEqual([]);

  await page.goto("/admin/vision");
  if (process.env.CAMERAS_SCREENSHOT) await page.screenshot({ path: process.env.CAMERAS_SCREENSHOT, fullPage: true });
  await expect(page.getByText("Sets noted, last 24 hours").locator("..")).toContainText("3");
  await expect(page.getByText("Running", { exact: true })).toBeVisible();
  await expect(page.getByText("1 of 1")).toBeVisible();

  // The member, or an admin for them, can have it all deleted.
  await page.goto(`/admin/members/${alex!.id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "End and delete camera data" }).click();
  await expect(page.getByText("has since taken it back")).toBeVisible();
  expect((await app.from("vision_sets").select("id")).data).toEqual([]);
  expect(((await app.rpc("my_vision", { p_gym: gym!.id })).data as { tracking: boolean }).tracking).toBe(false);

  // And a box whose key is taken away is told nothing more.
  await page.goto("/admin/vision");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect(page.getByText("No box yet")).toBeVisible();
  const refused = await page.request.get("/api/vision/roster", { headers: { authorization: `Bearer ${key}` } });
  expect(refused.status()).toBe(401);
});
