import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as deleteAccount } from "@/app/api/account/delete/route";
import { POST } from "@/app/api/whoop/route";
import { seal, unseal } from "@/lib/whoop";
import { adminClient, localEnv, newAthlete } from "./local";
import { whoopStandIn } from "./whoop-stand-in";

const db = adminClient();
let whoop: Awaited<ReturnType<typeof whoopStandIn>>;
let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  whoop = await whoopStandIn();
  const { url, anonKey, serviceKey } = localEnv();
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    WHOOP_BASE_URL: whoop.url, WHOOP_CLIENT_ID: "whoop-id", WHOOP_CLIENT_SECRET: "whoop-secret",
  };
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { await whoop.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

type Athlete = Awaited<ReturnType<typeof newAthlete>>;
const headers = async (a: Athlete) => ({ authorization: `Bearer ${(await a.client.auth.getSession()).data.session!.access_token}` });
const ask = async (a: Athlete | null, body: object) => {
  const response = await POST(new Request("http://test/api/whoop", { method: "POST", headers: a ? await headers(a) : { authorization: "Bearer nobody" }, body: JSON.stringify(body) }));
  expect(response.headers.get("cache-control")).toBe("no-store");
  return { status: response.status, body: await response.json() };
};
const connected = async () => {
  const athlete = await newAthlete("whoop");
  expect(await ask(athlete, { action: "connect", code: "good-code" })).toEqual({ status: 200, body: { connected: true } });
  return athlete;
};
const row = async (a: Athlete) => (await db.from("whoop_connections").select("*").eq("user_id", a.id).maybeSingle().throwOnError()).data;
const runOut = (a: Athlete) => db.from("whoop_connections").update({ expires_at: new Date(0).toISOString() }).eq("user_id", a.id).throwOnError();
const today = { action: "workouts", start: "2026-12-27T06:00:00Z", end: "2026-12-28T06:00:00Z" };
const renewals = () => whoop.state.asked.filter((r) => r.form.get("grant_type") === "refresh_token").length;

describe("connecting", () => {
  it("is offered only once the gym has registered with WHOOP, and only to someone signed in", async () => {
    const athlete = await newAthlete("whoop");
    expect((await ask(athlete, { action: "status" })).body).toEqual({ available: true, connected: false });
    expect((await ask(null, { action: "status" })).status).toBe(401);
    vi.stubEnv("WHOOP_CLIENT_SECRET", "");
    expect((await ask(athlete, { action: "status" })).body).toEqual({ available: false, connected: false });
    expect((await ask(athlete, { action: "sign_in", state: "abcd1234" })).status).toBe(503);
    expect(whoop.state.asked).toEqual([]);
  });

  it("sends the member to WHOOP's page and back to the app, asking for no more than is shown", async () => {
    const url = new URL((await ask(await newAthlete("whoop"), { action: "sign_in", state: "abcd1234" })).body.url);
    expect(url.pathname).toBe("/oauth/oauth2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code", client_id: "whoop-id", redirect_uri: "hyroxgym://whoop/connected", scope: "offline read:workout read:recovery", state: "abcd1234",
    });
  });

  it("keeps the keys encrypted, out of everyone's reach", async () => {
    const athlete = await connected();
    expect((await ask(athlete, { action: "status" })).body.connected).toBe(true);
    const { tokens } = (await row(athlete))!;
    expect(tokens).not.toContain("access-");
    expect(unseal(tokens, athlete.id)).toEqual({ access: "access-1", refresh: "refresh-1" });
    expect(unseal(tokens, randomUUID())).toBeNull();
    expect((await athlete.client.from("whoop_connections").select("*")).error).not.toBeNull();
    expect((await athlete.client.rpc("forget_whoop", { p_user: athlete.id })).error).not.toBeNull();
  });

  it("says so when WHOOP does not accept the code", async () => {
    const athlete = await newAthlete("whoop");
    const reply = await ask(athlete, { action: "connect", code: "used-code" });
    expect(reply).toMatchObject({ status: 409, body: { error: "whoop_refused" } });
    expect(await row(athlete)).toBeNull();
  });
});

describe("reading", () => {
  const score = { strain: 12.3456, average_heart_rate: 148, max_heart_rate: 181, kilojoule: 1724, percent_recorded: 100 };

  it("passes on the day's workouts, and nothing else WHOOP sent", async () => {
    const athlete = await connected();
    const times = { start: "2026-12-27T14:00:00.000Z", end: "2026-12-27T15:00:00.000Z" };
    const [scored, waiting] = [randomUUID(), randomUUID()];
    whoop.state.workouts = [
      { id: scored, ...times, sport_name: "functional fitness", score_state: "SCORED", score },
      { id: waiting, ...times, score_state: "PENDING_SCORE" },
    ];
    expect((await ask(athlete, today)).body).toEqual({ workouts: [
      { id: scored, ...times, sport: "functional fitness", pending: false, strain: 12.3, average_heart_rate: 148, max_heart_rate: 181, calories: 412 },
      { id: waiting, ...times, sport: null, pending: true, strain: null, average_heart_rate: null, max_heart_rate: null, calories: null },
    ] });
    expect(Object.fromEntries(whoop.state.asked.at(-1)!.query)).toEqual({ start: today.start, end: today.end, limit: "25" });
  });

  it("does not let anyone read more than a day, or without connecting", async () => {
    const athlete = await connected();
    expect((await ask(athlete, { ...today, end: "2026-12-31T06:00:00Z" })).status).toBe(400);
    expect((await ask(await newAthlete("whoop"), today)).body.error).toBe("whoop_not_connected");
  });

  it("shows recovery only from today", async () => {
    const athlete = await connected();
    const since = "2026-12-27T06:00:00Z";
    const recovery = async (...records: object[]) => { whoop.state.recoveries = records; return (await ask(athlete, { action: "recovery", since })).body; };
    const morning = { created_at: "2026-12-27T13:10:00.000Z", score_state: "SCORED", score: { recovery_score: 66 } };
    expect(await recovery(morning)).toEqual({ recovery: 66 });
    expect(await recovery({ ...morning, created_at: "2026-12-26T13:10:00.000Z" })).toEqual({ recovery: null });
    expect(await recovery({ ...morning, score_state: "PENDING_SCORE", score: undefined })).toEqual({ recovery: null });
    expect(await recovery()).toEqual({ recovery: null });
  });

  it("tells a busy WHOOP from an unreachable one, and keeps the connection through both", async () => {
    const athlete = await connected();
    whoop.state.failWith = { status: 429 };
    expect(await ask(athlete, today)).toMatchObject({ status: 503, body: { error: "whoop_busy" } });
    whoop.state.failWith = { status: 500 };
    expect(await ask(athlete, today)).toMatchObject({ status: 502, body: { error: "whoop_unavailable" } });
    await runOut(athlete);
    expect((await ask(athlete, today)).body.error).toBe("whoop_unavailable");
    whoop.state.failWith = null;
    expect((await ask(athlete, today)).status).toBe(200);
  });
});

