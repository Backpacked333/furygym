import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as sendEvents } from "@/app/api/vision/events/route";
import { GET as getFace, PUT as putFace } from "@/app/api/vision/face/route";
import { GET as getRoster } from "@/app/api/vision/roster/route";
import type { Database } from "@/lib/database.types";
import { boxKey, boxStatus, isJpeg, MAX_EVENTS, MAX_PHOTO_BYTES, sealPhoto, STARTER_WORDING, unsealPhoto } from "@/lib/vision";
import { adminClient, localEnv, newAthlete } from "./local";

const db = adminClient();
const tag = Date.now().toString(36);
let gym: string;
let key: string;
let owner: Awaited<ReturnType<typeof staff>>;
let coach: Awaited<ReturnType<typeof staff>>;

async function staff(email: string) {
  const env = localEnv();
  const client = createClient<Database>(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: "FuryDemo123!" });
  if (error) throw error;
  return client;
}

type Athlete = Awaited<ReturnType<typeof newAthlete>>;
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const codeFor = (secret: string) => createHmac("sha256", secret).update(String(Math.floor(Date.now() / 30_000))).digest("hex").slice(0, 10);
const bearer = (value: string) => ({ authorization: `Bearer ${value}` });
const signedIn = async (a: Athlete) => bearer((await a.client.auth.getSession()).data.session!.access_token);

/** A JPEG in shape only: the routes check the wrapper, the box judges the picture. */
const jpeg = (size = 5000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(size), Buffer.from([0xff, 0xd9])]);

async function agree(athlete: Athlete, face = false) {
  await athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "tracking", p_signed_name: "Test Athlete", p_adult: true }).throwOnError();
  if (face) await athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "face", p_signed_name: "Test Athlete", p_adult: true }).throwOnError();
}

/** The front desk scans the member's code, which is what starts a visit. */
async function scan(athlete: Athlete): Promise<string> {
  const secret = (await athlete.client.rpc("my_checkin_secret").throwOnError()).data as string;
  await coach.rpc("check_in_with_code", { p_payload: `FC1:${athlete.id}:${codeFor(secret)}` }).throwOnError();
  const { data } = await db.from("vision_sessions").select("id").eq("user_id", athlete.id).is("ended_at", null).single().throwOnError();
  return data!.id;
}

const post = async (events: unknown, headers: Record<string, string> = bearer(key)) => {
  const response = await sendEvents(new Request("http://test/api/vision/events", { method: "POST", headers, body: typeof events === "string" ? events : JSON.stringify({ events }) }));
  expect(response.headers.get("cache-control")).toBe("no-store");
  return { status: response.status, body: await response.json() };
};
const roster = async (headers: Record<string, string> = bearer(key)) => {
  const response = await getRoster(new Request("http://test/api/vision/roster", { headers }));
  return { status: response.status, body: await response.json() };
};
const give = async (athlete: Athlete | null, photo: Buffer, extra: Record<string, string> = {}) => {
  const headers = { ...(athlete ? await signedIn(athlete) : bearer("nobody")), ...extra };
  const response = await putFace(new Request("http://test/api/vision/face", { method: "PUT", headers, body: new Uint8Array(photo) }));
  return { status: response.status, body: await response.json() };
};
const fetchFace = (session: string, headers: Record<string, string> = bearer(key)) => getFace(new Request(`http://test/api/vision/face?session=${session}`, { headers }));

const set = (session: string, id: string, extra: object = {}) => ({
  type: "set", id: `web-${tag}-${id}`, session, exercise: "back_squat", started_at: ago(40), ended_at: ago(10), reps: 5, load_kg: 100, confidence: { exercise: 0.9, reps: 0.95, load: 0.6 }, ...extra,
});

beforeAll(async () => {
  owner = await staff("owner@furyco.test");
  coach = await staff("coach@furyco.test");
  gym = (await db.from("gyms").select("id").eq("is_default", true).single().throwOnError()).data!.id;
  await owner.from("gyms").update({ vision_enabled: true }).eq("id", gym).throwOnError();
  for (const kind of ["tracking", "face"]) {
    await owner.rpc("publish_vision_policy", { p_gym: gym, p_kind: kind, p_title: `Camera ${kind}`, p_body: "What the cameras note, who sees it, and how long it is kept." }).throwOnError();
  }
  key = ((await owner.rpc("create_vision_device", { p_gym: gym, p_name: `Web test box ${tag}` }).throwOnError()).data as { token: string }).token;
});

afterAll(async () => {
  await db.from("vision_sessions").delete().eq("gym_id", gym);
  await db.from("vision_consents").delete().eq("gym_id", gym);
  await db.from("vision_devices").delete().eq("gym_id", gym).like("name", `%${tag}`);
  await db.from("gyms").update({ vision_enabled: false }).eq("id", gym);
});

