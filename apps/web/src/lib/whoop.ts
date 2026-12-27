import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import type { createAdminClient } from "@/lib/supabase/server";

// The only file that talks to WHOOP. What it reads goes straight back to the member who asked: it is
// never stored, logged, cached or passed to the AI features, which WHOOP's API terms do not allow.

type Db = ReturnType<typeof createAdminClient>;
type Tokens = { access: string; refresh: string };

/** What went wrong, in terms of what the member can do about it. */
export class WhoopError extends Error {
  constructor(readonly code: "not_connected" | "refused" | "busy" | "unavailable") { super(`whoop_${code}`); }
}

// Workouts and recovery are what the app shows. "offline" keeps the connection after the first hour.
const SCOPE = "offline read:workout read:recovery";
const TIMEOUT_MS = 10_000;
/** Renewed this long before it ends, so a key never runs out on its way to WHOOP. */
const MARGIN_MS = 60_000;
/** Longer than a renewal can take, so a crashed one does not block the next for long. */
const RENEWAL_MS = 2 * TIMEOUT_MS;

const base = () => process.env.WHOOP_BASE_URL || "https://api.prod.whoop.com";
const app = () => env.whoop ?? (() => { throw new WhoopError("unavailable"); })();
/** Must match a redirect URL registered with WHOOP. Goes to the iPhone app, never through a web page. */
const redirectUri = () => `${env.iosAppScheme}://whoop/connected`;

// MARK: keys at rest

const lock = () => Buffer.from(hkdfSync("sha256", app().clientSecret, "", "hyrox-whoop-tokens", 32));

/** Tied to the member, so a row copied onto someone else's account cannot be opened. */
export function seal(tokens: Tokens, user: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", lock(), iv).setAAD(Buffer.from(user));
  const text = Buffer.concat([cipher.update(JSON.stringify(tokens)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]).toString("base64");
}

/** Null when it cannot be opened: the client secret was changed. */
export function unseal(sealed: string, user: string): Tokens | null {
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", lock(), raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(user)).setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString());
  } catch {
    return null;
  }
}

// MARK: requests

async function call(path: string, init: RequestInit) {
  let response: Response;
  try {
    response = await fetch(`${base()}${path}`, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new WhoopError("unavailable");
  }
  if (response.status === 429) throw new WhoopError("busy");
  if (response.status >= 500) throw new WhoopError("unavailable");
  return response;
}

const granted = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1), expires_in: z.number().positive() });

async function grant(fields: Record<string, string>) {
  const { clientId, clientSecret } = app();
  const response = await call("/oauth/oauth2/token", { method: "POST", body: new URLSearchParams({ ...fields, client_id: clientId, client_secret: clientSecret }) });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: null }));
    // The code was used or the connection has ended. Anything else, such as a wrong client secret, is
    // not the member's doing and must not cost them their connection.
    if (error === "invalid_grant") throw new WhoopError("refused");
    console.error("WHOOP refused a key request", response.status, typeof error === "string" ? error.slice(0, 40) : "");
    throw new WhoopError("unavailable");
  }
  const parsed = granted.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new WhoopError("unavailable");
  const { access_token: access, refresh_token: refresh, expires_in } = parsed.data;
  return { tokens: { access, refresh }, expiresAt: new Date(Date.now() + expires_in * 1000).toISOString() };
}

const revoke = (access: string) => call("/developer/v2/user/access", { method: "DELETE", headers: { Authorization: `Bearer ${access}` } });

// MARK: connecting

/** WHOOP's own page, where the member signs in and agrees. `state` comes back unchanged for the app to check. */
export function signInUrl(state: string) {
  const query = new URLSearchParams({ response_type: "code", client_id: app().clientId, redirect_uri: redirectUri(), scope: SCOPE, state });
  return `${base()}/oauth/oauth2/auth?${query}`;
}

