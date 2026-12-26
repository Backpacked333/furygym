import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { answer, block, failure, standIn } from "../tests/anthropic-stand-in";
import { addDays, db, gymToday, signIn } from "./helpers";

// Anthropic is played by a stand-in on the address playwright.config.ts gives the app.
let ai: Awaited<ReturnType<typeof standIn>>;
let gym: string;
const ATHLETE = "00000000-0000-4000-a000-000000000011";
const FEEDBACK = "Feedback on this session";

const setGym = (row: Record<string, unknown>) => db().from("gyms").update(row).eq("id", gym).throwOnError();

test.beforeAll(async () => {
  ai = await standIn(4010);
  gym = (await db().from("gyms").select("id").eq("is_default", true).single().throwOnError()).data!.id;
});
test.beforeEach(async () => {
  ai.sent.length = 0;
  await db().from("ai_usage").delete().eq("gym_id", gym).throwOnError();
  await setGym({ ai_replies: false, ai_daily_limit: 50 });
});
test.afterAll(async () => {
  await db().from("ai_usage").delete().eq("gym_id", gym).throwOnError();
  await setGym({ ai_replies: false, ai_daily_limit: 50 });
  await ai.close();
});

const WORKOUT = {
  title: "Imported Monday",
  overview: "Heavy, then hard.",
  blocks: [
    block({ section: "Strength", title: "Back Squat", movement: "Back Squat", prescription: "5 x 5 @ 75-80%", log: ["load", "reps"], sets: 5, reps: 5, percent_low: 75, percent_high: 80, set_rest_seconds: 120 }),
    block({ section: "Conditioning", title: "Finisher", prescription: "10 swings\n200 m run", log: ["reps"], clock: "amrap", clock_seconds: 720 }),
    block({ section: "Accessory", title: "Yoke carry", movement: "Yoke Carry", prescription: "4 x 20 m", log: ["load"], clock: "emom", clock_seconds: 60 }),
  ],
  unclear: ["The last line could not be read."],
};

