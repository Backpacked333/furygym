// Helpers for recording the website: a stand-in for the AI service, sign-in, and a smooth recorder.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const { chromium } = createRequire(import.meta.url)("playwright");
export const SITE = process.env.DEMO_SITE ?? "http://localhost:3000";

const EMPTY = { section: "", title: "", movement: "", prescription: "", scaling: "", notes: "", log: [], clock: "none", clock_seconds: null, clock_rounds: null, clock_rest_seconds: null, sets: null, reps: null, percent_low: null, percent_high: null, set_rest_seconds: null };
const WORKOUT = {
  title: "Lower Body Builder", overview: "Heavy squats, then a 12 minute grind.", unclear: [],
  blocks: [
    { ...EMPTY, section: "Strength", title: "Back Squat", movement: "Back Squat", prescription: "5 x 5 @ 75-80%\nRest 2:30", scaling: "Goblet squat for newer athletes", log: ["load", "reps"], sets: 5, reps: 5, percent_low: 75, percent_high: 80, set_rest_seconds: 150 },
    { ...EMPTY, section: "Conditioning", title: "12-Minute AMRAP", prescription: "10 kettlebell swings\n8 burpees\n200 m run", scaling: "Row 250 m instead of the run", log: ["reps"], clock: "amrap", clock_seconds: 720 },
    { ...EMPTY, section: "Accessory", title: "Farmer Carry", movement: "Farmer Carry", prescription: "4 x 40 m, heavy", log: ["load", "distance"], sets: 4, set_rest_seconds: 60 },
  ],
};
const REPLY = "That was strong work today. Your last set moved as well as your first, so let's add five pounds next week and keep the same rest. Tell me if the grip gives out before your legs do.";

/** Plays the AI service with prepared answers, because the demo has no key. */
export function prepared(port = 4010, delay = 1800) {
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (c) => (raw += c)).on("end", () => {
      const value = raw.includes('"blocks"') ? WORKOUT : { reply: REPLY };
      setTimeout(() => response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        id: "msg_demo", type: "message", role: "assistant", model: "demo", stop_reason: "end_turn", stop_sequence: null,
        content: [{ type: "text", text: JSON.stringify(value) }], usage: { input_tokens: 1, output_tokens: 1 },
      })), delay);
    });
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server)));
}

