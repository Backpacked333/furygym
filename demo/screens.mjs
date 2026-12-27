// Takes a picture of every page of the website, filled with the demo gym.
//   node demo/screens.mjs <folder>
import { execSync } from "node:child_process";
import { join } from "node:path";
import { chromium, fresh, prepared, signIn, SITE } from "./lib.mjs";

const out = fresh(process.argv[2] ?? "demo/out/web");
const sql = (q) => execSync(`docker exec -i supabase_db_furygym psql -qAt -U postgres`, { input: q }).toString().trim();
const id = (q) => sql(q).split("\n")[0];
const TODAY = "public.gym_today((select id from public.gyms where is_default))";
const member = id("select id from public.profiles where email = 'alex@furyco.test'");
const session = id(`select id from public.class_sessions where title = 'Morning Strength' and (starts_at at time zone (select timezone from public.gyms where is_default))::date = ${TODAY}`);
const workout = id(`select id from public.workouts where scheduled_date = ${TODAY} and track_id = (select id from public.tracks where slug = 'strength')`);
const program = id("select id from public.programs");

const STAFF = [
  ["dashboard", "/admin"], ["programming", "/admin/programming"], ["workout-editor", `/admin/programming/workouts/${workout}`], ["exercises", "/admin/exercises"],
  ["schedule", "/admin/schedule"], ["class-roster", `/admin/schedule/sessions/${session}`], ["athletes", "/admin/members"], ["athlete", `/admin/members/${member}`],
  ["online-programs", "/admin/programs"], ["online-program", `/admin/programs/${program}`], ["memberships", "/admin/memberships"], ["revenue", "/admin/reports"],
  ["plans-settings", "/admin/plans"], ["activity", "/admin/activity"], ["displays", "/admin/display"], ["check-in", "/admin/checkin"], ["hub", "/admin/hub"], ["community", "/admin/community"],
];
const PUBLIC = [["home", "/"], ["join", "/join"], ["sign-in", "/login"], ["program", "/programs/selection-prep-6"], ["support", "/support"], ["privacy", "/privacy"], ["terms", "/terms"], ["reset-password", "/reset-password?request=1"]];

const ai = await prepared();
const browser = await chromium.launch();
async function shoot(prefix, options, email, pages) {
  const context = await browser.newContext({ deviceScaleFactor: 2, colorScheme: "dark", ...options });
  if (email) await signIn(context, email);
  const page = await context.newPage();
  for (const [name, path] of pages) {
    const response = await page.goto(SITE + path, { waitUntil: "networkidle" });
    if (!response.ok()) throw new Error(`${path}: ${response.status()}`);
    // The loader picks a clock that makes it morning, and this copy runs on this computer. Neither
    // says anything about the product, so the pictures show what a gym would see.
    const zone = page.getByLabel("Timezone");
    if (await zone.count()) await zone.fill("America/Chicago");
    const link = page.getByTestId("display-url");
    if (await link.count()) await link.evaluate((el) => { el.textContent = el.textContent.replace("http://localhost:3000", "https://furyco.example"); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${prefix}-${name}.png`) });
    if (process.env.FULL) await page.screenshot({ path: join(out, `${prefix}-${name}-full.png`), fullPage: true });
  }
  await context.close();
}
const desk = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
await shoot("staff", desk, "owner@furyco.test", STAFF);
await shoot("member", desk, null, PUBLIC);
await shoot("member", desk, "alex@furyco.test", [["account", "/account"], ["purchase-done", "/checkout/success"]]);
await shoot("phone", phone, "coach@furyco.test", STAFF.filter(([n]) => ["dashboard", "schedule", "class-roster", "athlete", "check-in"].includes(n)));
await shoot("tv", { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, null, [["display", "/display/demo-display-token"]]);
await browser.close();
ai.close();