export async function connect(db: Db, user: string, code: string) {
  const { tokens, expiresAt } = await grant({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  const { error } = await db.from("whoop_connections").upsert({ user_id: user, version: randomUUID(), tokens: seal(tokens, user), expires_at: expiresAt, renewing_until: null });
  if (error) throw new Error(`could not save a WHOOP connection: ${error.message}`);
}

export async function isConnected(db: Db, user: string) {
  const { data, error } = await db.from("whoop_connections").select("user_id").eq("user_id", user).maybeSingle();
  if (error) throw new Error(`could not read a WHOOP connection: ${error.message}`);
  return data !== null;
}

export async function disconnect(db: Db, user: string) {
  const end = await prepareToEnd(db, user);
  const { error } = await db.rpc("forget_whoop", { p_user: user });
  if (error) throw new Error(`could not remove a WHOOP connection: ${error.message}`);
  await end();
}

/** Call the result once the connection is gone from here. It then ends on WHOOP's side too, if WHOOP can be reached. */
export async function prepareToEnd(db: Db, user: string) {
  const access = env.whoop ? await keys(db, user).then((k) => k.access, () => null) : null;
  return async () => {
    if (access) await revoke(access).catch(() => console.error("WHOOP could not be told about a disconnection"));
  };
}

// MARK: keeping the connection

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A key that works now. Renewing cancels the old pair, so requests at the same time take turns. */
async function keys(db: Db, user: string): Promise<{ access: string; version: string }> {
  const deadline = Date.now() + RENEWAL_MS;
  for (;;) {
    const { data: row, error } = await db.from("whoop_connections").select("tokens, version, expires_at").eq("user_id", user).maybeSingle();
    if (error) throw new Error(`could not read a WHOOP connection: ${error.message}`);
    if (!row) throw new WhoopError("not_connected");
    const tokens = unseal(row.tokens, user);
    if (!tokens) {
      await db.from("whoop_connections").delete().eq("user_id", user).eq("version", row.version).throwOnError();
      throw new WhoopError("not_connected");
    }
    if (Date.parse(row.expires_at) - MARGIN_MS > Date.now()) return { access: tokens.access, version: row.version };

    // Taken only if nobody else has it and the keys are still the ones just read.
    const now = new Date();
    const { data: mine } = await db.from("whoop_connections").update({ renewing_until: new Date(now.getTime() + RENEWAL_MS).toISOString() })
      .eq("user_id", user).eq("version", row.version).or(`renewing_until.is.null,renewing_until.lt.${now.toISOString()}`).select("user_id").throwOnError();
    if (mine.length) return renew(db, user, row.version, tokens.refresh);
    if (Date.now() > deadline) throw new WhoopError("busy");
    await wait(250);
  }
}

async function renew(db: Db, user: string, version: string, refresh: string) {
  // Only while the row still holds the pair being renewed: they may disconnect or reconnect meanwhile.
  try {
    const { tokens, expiresAt } = await grant({ grant_type: "refresh_token", refresh_token: refresh, scope: "offline" });
    const next = randomUUID();
    const { data: saved } = await db.from("whoop_connections").update({ version: next, tokens: seal(tokens, user), expires_at: expiresAt, renewing_until: null })
      .eq("user_id", user).eq("version", version).select("user_id").throwOnError();
    if (!saved.length) {
      await revoke(tokens.access).catch(() => {});
      throw new WhoopError("not_connected");
    }
    return { access: tokens.access, version: next };
  } catch (error) {
    if (error instanceof WhoopError && error.code === "refused") {
      // Ended on WHOOP's side. What they shared stays, as they did not ask here to remove it.
      await db.from("whoop_connections").delete().eq("user_id", user).eq("version", version).throwOnError();
      throw new WhoopError("not_connected");
    }
    await db.from("whoop_connections").update({ renewing_until: null }).eq("user_id", user).eq("version", version);
    throw error;
  }
}

// MARK: reading

async function read(db: Db, user: string, path: string) {
  const get = ({ access }: { access: string }) => call(`/developer${path}`, { headers: { Authorization: `Bearer ${access}` } });
  const held = await keys(db, user);
  let response = await get(held);
  if (response.status === 401) {
    // Cancelled before its time. Renewing tells whether the whole connection has ended. Not if another
    // request has renewed it since: doing it again would cut that one off.
    await db.from("whoop_connections").update({ expires_at: new Date(0).toISOString() }).eq("user_id", user).eq("version", held.version).throwOnError();
    response = await get(await keys(db, user));
  }
  if (response.status === 401 || response.status === 403) throw new WhoopError("refused");
  if (!response.ok) throw new WhoopError("unavailable");
  return response.json().catch(() => { throw new WhoopError("unavailable"); });
}

const workouts = z.object({
  records: z.array(z.object({
    id: z.string(), start: z.string(), end: z.string(), sport_name: z.string().nullish(), score_state: z.string(),
    score: z.object({ strain: z.number(), average_heart_rate: z.number(), max_heart_rate: z.number(), kilojoule: z.number() }).nullish(),
  })),
});

/** Everything WHOOP recorded that touches these hours. */
export async function workoutsBetween(db: Db, user: string, start: string, end: string) {
  const parsed = workouts.safeParse(await read(db, user, `/v2/activity/workout?${new URLSearchParams({ start, end, limit: "25" })}`));
  if (!parsed.success) throw new WhoopError("unavailable");
  return parsed.data.records.map(({ id, start, end, sport_name, score_state, score }) => ({
    id, start, end, sport: sport_name ?? null, pending: score_state === "PENDING_SCORE",
    strain: score ? Math.round(score.strain * 10) / 10 : null,
    average_heart_rate: score?.average_heart_rate ?? null, max_heart_rate: score?.max_heart_rate ?? null,
    calories: score ? Math.round(score.kilojoule / 4.184) : null,
  }));
}

const recoveries = z.object({
  records: z.array(z.object({ created_at: z.string(), score_state: z.string(), score: z.object({ recovery_score: z.number() }).nullish() })),
});

/** This morning's recovery, or null when there is none since `since`. */
export async function recoverySince(db: Db, user: string, since: string) {
  const parsed = recoveries.safeParse(await read(db, user, `/v2/recovery?${new URLSearchParams({ limit: "1" })}`));
  if (!parsed.success) throw new WhoopError("unavailable");
  const latest = parsed.data.records[0];
  return latest?.score && Date.parse(latest.created_at) >= Date.parse(since) ? Math.round(latest.score.recovery_score) : null;
}