describe("keeping the connection", () => {
  it("renews the keys once when several requests need them", async () => {
    const athlete = await connected();
    await runOut(athlete);
    whoop.state.renewalDelayMs = 300;
    const replies = await Promise.all(Array.from({ length: 5 }, () => ask(athlete, today)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(renewals()).toBe(1);
    expect(unseal((await row(athlete))!.tokens, athlete.id)!.refresh).toBe("refresh-2");
  });

  it("takes over from a renewal that never finished", async () => {
    const athlete = await connected();
    await db.from("whoop_connections").update({ expires_at: new Date(0).toISOString(), renewing_until: new Date(Date.now() - 1000).toISOString() }).eq("user_id", athlete.id).throwOnError();
    expect((await ask(athlete, today)).status).toBe(200);
  });

  it("renews keys WHOOP cancelled early", async () => {
    const athlete = await connected();
    whoop.state.access.clear();
    const replies = await Promise.all(Array.from({ length: 5 }, () => ask(athlete, today)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(renewals()).toBe(1);
  });

  it("notices when the member ended it in WHOOP", async () => {
    const athlete = await connected();
    whoop.state.access.clear();
    whoop.state.refresh.clear();
    expect(await ask(athlete, today)).toMatchObject({ status: 409, body: { error: "whoop_not_connected" } });
    expect((await ask(athlete, { action: "status" })).body.connected).toBe(false);
  });

  it("does not disconnect anyone because the gym's own key is wrong", async () => {
    const athlete = await connected();
    await runOut(athlete);
    whoop.state.failWith = { status: 401, body: { error: "invalid_client" } };
    expect((await ask(athlete, today)).body.error).toBe("whoop_unavailable");
    expect(await row(athlete)).toMatchObject({ renewing_until: null });
  });

  it("starts over when the client secret was changed", async () => {
    const athlete = await connected();
    vi.stubEnv("WHOOP_CLIENT_SECRET", "another");
    expect((await ask(athlete, today)).body.error).toBe("whoop_not_connected");
    expect(await row(athlete)).toBeNull();
  });

  it("does not bring a connection back when it is ended during a renewal", async () => {
    const athlete = await connected();
    await runOut(athlete);
    whoop.state.renewalDelayMs = 400;
    const reading = ask(athlete, today);
    await vi.waitFor(() => expect(renewals()).toBe(1));
    await db.rpc("forget_whoop", { p_user: athlete.id }).throwOnError();
    expect((await reading).body.error).toBe("whoop_not_connected");
    expect(await row(athlete)).toBeNull();
    expect(whoop.state.access.size).toBe(0);
  });
});

describe("ending it", () => {
  it("disconnects here and at WHOOP", async () => {
    const athlete = await connected();
    expect((await ask(athlete, { action: "disconnect" })).body).toEqual({ connected: false });
    expect(await row(athlete)).toBeNull();
    expect(whoop.state.asked.at(-1)).toMatchObject({ method: "DELETE", path: "/developer/v2/user/access", authorization: "Bearer access-1" });
  });

  it("disconnects here even when WHOOP cannot be reached", async () => {
    const athlete = await connected();
    await runOut(athlete);
    whoop.state.failWith = { status: 500 };
    expect((await ask(athlete, { action: "disconnect" })).status).toBe(200);
    expect(await row(athlete)).toBeNull();
  });

  it("goes with the account", async () => {
    const athlete = await connected();
    const response = await deleteAccount(new Request("http://test/api/account/delete", { method: "POST", headers: await headers(athlete) }));
    expect(response.status).toBe(200);
    expect(await row(athlete)).toBeNull();
    expect(whoop.state.asked.at(-1)!.method).toBe("DELETE");
  });

  it("never writes a key or a reading to the log", async () => {
    const athlete = await connected();
    whoop.state.failWith = { status: 400, body: { error: "server_error", access_token: "access-secret" } };
    await runOut(athlete);
    await ask(athlete, today);
    await ask(athlete, { action: "disconnect" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/access-|refresh-|whoop-secret|good-code/);
  });
});

it("encrypts the same keys differently each time", () => {
  const keys = { access: "a", refresh: "b" };
  expect(seal(keys, "me")).not.toBe(seal(keys, "me"));
});
