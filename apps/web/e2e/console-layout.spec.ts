import { expect, test } from "@playwright/test";
import { addDays, gymToday, signIn } from "./helpers";

const ATHLETE = "00000000-0000-4000-a000-000000000011";

test("no staff page scrolls sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "owner@furyco.test");
  for (const path of ["", "/members", `/members/${ATHLETE}`, "/memberships", "/plans", "/programming", "/programming/workouts/new", "/programs", "/schedule", "/exercises", "/checkin", "/display", "/reports", "/activity", "/hub", "/community"]) {
    await page.goto(`/admin${path}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path || "/").toBeLessThanOrEqual(390);
  }
});

test("a closed block with a problem opens instead of silently refusing to save", async ({ page }) => {
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/new?date=${addDays(await gymToday(), 45)}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill("Never saved");
  const add = page.getByRole("button", { name: "Add block", exact: true });
  const block = (n: number) => page.getByTestId("workout-item").nth(n);
  await add.click();
  await add.click();
  await block(1).getByLabel("Title").fill("Second");
  await expect(block(0).getByLabel("Title")).toBeHidden();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(block(0).getByLabel("Title")).toBeFocused();
  await expect(page).toHaveURL(/workouts\/new/);

  // Removing the open block opens its neighbour, and what was typed there is still there.
  await block(0).getByRole("button", { name: "Remove block" }).click();
  await expect(page.getByTestId("workout-item")).toHaveCount(1);
  await expect(block(0).getByLabel("Title")).toHaveValue("Second");
});

test("a closed block with an unfinished clock or benchmark opens on save", async ({ page }) => {
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/new?date=${addDays(await gymToday(), 45)}`, { waitUntil: "networkidle" });
  await page.getByLabel("Title").first().fill("Never saved");
  const add = page.getByRole("button", { name: "Add block", exact: true });
  const block = (n: number) => page.getByTestId("workout-item").nth(n);
  const save = page.getByRole("button", { name: "Save workout" });
  await add.click();
  await block(0).getByLabel("Title").fill("Finisher");
  await page.getByRole("radio", { name: "AMRAP" }).click();
  await add.click();
  await block(1).getByLabel("Title").fill("Row test");
  await page.getByRole("switch", { name: "Feeds a benchmark" }).click();
  await add.click();
  await block(2).getByLabel("Title").fill("Cool-down");

  await save.click();
  await expect(page.getByLabel("Length")).toBeFocused();
  await expect(block(0).getByLabel("Title")).toBeVisible();
  await page.getByLabel("Length").fill("12:00");

  await save.click();
  await expect(block(1).getByLabel("Title")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Row test" })).toContainText("also pick what is measured");
  await expect(page).toHaveURL(/workouts\/new/);
});

test("on a phone, logging and the clock are inside the open block", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "coach@furyco.test");
  await page.goto(`/admin/programming/workouts/new?date=${addDays(await gymToday(), 45)}`, { waitUntil: "networkidle" });
  await expect(page.getByLabel("Search exercises")).toBeHidden();
  await page.getByRole("button", { name: /^Exercise library/ }).click();
  await page.getByLabel("Search exercises").fill("dead");
  await page.getByRole("button", { name: /Deadlift/ }).click();
  const block = page.getByTestId("workout-item").first();
  await expect(block.getByRole("switch", { name: "Load" })).toHaveAttribute("aria-checked", "true");
  await block.getByRole("switch", { name: "RPE" }).click();
  await block.getByRole("radio", { name: "AMRAP" }).click();
  await block.getByLabel("Length").fill("12:00");
  await expect(block.getByText("AMRAP · 12:00").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save workout" })).toBeInViewport();
});
