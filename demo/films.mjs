// Records walkthroughs of the website as MP4 files.
//   node demo/films.mjs <folder> [name …]
import { execSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { chromium, film, fresh, prepared, signIn } from "./lib.mjs";

const out = fresh(process.argv[2] ?? "demo/out/films");
const only = process.argv.slice(3);
const sql = (q) => execSync("docker exec -i supabase_db_furygym psql -qAt -U postgres", { input: q }).toString().trim().split("\n")[0];
const DESK = { width: 1440, height: 900 };
const nav = (page, name) => page.getByRole("link", { name, exact: true }).first();

const ai = await prepared();
const browser = await chromium.launch();
const signedIn = async (email, size = DESK) => {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1.5, colorScheme: "dark" });
  if (email) await signIn(context, email);
  return context;
};

const FILMS = {
  async "coach-writes-a-workout"(file) {
    sql("delete from public.workouts where title = 'Lower Body Builder'; delete from public.ai_usage");
    const context = await signedIn("coach@furyco.test");
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin/programming"); await d.roll();
      await d.go(nav(page, "New workout"), /workouts\/new/);
      await d.click(page.getByRole("button", { name: "Import", exact: true }));
      const box = page.getByLabel("Workout text");
      await d.type(box, "Lower Body Builder\nBack squat 5x5 @ 75-80%, rest 2:30\nAMRAP 12: 10 KB swings, 8 burpees, 200 m run\nFarmer carry 4 x 40 m", 22);
      await d.click(page.getByRole("button", { name: "Add blocks" }), 0);
      await page.getByText("Added 3 blocks below.").waitFor(); await d.pause(1500);
      const item = (n) => page.getByTestId("workout-item").nth(n);
      await d.show(item(0), 0.45); await d.pause(1500);
      for (const n of [0, 1, 2]) {
        const right = item(n).getByRole("button", { name: "Looks right" });
        if (!(await right.isVisible())) await d.click(item(n).getByRole("button").first(), 500);
        await d.click(right, 1100);
      }
      await d.point(page.getByLabel("Track")); await page.getByLabel("Track").selectOption({ label: "Strength" }); await d.pause(900);
      await d.click(page.getByRole("radio", { name: /Publish now/ }), 900);
      await d.click(page.getByRole("button", { name: "Save workout" }), 0);
      await page.waitForURL(/programming\?week/); await d.pause(1200);
      await d.point(page.getByText("Lower Body Builder").first()); await d.pause(1800);
    });
    await context.close();
  },

  async "coach-runs-the-day"(file) {
    const context = await signedIn("coach@furyco.test");
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin"); await d.roll(); await d.pause(1500);
      await d.show(page.getByRole("heading", { name: "Needs review" }), 0.1); await d.pause(1300);
      await d.go(page.getByRole("link", { name: /Morning Strength/ }).first(), /sessions\//);
      await d.pause(800);
      await d.click(page.getByRole("button", { name: "Check in", exact: true }).first(), 2000);
      await d.go(nav(page, "Dashboard"), /\/admin$/);
      const priya = page.locator("li", { hasText: "Priya Shah" }).getByRole("link", { name: "Reply" });
      await d.go(priya, /members\//);
      await d.show(page.getByRole("heading", { name: "Recent training" }), 0.12); await d.pause(1000);
      await d.click(page.getByRole("button", { name: "Draft reply" }).first(), 0);
      const reply = page.getByLabel("Feedback on this session").first();
      await page.waitForFunction(() => document.querySelector('textarea[name="body"]')?.value.length > 20); await d.pause(2200);
      await d.click(reply, 200); await page.keyboard.press("Control+End");
      for (const c of " Proud of you!") { await page.keyboard.type(c); await d.pause(45); }
      await d.pause(500);
      await d.click(page.getByRole("button", { name: "Send" }).first(), 2600);
    });
    await context.close();
  },

  async "owner-checks-the-business"(file) {
    const context = await signedIn("owner@furyco.test");
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin"); await d.roll(); await d.pause(1200);
      await d.point(page.getByText("Tyler Boone").first()); await d.pause(1200);
      await d.go(nav(page, "Memberships"), /memberships/);
      await d.click(page.getByRole("link", { name: "Past due", exact: true }).first(), 1800);
      await d.go(nav(page, "Revenue"), /reports/); await d.pause(1500);
      await d.show(page.getByRole("heading", { name: "Payouts" }), 0.3); await d.pause(1300);
      await d.click(page.getByRole("link", { name: "Refunds", exact: true }).first(), 1800);
      await d.go(nav(page, "Athletes"), /members/);
      await d.type(page.getByPlaceholder("Search by name or email"), "rivera", 90); await page.keyboard.press("Enter"); await d.pause(1600);
      await d.go(page.getByRole("link", { name: /Alex Rivera/ }).first(), /members\//);
      await d.show(page.getByRole("heading", { name: "Personal records" }), 0.3); await d.pause(1600);
      await d.go(nav(page, "Activity"), /activity/); await d.pause(1000);
    });
    await context.close();
  },

  async "online-programs"(file) {
    const context = await signedIn("owner@furyco.test");
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin/programs"); await d.roll();
      await d.go(page.getByRole("link", { name: /Selection Prep/ }).first(), /programs\//); await d.pause(900);
      await d.show(page.getByRole("heading", { name: /Enrolled athletes/ }), 0.2); await d.pause(2000);
      await d.show(page.getByRole("heading", { name: "Program calendar" }), 0.1);
      await d.go(page.getByRole("link", { name: /W1 D2/ }).first(), /workouts\//); await d.pause(1500);
    });
    await context.close();
  },

  async "member-website"(file) {
    const context = await signedIn(null);
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/"); await d.roll();
      await d.show(page.getByRole("heading", { name: "Gym memberships" }), 0.4); await d.pause(1200);
      await d.go(page.getByRole("link", { name: /Selection Prep/ }).first(), /programs\/selection/); await d.pause(1500);
      await d.go(page.getByRole("link", { name: "Create account" }).first(), /join/, 800);
      await d.type(page.getByLabel("Full name"), "Robin Hayes", 60);
      await d.type(page.getByLabel("Email"), "robin.hayes@example.com", 40);
      await d.type(page.getByLabel("Password"), "a-long-password", 40);
      await d.point(page.getByRole("button", { name: "Create account" }));
    });
    await context.close();
  },

  async "gym-tv"(file) {
    const context = await signedIn("coach@furyco.test");
    sql("update public.gym_secrets set display_seen_at = now(); update public.display_state set message = null");
    const parts = [file.replace(".mp4", "-1.mp4"), file.replace(".mp4", "-2.mp4")];
    await film(context, parts[0], DESK, async (d) => {
      const { page } = d;
      await d.open("/admin/display");
      await page.getByTestId("display-url").evaluate((el) => { el.textContent = el.textContent.replace("http://localhost:3000", "https://furyco.example"); });
      await d.roll();
      await d.type(page.getByLabel("Message banner"), "Holiday hours: open gym until 8 PM", 45);
      await d.click(page.getByRole("button", { name: "Update display" }), 2000);
    });
    await context.close();
    const tv = await signedIn(null, { width: 1920, height: 1080 });
    await film(tv, parts[1], { width: 1920, height: 1080, scale: 1.125 }, async (d) => {
      await d.open("/display/demo-display-token"); await d.page.mouse.move(-50, -50);
      await d.page.addStyleTag({ content: "#demo-cursor{display:none}" });
      // The day's workouts take turns. Start when the one with results comes round.
      const results = d.page.getByTestId("display-results");
      if (await results.isVisible()) await results.waitFor({ state: "hidden", timeout: 60_000 });
      await results.waitFor({ timeout: 60_000 });
      await d.roll(); await d.pause(6000);
    });
    await tv.close();
    // One film: the console, then what the room sees.
    const run = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", parts[0], "-i", parts[1], "-filter_complex",
      "[0:v]scale=2160:1350,setsar=1,fps=30[a];[1:v]scale=2160:-2,pad=2160:1350:0:(oh-ih)/2:black,setsar=1,fps=30[b];[a][b]concat=n=2:v=1[v]", "-map", "[v]",
      "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { stdio: "inherit" });
    parts.forEach((p) => rmSync(p, { force: true }));
    if (run.status) throw new Error("could not join the two parts");
  },

  async "community-care"(file) {
    const context = await signedIn("coach@furyco.test");
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin"); await d.roll();
      await d.go(nav(page, "Community"), /community/);
      const report = page.getByTestId("community-report").first();
      await d.point(report); await d.pause(1800);
      await d.click(report.getByRole("button", { name: "Take down" }), 0);
      await page.getByText("Nothing has been reported.").waitFor(); await d.pause(1500);
      await d.type(page.getByLabel("Word or phrase"), "for sale", 70);
      await d.click(page.getByRole("button", { name: "Add", exact: true }), 0);
      await page.getByTestId("community-word").first().waitFor(); await d.pause(1500);
      await d.show(page.getByTestId("community-item").nth(5), 0.3); await d.pause(1800);
    });
    await context.close();
  },

  async "front-desk-check-in"(file) {
    const context = await signedIn("coach@furyco.test");
    const waiting = "from public.bookings b join public.class_sessions s on s.id = b.session_id where b.status = 'booked' and s.title = 'Morning Strength' and s.starts_at < now() + interval '1 hour' and s.starts_at > now() - interval '30 minutes'";
    const people = execSync("docker exec -i supabase_db_furygym psql -qAt -U postgres", { input: `select b.user_id ${waiting} limit 2` }).toString().trim().split("\n");
    // The code each athlete's phone would show at this moment.
    const code = (user) => `FC1:${user}:` + sql(`insert into public.checkin_secrets (user_id, secret) values ('${user}', encode(extensions.gen_random_bytes(16), 'hex')) on conflict do nothing;
      select private.checkin_code(secret, floor(extract(epoch from now()) / 30)::bigint) from public.checkin_secrets where user_id = '${user}'`);
    await film(context, file, DESK, async (d) => {
      const { page } = d;
      await d.open("/admin/checkin"); await d.roll(); await d.pause(600);
      for (const person of people) {
        await page.getByLabel("Check-in code").fill(code(person)); await page.keyboard.press("Enter");
        await d.pause(3000);
      }
      await d.go(nav(page, "Classes"), /schedule/, 600);
      await d.go(page.locator("tr", { hasText: "Morning Strength" }).getByRole("link", { name: "Roster" }).first(), /sessions/); await d.pause(1500);
    });
    await context.close();
  },
};
for (const [name, make] of Object.entries(FILMS)) {
  if (only.length && !only.includes(name)) continue;
  console.log(name);
  await make(join(out, `${name}.mp4`));
}
await browser.close();
ai.close();
