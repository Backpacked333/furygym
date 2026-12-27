import { expect, test } from "@playwright/test";
import { asUser, db, gymToday, signIn } from "./helpers";

const COLUMNS = "timer_kind, timer_seconds, timer_rounds, timer_rest_seconds, target_sets, target_reps, target_percent_low, target_percent_high, rest_seconds";

// Published workouts show on the gym display, so one left behind by a failure would break other tests.
test.afterEach(async () => {
  await db().from("workouts").delete().like("title", "E2E Clock %").throwOnError();
});

test("a coach sets a clock and targets; they survive a reload and a copy, and reach the athlete", async ({ page }) => {
  const today = await gymToday();
  const title = `E2E Clock ${Date.now()}`;
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/new?date=${today}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill(title);
  await page.getByLabel("Track").selectOption({ label: "Strength" });
  await page.getByLabel("Search exercises").fill("dead");
  await page.getByRole("button", { name: /Deadlift/ }).click();

  const panel = page.getByTestId("clock-and-targets");
  await panel.getByLabel("Sets").fill("5");
  await panel.getByLabel("Reps").fill("3");
  await panel.getByLabel("From % of max").fill("80");
  await panel.getByLabel("To % (optional)").fill("85");
  await panel.getByRole("radio", { name: "Intervals" }).click();
  await panel.getByLabel("Work").fill("0:40");
  await panel.getByLabel("Rounds").fill("8");
  await panel.getByLabel("Rest", { exact: true }).fill("0:20");
  // a time that cannot be read stops the save instead of being dropped
  await panel.getByLabel("Set rest").fill("2");
  await page.getByText("Publish now").click();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/workouts\/new/);
  expect((await db().from("workouts").select("id").eq("title", title)).data).toHaveLength(0);
  await panel.getByLabel("Set rest").fill("2:00");
  await expect(panel).toContainText("Intervals · 8 × 0:40 / 0:20 rest · 5 × 3 · 80–85% · rest 2:00");
  await page.screenshot({ path: "test-results/clock-and-targets.png", fullPage: true });
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/admin\/programming\?week=/);

  const saved = { timer_kind: "intervals", timer_seconds: 40, timer_rounds: 8, timer_rest_seconds: 20, target_sets: 5, target_reps: 3, target_percent_low: 80, target_percent_high: 85, rest_seconds: 120 };
  const { data: workout } = await db().from("workouts").select("id").eq("title", title).single();
  const alex = await asUser("alex@furyco.test");
  expect((await alex.from("workout_items").select(COLUMNS).eq("workout_id", workout!.id)).data).toEqual([saved]);

  // reload, then switch the clock: numbers the new clock does not use are cleared
  await page.goto(`/admin/programming/workouts/${workout!.id}`, { waitUntil: "networkidle" });
  await expect(panel.getByLabel("Work")).toHaveValue("0:40");
  await expect(panel.getByLabel("From % of max")).toHaveValue("80");
  await panel.getByRole("radio", { name: "AMRAP" }).click();
  await panel.getByLabel("Length").fill("12:00");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/admin\/programming\?week=/);
  const amrap = { ...saved, timer_kind: "amrap", timer_seconds: 720, timer_rounds: null, timer_rest_seconds: null };
  expect((await db().from("workout_items").select(COLUMNS).eq("workout_id", workout!.id)).data).toEqual([amrap]);

  // a copy carries them too
  await page.goto(`/admin/programming/workouts/new?from=${workout!.id}&date=${today}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill(`${title} copy`);
  await expect(panel.getByLabel("Length")).toHaveValue("12:00");
  await page.getByRole("button", { name: "Save workout" }).click();
  // The list, not the form's own address: only then has the save finished.
  await expect(page).toHaveURL(/\/admin\/programming\?week=/);
  await expect.poll(async () => (await db().from("workouts").select("id").eq("title", `${title} copy`)).data?.length).toBe(1);
  const { data: copy } = await db().from("workouts").select("id").eq("title", `${title} copy`).single();
  expect((await db().from("workout_items").select(COLUMNS).eq("workout_id", copy!.id)).data).toEqual([amrap]);
});

test("pressing the chosen clock again keeps its time, and a single percentage stays single", async ({ page }) => {
  const today = await gymToday();
  const title = `E2E Clock ${Date.now()}`;
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/new?date=${today}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill(title);
  await page.getByLabel("Search exercises").fill("dead");
  await page.getByRole("button", { name: /Deadlift/ }).click();
  const panel = page.getByTestId("clock-and-targets");
  await panel.getByRole("radio", { name: "For Time" }).click();
  await panel.getByLabel("Time cap").fill("20:00");
  await panel.getByRole("radio", { name: "For Time" }).click();
  await panel.getByLabel("From % of max").fill("75");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/admin\/programming\?week=/);
  // It was saved without a track, and still has a place in the week.
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  const { data: workout } = await db().from("workouts").select("id").eq("title", title).single();
  const read = async () => (await db().from("workout_items").select("timer_seconds, target_percent_low, target_percent_high").eq("workout_id", workout!.id).single()).data;
  expect(await read()).toEqual({ timer_seconds: 1200, target_percent_low: 75, target_percent_high: 75 });

  await page.goto(`/admin/programming/workouts/${workout!.id}`, { waitUntil: "networkidle" });
  await expect(panel.getByLabel("To % (optional)")).toHaveValue("");
  await panel.getByLabel("From % of max").fill("80");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/admin\/programming\?week=/);
  expect(await read()).toEqual({ timer_seconds: 1200, target_percent_low: 80, target_percent_high: 80 });
});

test("a save that cannot keep every block changes nothing and says why", async ({ page }) => {
  const today = await gymToday();
  const title = `E2E Clock ${Date.now()}`;
  const gym = (await db().from("gyms").select("id").eq("is_default", true).single()).data!.id;
  const { data: workout } = await db().from("workouts").insert({ gym_id: gym, title, scheduled_date: today, status: "published", publish_at: new Date().toISOString() }).select("id").single().throwOnError();
  const { data: blocks } = await db().from("workout_items").insert(["Squat", "Row"].map((name, i) => ({ workout_id: workout!.id, title: name, position: i + 1 }))).select("id, title").throwOnError();
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/${workout!.id}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill(`${title} changed`);

  // someone else removes a block while the editor is open
  await db().from("workout_items").delete().eq("id", blocks!.find((b) => b.title === "Row")!.id).throwOnError();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "removed in another window" })).toBeVisible();
  await expect(page.getByLabel("Title").first()).toHaveValue(`${title} changed`);
  const { data: after } = await db().from("workouts").select("title, workout_items(title)").eq("id", workout!.id).single();
  expect(after).toEqual({ title, workout_items: [{ title: "Squat" }] });
});
