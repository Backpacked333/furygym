import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { asUser, db, signIn } from "./helpers";

const ATHLETE = "00000000-0000-4000-a000-000000000011";

test("a coach posts to the Hub, an athlete sees it, and taking it down hides it", async ({ page }) => {
  const title = `Hub ${randomUUID().slice(0, 8)}`;
  const athlete = await asUser("alex@furyco.test");
  const seen = async () => (await athlete.from("hub_posts").select("title, kind, duration").eq("title", title)).data;
  try {
    await signIn(page, "coach@furyco.test");
    await page.goto("/admin/hub", { waitUntil: "networkidle" });
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add to the Hub" }) });
    await form.getByLabel("Kind").selectOption("video");
    await form.getByLabel("Title").fill(title);
    await form.getByRole("button", { name: "Add to the Hub" }).click();
    await expect(form.getByText("A video needs a web address to open.")).toBeVisible();
    await expect(form.getByLabel("Title")).toHaveValue(title);
    await form.getByLabel("Web address").fill("https://example.com/watch");
    await form.getByLabel("Video length").fill("12:04");
    await form.getByRole("button", { name: "Add to the Hub" }).click();
    const post = page.getByTestId("hub-post").filter({ hasText: title });
    await expect(post).toContainText("Live");
    expect(await seen()).toEqual([{ title, kind: "video", duration: "12:04" }]);

    await post.getByText(title).click();
    await post.getByText("Show in the app").click();
    await post.getByRole("button", { name: "Save" }).click();
    await expect(post).toContainText("Draft");
    expect(await seen()).toEqual([]);

    page.once("dialog", (d) => d.accept());
    await post.getByRole("button", { name: "Delete" }).click();
    await expect(post).toHaveCount(0);
  } finally {
    await db().from("hub_posts").delete().eq("title", title);
  }
});

test("search opens from the keyboard and finds an athlete, a workout and a page", async ({ page, browser }) => {
  await signIn(page, "coach@furyco.test");
  await page.goto("/admin", { waitUntil: "networkidle" });
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: /Search athletes/ });
  await expect(box).toBeFocused();
  await box.fill("squat day");
  await expect(page.getByRole("option", { name: /Squat Day/i }).first()).toBeVisible();
  // Typed characters are not wildcards.
  await box.fill("%%");
  await expect(page.getByText("Nothing found.")).toBeVisible();
  await box.fill("alex@furyco");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/admin/members/${ATHLETE}`));

  await page.keyboard.press("Control+k");
  await expect(box).toHaveValue("");
  await expect(page.getByRole("option", { name: "Revenue" })).toHaveCount(0);
  await box.fill("displ");
  await page.getByRole("option", { name: "Displays" }).click();
  await expect(page).toHaveURL(/\/admin\/display/);

  const other = await browser.newContext();
  const visitor = await other.newPage();
  expect((await visitor.request.get("/api/search?q=alex")).status()).toBe(401);
  await signIn(visitor, "alex@furyco.test");
  expect((await visitor.request.get("/api/search?q=alex")).status()).toBe(403);
  await other.close();
});

test("the athlete page shows adherence and the lift chart, and revenue has its periods", async ({ page }) => {
  await signIn(page, "owner@furyco.test");
  await page.goto(`/admin/members/${ATHLETE}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("adherence")).toHaveText(/^\d+%$/);
  const chart = page.getByTestId("lift-chart");
  await expect(chart.getByRole("img")).toHaveAttribute("aria-label", /estimated one-rep max/);
  await chart.getByRole("button", { name: "1Y" }).click();
  await expect(chart.getByRole("button", { name: "1Y" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/admin/reports");
  await page.getByRole("link", { name: "Last month" }).click();
  await expect(page).toHaveURL(/from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-(28|29|30|31)$/);
});