async function openNew(page: Page, date: string) {
  await page.goto(`/admin/programming/workouts/new?date=${date}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import", exact: true }).click();
}
const item = (page: Page, n: number) => page.getByTestId("workout-item").nth(n);

test("pasted text becomes blocks to check, then a saved workout", async ({ page }) => {
  const title = `Mine ${randomUUID().slice(0, 8)}`;
  const date = addDays(await gymToday(), 40);
  try {
    await signIn(page, "coach@furyco.test");
    await openNew(page, date);
    // The coach already has a title and a block. Both must survive.
    await page.getByLabel("Title").first().fill(title);
    await page.getByRole("button", { name: "Add block", exact: true }).click();
    await item(page, 0).getByLabel("Title").fill("My warm-up");

    ai.respond(answer(WORKOUT));
    await page.getByLabel("Workout text").fill("Back squat 5x5 @ 75-80%\nAMRAP 12: 10 swings, 200 m run\nYoke 4x20 m EMOM");
    await page.getByRole("button", { name: "Add blocks" }).click();
    await expect(page.getByText("Added 3 blocks below.")).toBeVisible();
    expect(ai.sent[0].text).toContain("Yoke 4x20 m EMOM");
    expect(ai.sent[0].text).toContain("Back Squat");

    await expect(page.getByTestId("workout-item")).toHaveCount(4);
    await expect(page.getByLabel("Title").first()).toHaveValue(title);
    await expect(page.getByLabel(/^Overview/)).toHaveValue("Heavy, then hard.");
    for (const note of ["Your title was kept. The imported one was “Imported Monday”", "Yoke carry: the EMOM clock did not make sense", "added as custom blocks: Yoke Carry", "The last line could not be read."]) await expect(page.getByText(note)).toBeVisible();
    await expect(item(page, 1).getByLabel("Exercise (library)").locator("option:checked")).toHaveText("Back Squat");
    await expect(item(page, 2).getByText("AMRAP · 12:00")).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Draft/ })).toBeChecked();

    // Each imported block asks to be checked until it is edited.
    const checks = page.getByTestId("workout-item").getByText("Check this");
    await expect(checks).toHaveCount(3);
    await item(page, 1).getByLabel("Scaling").fill("Goblet squat");
    await expect(checks).toHaveCount(2);
    // One that is already right needs no edit, and the next one opens.
    await expect(page.getByText("2 imported, still to check")).toBeVisible();
    await item(page, 2).getByRole("button", { name: /Finisher/ }).click();
    await item(page, 2).getByRole("button", { name: "Looks right" }).click();
    await expect(checks).toHaveCount(1);
    await expect(item(page, 2).getByLabel("Prescription")).toBeHidden();
    await expect(item(page, 3).getByLabel("Prescription")).toBeVisible();
    await page.screenshot({ path: "test-results/ai-import.png", fullPage: true });

    // Nothing is saved until the coach saves.
    expect((await db().from("workouts").select("id").eq("title", title)).data).toEqual([]);
    await page.getByRole("button", { name: "Save workout" }).click();
    await expect(page).toHaveURL(/\/admin\/programming\?week=/);
    const { data: saved } = await db().from("workouts").select("id, status, description, workout_items(position, title, scaling, exercise_id, timer_kind, timer_seconds, target_percent_low, target_percent_high, rest_seconds)").eq("title", title).single().throwOnError();
    expect(saved).toMatchObject({ status: "draft", description: "Heavy, then hard." });
    const rows = saved!.workout_items.sort((a, b) => a.position - b.position);
    expect(rows.map((r) => r.title)).toEqual(["My warm-up", "Back Squat", "Finisher", "Yoke carry"]);
    expect(rows[1]).toMatchObject({ scaling: "Goblet squat", target_percent_low: 75, target_percent_high: 80, rest_seconds: 120 });
    expect(rows[1].exercise_id).not.toBeNull();
    expect(rows[2]).toMatchObject({ timer_kind: "amrap", timer_seconds: 720 });
    expect(rows[3]).toMatchObject({ timer_kind: null, exercise_id: null });

    await page.goto(`/admin/programming/workouts/${saved!.id}`);
    await expect(page.getByTestId("workout-item")).toHaveCount(4);
    await expect(page.getByText("Check this")).toHaveCount(0);

    const { data: usage } = await db().from("ai_usage").select("kind, input_tokens, output_tokens").eq("gym_id", gym).throwOnError();
    expect(usage).toEqual([{ kind: "import", input_tokens: 1200, output_tokens: 340 }]);
  } finally {
    await db().from("workouts").delete().eq("title", title).throwOnError();
  }
});

test("a photo is shrunk before it is sent", async ({ page }) => {
  await signIn(page, "coach@furyco.test");
  await openNew(page, addDays(await gymToday(), 40));
  // A 4000 x 3000 photo, as a phone would take.
  const png = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 4000, height: 3000 });
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 4000, 3000);
    context.fillStyle = "#123";
    context.font = "300px sans-serif";
    context.fillText("SQUAT 5 x 5", 400, 1500);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Choose photo").setInputFiles({ name: "board.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByAltText("The photo to import")).toBeVisible();
  ai.respond(answer(WORKOUT));
  await page.getByRole("button", { name: "Add blocks" }).click();
  await expect(page.getByTestId("workout-item")).toHaveCount(3);

  const image = ai.sent[0].body.messages[0].content.find((b) => b.type === "image")!;
  expect(image.source!.media_type).toBe("image/jpeg");
  const size = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
    return [bitmap.width, bitmap.height];
  }, image.source!.data);
  expect(size).toEqual([1600, 1200]);

  // A file that is not a photo says so.
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Choose photo").setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(page.getByText("That photo could not be opened.")).toBeVisible();
});

test("a failed or cancelled import changes nothing, and never holds up saving", async ({ page }) => {
  const title = `Slow ${randomUUID().slice(0, 8)}`;
  try {
    await signIn(page, "coach@furyco.test");
    await openNew(page, addDays(await gymToday(), 41));
    await page.getByLabel("Title").first().fill(title);
    const text = page.getByLabel("Workout text");
    const add = page.getByRole("button", { name: "Add blocks" });
    await expect(add).toBeDisabled();
    await text.fill("Row 5 km");

    for (const [reply, message] of [
      [answer("", "refusal"), "The AI would not answer this one."],
      [answer("{", "max_tokens"), "That is too much to do in one go."],
      [failure(401, "authentication_error"), "did not accept the request"],
      [answer({ title: "", overview: "", blocks: [], unclear: ["The photo is blurred."] }), "No workout was found in that. The photo is blurred."],
    ] as const) {
      ai.respond(reply);
      await add.click();
      await expect(page.getByText(message)).toBeVisible();
      await expect(text).toHaveValue("Row 5 km");
    }
    await expect(page.getByTestId("workout-item")).toHaveCount(0);

    // Cancelled: the answer that arrives later is ignored.
    ai.respond({ ...answer(WORKOUT), delayMs: 1500 });
    await add.click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(add).toBeEnabled();
    await page.waitForTimeout(2000);
    await expect(page.getByTestId("workout-item")).toHaveCount(0);

    // Still running: Save does not wait for it.
    ai.respond({ ...answer(WORKOUT), delayMs: 20_000 });
    await add.click();
    await expect(page.getByText("You can keep editing meanwhile.")).toBeVisible();
    await page.getByRole("button", { name: "Save workout" }).click();
    await expect(page).toHaveURL(/\/admin\/programming\?week=/, { timeout: 10_000 });
  } finally {
    await db().from("workouts").delete().eq("title", title).throwOnError();
  }
});

test("the daily limit is explained, and athletes cannot use it", async ({ page, browser }) => {
  await setGym({ ai_daily_limit: 1 });
  await signIn(page, "coach@furyco.test");
  await openNew(page, addDays(await gymToday(), 40));
  ai.respond(answer(WORKOUT));
  await page.getByLabel("Workout text").fill("Squat");
  await page.getByRole("button", { name: "Add blocks" }).click();
  await expect(page.getByText("Added 3 blocks below.")).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Workout text").fill("Squat again");
  await page.getByRole("button", { name: "Add blocks" }).click();
  await expect(page.getByText("Your gym has used all of today’s AI requests.")).toBeVisible();
  expect(ai.sent).toHaveLength(1);

  const other = await browser.newContext();
  const athletePage = await other.newPage();
  expect((await athletePage.request.post("/api/ai/import", { multipart: { text: "Squat" } })).status()).toBe(401);
  await signIn(athletePage, "alex@furyco.test");
  expect((await athletePage.request.post("/api/ai/import", { multipart: { text: "Squat" } })).status()).toBe(403);
  expect((await athletePage.request.post("/api/ai/reply", { data: { log_id: randomUUID() } })).status()).toBe(403);
  await other.close();
  expect(ai.sent).toHaveLength(1);
});

test("a coach drafts, edits and sends a reply once an admin allows it", async ({ page, browser }) => {
  const client = db();
  const today = await gymToday();
  const { data: squat } = await client.from("exercises").select("id").eq("name", "Back Squat").single().throwOnError();
  const { data: before } = await client.from("profiles").select("full_name, email, phone").eq("id", ATHLETE).single().throwOnError();
  await client.from("profiles").update({ phone: "555-010-7788" }).eq("id", ATHLETE).throwOnError();
  const { data: workout } = await client.from("workouts").insert({ gym_id: gym, title: `Reply ${randomUUID().slice(0, 8)}`, status: "published", publish_at: new Date().toISOString(), scheduled_date: addDays(today, 30) }).select("id, title").single().throwOnError();
  try {
    const { data: squats } = await client.from("workout_items").insert({ workout_id: workout!.id, title: "Back Squat", prescription: "5 x 5 @ 77%", metrics: ["load", "reps"], exercise_id: squat!.id }).select("id").single().throwOnError();
    const { data: log } = await client.from("workout_logs").insert({ gym_id: gym, user_id: ATHLETE, workout_id: workout!.id, performed_on: addDays(today, 30), rpe: 9, notes: `${before!.full_name} here: left knee sore. Text 555 010 7788 or ${before!.email}` }).select("id").single().throwOnError();
    await client.from("workout_log_entries").insert({ log_id: log!.id, user_id: ATHLETE, workout_item_id: squats!.id, exercise_id: squat!.id, load: 231, reps: 5, performed_on: addDays(today, 30) }).throwOnError();

    await signIn(page, "coach@furyco.test");
    const open = async () => {
      await page.goto(`/admin/members/${ATHLETE}`, { waitUntil: "networkidle" });
      return page.getByRole("listitem").filter({ hasText: workout!.title });
    };
    let session = await open();
    await expect(session.getByRole("button", { name: "Send" })).toBeVisible();
    await expect(session.getByRole("button", { name: "Draft reply" })).toHaveCount(0);

    // An owner turns it on, and the setting is still there after a reload.
    const owner = await (await browser.newContext()).newPage();
    await signIn(owner, "owner@furyco.test");
    await owner.goto("/admin/plans", { waitUntil: "networkidle" });
    await owner.getByLabel(/Let coaches draft replies/).check();
    await owner.getByRole("button", { name: "Save settings" }).click();
    await expect(owner.getByText("Settings saved.")).toBeVisible();
    await owner.reload();
    await expect(owner.getByLabel(/Let coaches draft replies/)).toBeChecked();
    await expect(owner.getByText("AI requests today: 0 of 50.")).toBeVisible();
    await owner.locator("form").filter({ has: owner.getByRole("button", { name: "Save settings" }) }).screenshot({ path: "test-results/ai-settings.png" });
    await owner.context().close();

    session = await open();
    const box = session.getByLabel(FEEDBACK);
    const draft = session.getByRole("button", { name: "Draft reply" });
    ai.respond(answer({ reply: "231 for fives at RPE 9 is real work. Talk to me about that knee before you squat again." }));
    await draft.click();
    await expect(box).toHaveValue(/231 for fives/);
    await session.screenshot({ path: "test-results/ai-reply.png" });

    // Real training facts went out; who it was did not.
    const { text } = ai.sent[0];
    for (const fact of ["5 x 5 @ 77%", "231 lb", "9 out of 10", "left knee sore"]) expect(text).toContain(fact);
    for (const word of before!.full_name!.split(" ")) expect(text).not.toMatch(new RegExp(`\\b${word}\\b`, "i"));
    expect(text).not.toContain("7788");
    expect(text).not.toContain(before!.email!);
    expect(JSON.stringify(ai.sent[0].body)).not.toContain(ATHLETE);

    // A failure leaves what is in the box; replacing it asks first.
    await box.fill("My own words");
    page.once("dialog", (d) => d.dismiss());
    await draft.click();
    await expect(box).toHaveValue("My own words");
    expect(ai.sent).toHaveLength(1);
    ai.respond(answer("", "refusal"));
    page.once("dialog", (d) => d.accept());
    await draft.click();
    await expect(session.getByText("The AI would not answer this one.")).toBeVisible();
    await expect(box).toHaveValue("My own words");

    // Typing while a draft is on its way is not overwritten without asking.
    await box.fill("");
    ai.respond({ ...answer({ reply: "Late draft" }), delayMs: 1000 });
    await draft.click();
    await box.fill("Typed meanwhile");
    await page.waitForEvent("dialog").then((d) => d.dismiss());
    await expect(box).toHaveValue("Typed meanwhile");

    // Two quick presses are one request.
    await box.fill("");
    const asked = ai.sent.length;
    ai.respond({ ...answer({ reply: "Once" }), delayMs: 500 });
    await draft.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(box).toHaveValue("Once");
    expect(ai.sent).toHaveLength(asked + 1);
    await box.fill("Typed meanwhile");

    // Sending while a draft is on its way sends the coach's words and drops the draft.
    ai.respond({ ...answer({ reply: "Too late" }), delayMs: 1500 });
    page.once("dialog", (d) => d.accept());
    await draft.click();
    await session.getByRole("button", { name: "Send" }).click();
    await expect(session.getByText("Coach: Typed meanwhile")).toBeVisible();
    await page.waitForTimeout(2000);
    await expect(box).toHaveValue("");
    const { data: sent } = await client.from("coach_feedback").select("body").eq("log_id", log!.id).throwOnError();
    expect(sent).toEqual([{ body: "Typed meanwhile" }]);
  } finally {
    await client.from("workout_logs").delete().eq("workout_id", workout!.id).throwOnError();
    await client.from("workouts").delete().eq("id", workout!.id).throwOnError();
    await client.from("profiles").update({ phone: before!.phone }).eq("id", ATHLETE).throwOnError();
  }
});
