import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { asUser, db, gymToday, signIn } from "./helpers";

const ATHLETE = "00000000-0000-4000-a000-000000000011";

test("staff answer a report, mute its author and block a word", async ({ page }) => {
  const words = `Rude ${randomUUID().slice(0, 8)}`;
  const word = `zz${randomUUID().slice(0, 6)}`;
  const { data: gym } = await db().from("gyms").select("id").eq("is_default", true).single().throwOnError();
  const [athlete, coach] = [await asUser("alex@furyco.test"), await asUser("coach@furyco.test")];
  const { data: log } = await db().from("workout_logs").select("id").eq("user_id", ATHLETE).limit(1).single().throwOnError();
  for (const client of [athlete, coach]) await client.rpc("join_community", { p_gym: gym!.id }).throwOnError();
  const seen = async () => JSON.stringify((await coach.rpc("community_feed", { p_gym: gym!.id })).data).includes(words);
  try {
    const { data: post } = await athlete.rpc("share_workout", { p_log: log!.id, p_caption: words }).throwOnError();
    await coach.rpc("report_community", { p_reason: "abuse", p_post: post }).throwOnError();

    await signIn(page, "coach@furyco.test");
    await page.goto("/admin");
    await page.getByTestId("needs-attention").getByRole("link", { name: "Review now" }).click();
    const report = page.getByTestId("community-report").filter({ hasText: words });
    await expect(report).toContainText("Bullying or abuse · reported by 1");
    page.on("dialog", (dialog) => dialog.accept());
    await report.getByRole("button", { name: "Mute" }).click();
    await expect(report.getByText("Muted")).toBeVisible();
    await report.getByRole("button", { name: "Take down" }).click();
    await expect(report).toHaveCount(0);
    expect((await athlete.rpc("community_post", { p_post: post })).error?.message).toBe("community_gone");
    await page.getByTestId("community-item").filter({ hasText: words }).getByRole("button", { name: "Put back" }).click();
    await expect(page.getByTestId("community-item").filter({ hasText: words }).getByRole("button", { name: "Take down" })).toBeVisible();
    // Whoever reported it still does not see it.
    expect(await seen()).toBe(false);
    await page.getByTestId("community-muted").getByRole("button", { name: "Unmute" }).click();
    await expect(page.getByText("Nobody is muted.")).toBeVisible();

    await page.getByLabel("Word or phrase").fill(word);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const listed = page.getByTestId("community-word").filter({ hasText: word });
    await expect(listed).toBeVisible();
    expect((await athlete.rpc("add_community_comment", { p_post: post, p_body: `so ${word}!` })).error?.message).toBe("community_language");
    await page.screenshot({ path: "test-results/community.png", fullPage: true });
    await listed.getByRole("button", { name: "Remove" }).click();
    await expect(listed).toHaveCount(0);
  } finally {
    await db().from("community_words").delete().eq("word", word);
    await db().from("community_mutes").delete().eq("user_id", ATHLETE);
    for (const client of [athlete, coach]) await client.rpc("leave_community", { p_gym: gym!.id });
  }
});

test("the gym display shows today's results once staff switch them on", async ({ page }) => {
  const athlete = await asUser("alex@furyco.test");
  const { data: gym } = await db().from("gyms").select("id").eq("is_default", true).single().throwOnError();
  const { data: workout } = await db().from("workouts").insert({ gym_id: gym!.id, title: "Race day", status: "published", publish_at: new Date(Date.now() - 60_000).toISOString(), scheduled_date: await gymToday() }).select("id").single().throwOnError();
  try {
    const { data: item } = await db().from("workout_items").insert({ workout_id: workout!.id, position: 0, title: "Fran", prescription: "21-15-9", metrics: ["time"] }).select("id").single().throwOnError();
    await athlete.rpc("join_community", { p_gym: gym!.id, p_on_leaderboards: true, p_on_tv: true }).throwOnError();
    await athlete.rpc("submit_workout_log", { p_workout: workout!.id, p_performed_on: await gymToday(), p_entries: [{ workout_item_id: item!.id, time_seconds: 245 }], p_tier: "rx" }).throwOnError();

    await page.goto("/display/demo-display-token");
    const board = page.getByTestId("display-workout").filter({ hasText: "Race day" });
    await expect(board).toHaveCount(1);
    await expect(board.getByTestId("display-results")).toHaveCount(0);

    await signIn(page, "coach@furyco.test");
    await page.goto("/admin/display");
    await page.getByLabel("Show today’s results").check({ force: true });
    await page.getByRole("button", { name: "Update display" }).click();
    await expect(page.getByText("Display updated.")).toBeVisible();
    await page.goto("/display/demo-display-token");
    await expect(board.getByTestId("display-results")).toHaveText(/Fran · Rx\s*1 Alex \S+ 4:05/);
    await db().from("display_state").update({ mode: "manual", workout_id: workout!.id }).eq("gym_id", gym!.id).throwOnError();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.reload();
    await expect(page.getByTestId("display-workout")).toHaveCount(1);
    await page.screenshot({ path: "test-results/display-results.png" });
  } finally {
    await db().from("display_state").update({ mode: "auto", workout_id: null, show_results: false }).eq("gym_id", gym!.id);
    await db().from("workout_logs").delete().eq("workout_id", workout!.id);
    await db().from("workouts").delete().eq("id", workout!.id);
    await athlete.rpc("leave_community", { p_gym: gym!.id });
  }
});
