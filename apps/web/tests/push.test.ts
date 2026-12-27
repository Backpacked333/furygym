import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/push/send/route";
import { sendPushes } from "@/lib/push/apns";
import { pushPayload, type Claimed } from "@/lib/push/message";
import { appleStandIn, newKey, readAuthorization } from "./apple-stand-in";
import { adminClient, localEnv, newAthlete } from "./local";

const key = newKey();
let apple: Awaited<ReturnType<typeof appleStandIn>>;
beforeAll(async () => { apple = await appleStandIn(); });
afterAll(() => apple.close());
beforeEach(() => {
  apple.sent.length = 0;
  apple.respond({ status: 200 });
  const { url, anonKey, serviceKey } = localEnv();
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    APNS_BASE_URL: apple.url, APNS_KEY_ID: "KEY1234567", APNS_TEAM_ID: "TEAM123456", APNS_BUNDLE_ID: "com.hyroxgym.athletics", APNS_PRIVATE_KEY: key.pem, PUSH_SECRET: "job-secret",
  };
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const phone = () => randomBytes(32).toString("hex");
const claimed = (fields: Partial<Claimed>) => ({
  id: "q", token: "t", sandbox: false, kind: "waitlist", expires_at: "2026-12-29T12:00:00Z", timezone: "America/Chicago", subject_id: "booking",
  session_id: "session", class_title: "CrossFit", starts_at: "2026-12-29T12:00:00Z", log_id: "log", workout_title: "Back Squat Day", ...fields,
}) as Claimed;

describe("the words", () => {
  it("give the class time on the gym's clock", () => {
    expect(pushPayload(claimed({}))).toEqual({
      aps: { alert: { title: "You’re in", body: "CrossFit, Tue, Dec 29 at 6:00 AM. Can’t make it? Cancel in the app." }, sound: "default" }, kind: "waitlist", id: "session",
    });
    // Already the next day in London, still Tuesday evening at the gym.
    expect(pushPayload(claimed({ starts_at: "2026-12-30T00:30:00Z" })).aps.alert.body).toContain("Tue, Dec 29 at 6:30 PM");
  });

  it("wake the app for a cancelled class, so it can drop its reminder", () => {
    expect(pushPayload(claimed({ kind: "cancelled" }))).toEqual({
      aps: { alert: { title: "Class cancelled", body: "CrossFit, Tue, Dec 29 at 6:00 AM." }, sound: "default", "content-available": 1 }, kind: "cancelled", id: "session",
    });
  });

  it("name the workout a coach replied about, and open that log", () => {
    expect(pushPayload(claimed({ kind: "reply" }))).toEqual({ aps: { alert: { title: "Your coach replied", body: "About Back Squat Day." }, sound: "default" }, kind: "reply", id: "log" });
  });

  it("fit in what Apple allows, however long the title", () => {
    const payload = pushPayload(claimed({ class_title: "🏋️ Très long ".repeat(500) }));
    expect(payload.aps.alert.body).toContain("…, Tue");
    expect(Buffer.byteLength(JSON.stringify(payload))).toBeLessThan(4096);
  });
});

describe("sending to Apple", () => {
  const push = (fields = {}) => ({ token: phone(), sandbox: false, expiresAt: "2026-12-29T12:00:00Z", collapseId: "booking-1", payload: pushPayload(claimed({})), ...fields });
  const send = async (...pushes: ReturnType<typeof push>[]) => {
    const results = new Map<string, string>();
    await sendPushes(pushes, async () => true, async (p, result) => { results.set(p.token, result); });
    return pushes.map((p) => results.get(p.token));
  };

  it("signs the request and says what it is for", async () => {
    const one = push();
    expect(await send(one)).toEqual(["sent"]);
    const [{ headers, token }] = apple.sent;
    expect(token).toBe(one.token);
    expect(headers).toMatchObject({ ":method": "POST", "apns-topic": "com.hyroxgym.athletics", "apns-push-type": "alert", "apns-priority": "10", "apns-collapse-id": "booking-1", "apns-expiration": String(Date.parse("2026-12-29T12:00:00Z") / 1000) });
    const signed = readAuthorization(headers.authorization, key.publicKey);
    expect(signed).toMatchObject({ alg: "ES256", kid: "KEY1234567", iss: "TEAM123456" });
    expect(Math.abs(signed.iat - Date.now() / 1000)).toBeLessThan(60);
  });

  it("uses the same signature again, as Apple refuses frequent new ones, and reads a key kept on one line", async () => {
    await send(push());
    vi.stubEnv("APNS_PRIVATE_KEY", key.pem.replace(/\n/g, "\\n"));
    await send(push(), push({ sandbox: true }));
    expect(new Set(apple.sent.map((p) => p.headers.authorization)).size).toBe(1);
    vi.stubEnv("APNS_KEY_ID", "OTHER12345");
    expect(await send(push())).toEqual(["sent"]);
    expect(readAuthorization(apple.sent.at(-1)!.headers.authorization, key.publicKey)).toMatchObject({ kid: "OTHER12345" });
  });

  it("gives every phone its own result", async () => {
    const pushes = Array.from({ length: 5 }, () => push());
    const answers = [{ status: 200 }, { status: 410, reason: "Unregistered" }, { status: 400, reason: "BadDeviceToken" }, { status: 503, reason: "ServiceUnavailable" }, { status: 403, reason: "InvalidProviderToken" }];
    apple.respond((token) => answers[pushes.findIndex((p) => p.token === token)]);
    expect(await send(...pushes)).toEqual(["sent", "gone", "gone", "503 ServiceUnavailable", "403 InvalidProviderToken"]);
  });

  it("signs again after Apple says the signature is too old", async () => {
    apple.respond({ status: 403, reason: "ExpiredProviderToken" });
    await send(push());
    await new Promise((r) => setTimeout(r, 1100));
    await send(push());
    expect(new Set(apple.sent.map((p) => p.headers.authorization)).size).toBe(2);
  });

  it("still sends the rest when one cannot be sent at all", async () => {
    expect(await send(push(), push({ payload: { broken: BigInt(1) } }), push())).toEqual(["sent", "Could not reach Apple", "sent"]);
  });

  it("leaves out what is no longer wanted, and holds back what could not be confirmed", async () => {
    const [wanted, unwanted, unknown] = [push(), push(), push()];
    const results: [string, string][] = [];
    await sendPushes([wanted, unwanted, unknown], async (p) => {
      if (p === unknown) throw new Error("database is away");
      return p === wanted;
    }, async (p, result) => { results.push([p.token, result]); });
    expect(apple.sent.map((p) => p.token)).toEqual([wanted.token]);
    expect(new Map(results)).toEqual(new Map([[wanted.token, "sent"], [unknown.token, "Could not confirm the phone"]]));
  });

  it("does not hang or throw when Apple cannot be reached or never answers", async () => {
    apple.respond("silence");
    expect(await send(push())).toEqual(["Apple took too long"]);
    vi.stubEnv("APNS_BASE_URL", "http://127.0.0.1:9");
    expect(await send(push(), push())).toEqual(["Could not reach Apple", "Could not reach Apple"]);
  });
});

describe("the job's route", () => {
  const run = (secret: string | null = "job-secret") => POST(new Request("http://localhost/api/push/send", { method: "POST", headers: secret ? { authorization: `Bearer ${secret}` } : {} }));
  const db = adminClient();

  /** An athlete with one phone and a coach's reply waiting to be sent. */
  async function waiting() {
    const athlete = await newAthlete("push");
    const token = phone();
    await athlete.client.rpc("register_push_device", { p_token: token }).throwOnError();
    const { data: gym } = await db.from("gyms").select("id").eq("is_default", true).single().throwOnError();
    const { data: workout } = await db.from("workouts").insert({ gym_id: gym!.id, title: `Workout ${randomUUID()}`, status: "published", publish_at: "2026-11-01T00:00:00Z" }).select("id, title").single().throwOnError();
    const { data: log } = await db.from("workout_logs").insert({ gym_id: gym!.id, user_id: athlete.id, workout_id: workout!.id, performed_on: "2026-12-01" }).select("id").single().throwOnError();
    await db.from("coach_feedback").insert({ log_id: log!.id, body: "Private words" }).throwOnError();
    const row = async () => (await db.from("push_queue").select("result, done_at, attempts").eq("token", token).maybeSingle().throwOnError()).data;
    return { athlete, token, title: workout!.title, log: log!.id, row };
  }
  const mine = (token: string) => apple.sent.filter((p) => p.token === token);

  it("turns away anyone without the secret, and everyone when none is set", async () => {
    const { token, row } = await waiting();
    for (const wrong of [null, "", "job-secre", "job-secret2"]) expect((await run(wrong)).status).toBe(401);
    vi.stubEnv("PUSH_SECRET", "");
    for (const wrong of [null, "", "undefined", "null"]) expect((await run(wrong)).status).toBe(401);
    expect(mine(token)).toEqual([]);
    expect(await row()).toMatchObject({ attempts: 0 });
  });

  it("leaves the queue alone until Apple's key is set", async () => {
    const { row } = await waiting();
    vi.stubEnv("APNS_PRIVATE_KEY", "");
    expect((await run()).status).toBe(503);
    expect(await row()).toMatchObject({ attempts: 0, done_at: null });
  });

  it("sends what is waiting once, however many runs overlap", async () => {
    const all = await Promise.all(Array.from({ length: 4 }, waiting));
    const answers = await Promise.all([run(), run(), run()]);
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    await run();
    for (const { token, title, log, row } of all) {
      expect(mine(token)).toHaveLength(1);
      expect(mine(token)[0].payload).toMatchObject({ kind: "reply", id: log, aps: { alert: { body: `About ${title}.` } } });
      expect(await row()).toMatchObject({ result: "sent", attempts: 1 });
    }
    expect(JSON.stringify(apple.sent.map((p) => p.payload))).not.toContain("Private words");
  });

  it("sends nothing meant for one athlete to a phone that changes hands once the run has started", async () => {
    const [shared, signedOut, kept] = [await waiting(), await waiting(), await waiting()];
    const next = await newAthlete("next");
    // The moment after the queue is read, and before anything has gone to Apple.
    const real = globalThis.fetch;
    let changed = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const answer = await real(input, init);
      if (!changed && String(input instanceof Request ? input.url : input).endsWith("/rpc/claim_push")) {
        changed = true;
        await next.client.rpc("register_push_device", { p_token: shared.token }).throwOnError();
        await signedOut.athlete.client.rpc("remove_push_device", { p_token: signedOut.token }).throwOnError();
      }
      return answer;
    });
    expect((await run()).status).toBe(200);
    expect(changed).toBe(true);
    expect([shared, signedOut, kept].map((a) => mine(a.token).length)).toEqual([0, 0, 1]);
    expect(await shared.row()).toMatchObject({ result: "skipped", attempts: 1 });
    expect(await signedOut.row()).toBeNull();
    expect(await kept.row()).toMatchObject({ result: "sent" });
  });

  it("keeps what failed for later, forgets phones that are gone, and logs no phone or name", async () => {
    const [busy, gone] = [await waiting(), await waiting()];
    apple.respond((token) => (token === gone.token ? { status: 410, reason: "Unregistered" } : { status: 503, reason: "ServiceUnavailable" }));
    const body = await (await run()).json();
    expect(body.failed).toBeGreaterThanOrEqual(1);
    expect(await busy.row()).toMatchObject({ result: "503 ServiceUnavailable", done_at: null, attempts: 1 });
    expect((await db.from("push_devices").select("token").eq("token", gone.token).throwOnError()).data).toEqual([]);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("503 ServiceUnavailable");
    for (const secret of [busy.token, gone.token, busy.title, busy.athlete.email]) expect(logged).not.toContain(secret);
  });
});