beforeEach(() => {
  const { url, anonKey, serviceKey } = localEnv();
  const values = { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey, VISION_PHOTO_KEY: "a-test-key-that-is-long-enough-to-be-used" };
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the pieces", () => {
  it("reads a box's key only in the shape one is issued in", () => {
    const good = `fvb_${"a".repeat(64)}`;
    const from = (authorization: string) => boxKey(new Request("http://test", { headers: { authorization } }));
    expect(from(`Bearer ${good}`)).toBe(good);
    expect(from(`bearer ${good}`)).toBe(good);
    expect(from(good)).toBeNull();
    expect(from(`Bearer fvb_${"a".repeat(63)}`)).toBeNull();
    expect(from(`Bearer fvb_${"A".repeat(64)}`)).toBeNull();
    expect(boxKey(new Request("http://test"))).toBeNull();
  });

  it("calls a box online only while it keeps asking", () => {
    const now = Date.parse("2027-01-04T12:00:00Z");
    expect(boxStatus(null, now)).toBe("never");
    expect(boxStatus("2027-01-04T11:59:00Z", now)).toBe("online");
    expect(boxStatus("2027-01-04T11:50:00Z", now)).toBe("offline");
  });

  it("locks a photo to its member", () => {
    const photo = jpeg();
    const sealed = sealPhoto(photo, "member-one");
    expect(sealed).not.toContain(photo.toString("base64").slice(0, 40));
    expect(unsealPhoto(sealed, "member-one")?.equals(photo)).toBe(true);
    expect(unsealPhoto(sealed, "member-two")).toBeNull();
    expect(sealPhoto(photo, "member-one")).not.toBe(sealed);
    vi.stubEnv("VISION_PHOTO_KEY", "another-key-that-is-also-long-enough-to-use");
    expect(unsealPhoto(sealed, "member-one")).toBeNull();
    expect(unsealPhoto("not a sealed photo", "member-one")).toBeNull();
  });

  it("knows a JPEG from something else", () => {
    expect(isJpeg(jpeg())).toBe(true);
    expect(isJpeg(Buffer.from("<html>".repeat(500)))).toBe(false);
    expect(isJpeg(jpeg(10))).toBe(false);
  });

  it("starts the gym from wording that says it is a draft", () => {
    for (const kind of ["tracking", "face"] as const) expect(STARTER_WORDING[kind].body).toMatch(/^DRAFT FOR YOUR LAWYER TO REVIEW/);
  });
});

describe("what a box may ask", () => {
  it("is refused without a key it was given", async () => {
    const stranger = `fvb_${randomBytes(32).toString("hex")}`;
    const athlete = await newAthlete("vision-web");
    for (const headers of [{}, bearer("nonsense"), bearer(stranger), await signedIn(athlete)] as Record<string, string>[]) {
      expect((await roster(headers)).status).toBe(401);
      expect((await post([], headers)).status).toBe(401);
    }
    // A photo is asked for by visit. A key nobody was given gets the same answer as a visit that is over.
    expect((await fetchFace(randomUUID(), bearer("nonsense"))).status).toBe(401);
    expect((await fetchFace(randomUUID(), bearer(stranger))).status).toBe(404);
  });

  it("is told who to follow by a number, never a name", async () => {
    const athlete = await newAthlete("vision-web");
    await agree(athlete);
    const session = await scan(athlete);
    const { status, body } = await roster();
    expect(status).toBe(200);
    expect(body.enabled).toBe(true);
    expect(Math.abs(Date.parse(body.server_time) - Date.now())).toBeLessThan(60_000);
    expect(body.sessions.map((s: { id: string }) => s.id)).toContain(session);
    const text = JSON.stringify(body);
    expect(text).not.toContain(athlete.id);
    expect(text).not.toContain(athlete.email);
    expect(text).not.toContain("Test vision-web");
  });

  it("stops being answered once the key is taken away", async () => {
    const made = (await owner.rpc("create_vision_device", { p_gym: gym, p_name: `Lost box ${tag}` }).throwOnError()).data as { id: string; token: string };
    expect((await roster(bearer(made.token))).status).toBe(200);
    await owner.rpc("revoke_vision_device", { p_device: made.id }).throwOnError();
    expect((await roster(bearer(made.token))).status).toBe(401);
    expect((await post([], bearer(made.token))).status).toBe(401);
  });
});