export async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${SITE}/login`);
  await page.getByLabel("Email").first().fill(email);
  await page.getByLabel("Password").fill("HyroxDemo123!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !/login/.test(u.pathname));
  await page.close();
}

const CURSOR = `(() => {
  if (window.top !== window || document.getElementById('demo-cursor')) return;
  const el = document.createElement('div'); el.id = 'demo-cursor';
  el.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:26px;height:26px;pointer-events:none;transform:translate(-100px,-100px);transition:opacity .2s';
  el.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8-6.2 1.6L9.6 18.6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const add = () => document.documentElement.appendChild(el);
  document.documentElement ? add() : addEventListener('DOMContentLoaded', add);
  const at = JSON.parse(sessionStorage.getItem('demo-cursor') || '[720,450]');
  const put = (x, y) => { el.style.transform = 'translate(' + (x - 5) + 'px,' + (y - 3) + 'px)'; sessionStorage.setItem('demo-cursor', JSON.stringify([x, y])); };
  put(...at);
  addEventListener('mousemove', (e) => put(e.clientX, e.clientY), true);
  addEventListener('mousedown', (e) => { const r = document.createElement('div');
    r.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;border:2px solid #ff4245;width:12px;height:12px;left:' + (e.clientX - 8) + 'px;top:' + (e.clientY - 8) + 'px';
    document.documentElement.appendChild(r); r.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(4)', opacity: 0 }], { duration: 450, easing: 'ease-out' }).onfinish = () => r.remove(); }, true);
})()`;

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** A page that moves, types and scrolls at a pace people can follow, filmed frame by frame. */
export async function film(context, file, { width, height, scale = 1.5 }, scene) {
  const page = await context.newPage();
  await page.addInitScript(CURSOR);
  let mouse = [width / 2, height / 2];
  const frames = [];
  const cdp = await context.newCDPSession(page);
  const dir = mkdtempSync(join(tmpdir(), "film-"));
  let filming = false, ended = 0;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (!filming) return;
    const name = join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
    writeFileSync(name, Buffer.from(data, "base64"));
    frames.push([name, metadata.timestamp]);
  });
  const visible = async (target) => { await target.waitFor({ state: "visible", timeout: 20_000 }); return target; };
  const d = {
    page, pause,
    /** Opens a page off camera until the first call to roll(). */
    open: async (path) => { await page.goto(`${SITE}${path}`, { waitUntil: "networkidle" }); await pause(300); },
    roll: async () => {
      filming = true;
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: width * scale, maxHeight: height * scale, everyNthFrame: 1 });
      await pause(1200);
    },
    moveTo: async (x, y, ms = 700) => {
      const [fx, fy] = mouse; const steps = Math.max(8, Math.round(ms / 16));
      for (let i = 1; i <= steps; i++) { const t = ease(i / steps); await page.mouse.move(fx + (x - fx) * t, fy + (y - fy) * t); await pause(ms / steps - 2); }
      mouse = [x, y];
    },
    /** Scrolls until the target sits comfortably in view. */
    show: async (target, where = 0.4) => {
      await visible(target);
      await target.evaluate((el, w) => {
        let box = el.parentElement;
        while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
        const s = box ?? document.scrollingElement; const top = box ? box.getBoundingClientRect().top : 0;
        const r = el.getBoundingClientRect(); const view = box ? box.clientHeight : innerHeight;
        const to = Math.max(0, Math.min(s.scrollHeight - view, s.scrollTop + r.top - top - view * w + Math.min(r.height, view * 0.6) / 2)); const from = s.scrollTop;
        if (Math.abs(to - from) < 40) return;
        return new Promise((ok) => { const t0 = performance.now(); const ms = Math.min(1500, 500 + Math.abs(to - from) * 0.8);
          const go = (now) => { const t = Math.min(1, (now - t0) / ms); s.scrollTop = from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2); t < 1 ? requestAnimationFrame(go) : ok(); }; requestAnimationFrame(go); });
      }, where);
      await pause(350);
    },
    point: async (target, ms) => {
      let box = await (await visible(target)).boundingBox();
      if (box.y < 0 || box.y + Math.min(box.height, 60) > height - 20) { await d.show(target); box = await target.boundingBox(); }
      await d.moveTo(box.x + Math.min(box.width / 2, 160), box.y + Math.min(box.height / 2, 40), ms);
    },
    click: async (target, after = 900) => { await d.point(target); await pause(180); await page.mouse.down(); await pause(60); await page.mouse.up(); await pause(after); },
    type: async (target, text, each = 45) => { await d.click(target, 200); for (const c of text) { await page.keyboard.type(c); await pause(each); } await pause(400); },
    /** Follows a link and waits for the page behind it. */
    go: async (target, path, after = 1500) => { await d.click(target, 0); await page.waitForURL(path); await page.waitForLoadState("networkidle").catch(() => {}); await pause(after); },
  };
  page.setDefaultTimeout(20_000);
  try {
    await scene(d);
    await pause(1200);
  } finally {
    filming = false;
    ended = Date.now() / 1000;
    await cdp.send("Page.stopScreencast").catch(() => {});
  }
  // The browser only sends a frame when something changed, so each one is held until the next.
  const list = frames.map(([name, at], i) => `file '${name}'\nduration ${Math.max(0.001, (frames[i + 1]?.[1] ?? Math.max(ended, at + 1)) - at).toFixed(4)}`).join("\n");
  writeFileSync(join(dir, "list.txt"), `${list}\nfile '${frames.at(-1)[0]}'\n`);
  const run = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", `fps=30,scale=${Math.round(width * scale / 2) * 2}:-2:flags=lanczos,format=yuv420p`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-movflags", "+faststart", file], { stdio: "inherit" });
  rmSync(dir, { recursive: true });
  await page.close();
  if (run.status) throw new Error(`ffmpeg failed for ${file}`);
}

export const fresh = (dir) => { mkdirSync(dir, { recursive: true }); return dir; };