describe("what a box saw", () => {
  it("is kept once for the member it was about, and only they can read it", async () => {
    const athlete = await newAthlete("vision-web");
    const other = await newAthlete("vision-web-other");
    await agree(athlete);
    const session = await scan(athlete);
    const events = [{ type: "bound", id: `web-${tag}-bound`, session, at: ago(0), by: "checkin" }, set(session, "one"), set(session, "two", { started_at: ago(9), ended_at: ago(2), reps: 4 })];
    expect(await post(events)).toEqual({ status: 200, body: { accepted: 3, ignored: 0 } });
    // The connection dropped and the box sent them again.
    expect((await post(events)).status).toBe(200);

    const mine = (await athlete.client.from("vision_sets").select("exercise_key, reps, load_kg, status").order("started_at").throwOnError()).data;
    expect(mine).toEqual([
      { exercise_key: "back_squat", reps: 5, load_kg: 100, status: "pending" },
      { exercise_key: "back_squat", reps: 4, load_kg: 100, status: "pending" },
    ]);
    expect((await other.client.from("vision_sets").select("id").throwOnError()).data).toEqual([]);
    expect((await coach.from("vision_sets").select("id").throwOnError()).data).toEqual([]);
    expect((await owner.from("vision_sets").select("id").throwOnError()).data).toEqual([]);
  });

  it("leaves out what cannot be read without losing the rest", async () => {
    const athlete = await newAthlete("vision-web");
    await agree(athlete);
    const session = await scan(athlete);
    const result = await post([
      set(session, "good"),
      set(session, "bad-name", { exercise: "Back Squat!" }),
      set(session, "bad-reps", { reps: -3 }),
      set(session, "bad-time", { started_at: "yesterday" }),
      { type: "video", id: "web-frame-1", session, frame: "…" },
      set(randomUUID(), "nobody"),
    ]);
    expect(result).toEqual({ status: 200, body: { accepted: 1, ignored: 5 } });
  });

  it("is refused whole when it is not a list, or far too long", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post({ events: "none" } as unknown)).status).toBe(400);
    expect((await post(Array.from({ length: MAX_EVENTS + 1 }, (_, i) => ({ type: "lost", id: `web-${tag}-many-${i}`, session: randomUUID(), at: ago(1) })))).status).toBe(400);
  });
});

describe("a face photo", () => {
  it("is taken only from a signed-in member who agreed to it", async () => {
    const athlete = await newAthlete("vision-web");
    expect((await give(null, jpeg())).status).toBe(401);
    expect(await give(athlete, jpeg())).toMatchObject({ status: 409, body: { error: "consent_required" } });
    await agree(athlete);
    expect((await give(athlete, jpeg())).status).toBe(409);
    await agree(athlete, true);
    expect(await give(athlete, jpeg())).toEqual({ status: 200, body: { saved: true } });
  });

  it("must be a small JPEG", async () => {
    const athlete = await newAthlete("vision-web");
    await agree(athlete, true);
    expect((await give(athlete, Buffer.from("<html>".repeat(500)))).body.error).toBe("invalid_photo");
    expect((await give(athlete, jpeg(MAX_PHOTO_BYTES))).status).toBe(413);
    expect((await give(athlete, jpeg(), { "content-length": String(MAX_PHOTO_BYTES + 1) })).status).toBe(413);
  });

  it("is kept encrypted, and reaches a box only while that member is in the gym", async () => {
    const athlete = await newAthlete("vision-web");
    const photo = jpeg();
    await agree(athlete, true);
    expect((await give(athlete, photo)).status).toBe(200);

    const kept = (await db.from("vision_faces").select("photo").eq("user_id", athlete.id).single().throwOnError()).data!.photo;
    expect(Buffer.from(kept, "base64").includes(photo.subarray(0, 64))).toBe(false);
    expect((await athlete.client.from("vision_faces").select("user_id")).data ?? []).toEqual([]);
    expect((await owner.from("vision_faces").select("user_id")).data ?? []).toEqual([]);

    // Not in the gym: there is no visit to ask about.
    expect((await fetchFace(randomUUID())).status).toBe(404);
    const session = await scan(athlete);
    expect((await roster()).body.sessions.find((s: { id: string }) => s.id === session).face).toBe(true);
    const response = await fetchFace(session);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await response.arrayBuffer()).equals(photo)).toBe(true);

    // A different key on the server: nothing readable is handed over.
    vi.stubEnv("VISION_PHOTO_KEY", "another-key-that-is-also-long-enough-to-use");
    expect((await fetchFace(session)).status).toBe(404);
    vi.stubEnv("VISION_PHOTO_KEY", "a-test-key-that-is-long-enough-to-be-used");

    // Taking the agreement back deletes the photo at once.
    await athlete.client.rpc("withdraw_vision_consent", { p_gym: gym, p_kind: "face" }).throwOnError();
    expect((await fetchFace(session)).status).toBe(404);
    expect((await db.from("vision_faces").select("user_id").eq("user_id", athlete.id).throwOnError()).data).toEqual([]);
  });

  it("cannot be given until the server has a key to protect it", async () => {
    const athlete = await newAthlete("vision-web");
    await agree(athlete, true);
    vi.stubEnv("VISION_PHOTO_KEY", "");
    expect(await give(athlete, jpeg())).toMatchObject({ status: 503, body: { error: "photos_not_configured" } });
    expect((await db.from("vision_faces").select("user_id").eq("user_id", athlete.id).throwOnError()).data).toEqual([]);
  });
});
