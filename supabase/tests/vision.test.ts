import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, gymId, newAthlete, service, signIn } from "./helpers";

let gym: string;
let owner: Awaited<ReturnType<typeof signIn>>;
let coach: Awaited<ReturnType<typeof signIn>>;
let token: string;
let squat: string;
const db = service();
const tag = Date.now().toString(36);

const codeFor = (secret: string) => createHmac("sha256", secret).update(String(Math.floor(Date.now() / 30_000))).digest("hex").slice(0, 10);
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

type Athlete = Awaited<ReturnType<typeof newAthlete>>;

/** A member who agreed to be followed. */
async function consenting(label: string, face = false): Promise<Athlete> {
  const athlete = await newAthlete(label);
  const given = await athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "tracking", p_signed_name: "Test Athlete", p_adult: true });
  expect(given.error).toBeNull();
  if (face) expect((await athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "face", p_signed_name: "Test Athlete", p_adult: true })).error).toBeNull();
  return athlete;
}

/** Scans the member's code at the desk, as the front desk does. */
async function scan(athlete: Athlete) {
  const secret = (await athlete.client.rpc("my_checkin_secret")).data as string;
  const result = await coach.rpc("check_in_with_code", { p_payload: `FC1:${athlete.id}:${codeFor(secret)}` });
  expect(result.error).toBeNull();
  return result.data as { result: string; tracked: boolean };
}

const openSession = async (athlete: Athlete) =>
  (await db.from("vision_sessions").select("*").eq("user_id", athlete.id).is("ended_at", null).maybeSingle()).data;

const roster = async (key = token) => (await db.rpc("vision_roster", { p_token: key })).data;
const send = async (events: object[], key = token) => (await db.rpc("ingest_vision_events", { p_token: key, p_events: events })).data;

const set = (session: string, id: string, extra: object = {}) => ({
  type: "set", id: `evt-${tag}-${id}`, session, exercise: "back_squat", exercise_id: squat,
  started_at: ago(40), ended_at: ago(10), reps: 5, load_kg: 100, confidence: { exercise: 0.9, reps: 0.95, load: 0.6 }, ...extra,
});

beforeAll(async () => {
  gym = await gymId();
  owner = await signIn("owner@furyco.test");
  coach = await signIn("coach@furyco.test");
  expect((await owner.from("gyms").update({ vision_enabled: true }).eq("id", gym)).error).toBeNull();
  for (const kind of ["tracking", "face"]) {
    const made = await owner.rpc("publish_vision_policy", { p_gym: gym, p_kind: kind, p_title: `Camera ${kind}`, p_body: "What the cameras note, who sees it, and how long it is kept." });
    expect(made.error).toBeNull();
  }
  const device = await owner.rpc("create_vision_device", { p_gym: gym, p_name: `Test box ${tag}` });
  expect(device.error).toBeNull();
  token = device.data.token;
  squat = (await db.from("exercises").select("id").eq("gym_id", gym).eq("archived", false).order("name").limit(1).single()).data!.id;
});

afterAll(async () => {
  await db.from("vision_sessions").delete().eq("gym_id", gym);
  await db.from("vision_consents").delete().eq("gym_id", gym);
  await db.from("vision_zones").delete().eq("gym_id", gym).like("slug", `%-${tag}`);
  await db.from("vision_devices").delete().eq("gym_id", gym).like("name", `%${tag}`);
  await db.from("gyms").update({ vision_enabled: false }).eq("id", gym);
});

describe("agreeing to the cameras", () => {
  it("lets anyone read the wording in force before they agree to anything, and nothing else", async () => {
    const visitor = anon();
    const wording = await visitor.from("vision_policies").select("kind, body, active").eq("gym_id", gym);
    expect(wording.error).toBeNull();
    expect(wording.data!.map((w) => w.kind).sort()).toEqual(["face", "tracking"]);
    expect(wording.data!.every((w) => w.active)).toBe(true);
    for (const table of ["vision_consents", "vision_sessions", "vision_sets", "vision_devices", "vision_zones", "vision_faces"]) {
      expect((await visitor.from(table).select("*")).data ?? []).toEqual([]);
    }
    // An admin also sees the versions that were replaced.
    await owner.rpc("publish_vision_policy", { p_gym: gym, p_kind: "face", p_title: "Camera face", p_body: "What the cameras note, who sees it, and how long it is kept. Second version." });
    expect((await owner.from("vision_policies").select("id").eq("gym_id", gym).eq("kind", "face")).data!.length).toBeGreaterThan(1);
    expect((await visitor.from("vision_policies").select("id").eq("gym_id", gym).eq("kind", "face")).data!.length).toBe(1);
  });

  it("follows nobody who has not agreed", async () => {
    const athlete = await newAthlete("vision-none");
    expect((await scan(athlete)).tracked).toBe(false);
    expect(await openSession(athlete)).toBeNull();
    const mine = (await athlete.client.rpc("my_vision", { p_gym: gym })).data;
    expect(mine).toMatchObject({ enabled: true, tracking: false, face: false, has_photo: false, session: null });
    expect(mine.policies.tracking.body).toContain("how long it is kept");
  });

  it("needs a name, an adult, and the gym to have switched the cameras on", async () => {
    const athlete = await newAthlete("vision-rules");
    const give = (extra: object = {}) => athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "tracking", p_signed_name: "Test Athlete", p_adult: true, ...extra });
    expect((await give({ p_signed_name: " " })).error?.message).toContain("signature_required");
    expect((await give({ p_adult: false })).error?.message).toContain("adults_only");
    // A date of birth on file decides it, whatever they tick.
    const born = new Date(Date.now() - 17 * 365 * 86_400_000).toISOString().slice(0, 10);
    await db.from("profiles").update({ date_of_birth: born }).eq("id", athlete.id);
    expect((await give()).error?.message).toContain("adults_only");
    await db.from("profiles").update({ date_of_birth: "1990-01-01" }).eq("id", athlete.id);
    // A face photo cannot be agreed to on its own.
    expect((await give({ p_kind: "face" })).error?.message).toContain("tracking_consent_required");

    await db.from("gyms").update({ vision_enabled: false }).eq("id", gym);
    expect((await give()).error?.message).toContain("vision_off");
    await db.from("gyms").update({ vision_enabled: true }).eq("id", gym);

    const given = await give();
    expect(given.data).toMatchObject({ kind: "tracking", signed_name: "Test Athlete", withdrawn_at: null });
    // Asking twice keeps the one record.
    expect((await give()).data.id).toBe(given.data.id);
    // It cannot be written directly, by them or by staff.
    expect((await athlete.client.from("vision_consents").insert({ gym_id: gym, user_id: athlete.id, kind: "face", policy_id: given.data.policy_id, signed_name: "x" })).error).not.toBeNull();
    expect((await athlete.client.from("vision_consents").update({ withdrawn_at: null }).eq("id", given.data.id)).error).not.toBeNull();
  });

  it("asks again when the wording changes", async () => {
    const athlete = await consenting("vision-reword");
    expect((await scan(athlete)).tracked).toBe(true);
    await db.from("vision_sessions").delete().eq("user_id", athlete.id);

    const body = "New wording about what the cameras note and for how long.";
    expect((await coach.rpc("publish_vision_policy", { p_gym: gym, p_kind: "tracking", p_title: "Camera tracking", p_body: body })).error).not.toBeNull();
    expect((await owner.rpc("publish_vision_policy", { p_gym: gym, p_kind: "tracking", p_title: "Camera tracking", p_body: body })).error).toBeNull();
    expect((await athlete.client.rpc("my_vision", { p_gym: gym })).data.tracking).toBe(false);
    expect((await scan(athlete)).tracked).toBe(false);

    await athlete.client.rpc("give_vision_consent", { p_gym: gym, p_kind: "tracking", p_signed_name: "Test Athlete", p_adult: true });
    expect((await scan(athlete)).tracked).toBe(true);
    // Both agreements stay on record: the first one closed, the second in force.
    const rows = (await owner.from("vision_consents").select("withdrawn_at").eq("user_id", athlete.id).order("signed_at")).data!;
    expect(rows).toHaveLength(2);
    expect(rows[0].withdrawn_at).not.toBeNull();
    expect(rows[1].withdrawn_at).toBeNull();
  });
});

describe("a visit", () => {
  it("starts with a scan at the desk and tells the box a number, not a name", async () => {
    const athlete = await consenting("vision-visit");
    expect(await scan(athlete)).toMatchObject({ result: "no_booking", tracked: true });
    const session = await openSession(athlete);
    expect(session).toMatchObject({ link_kind: "checkin", bound_at: null });

    const seen = await roster();
    expect(seen.enabled).toBe(true);
    const entry = seen.sessions.find((s: { id: string }) => s.id === session.id);
    expect(entry).toMatchObject({ following: false, face: false, link: { kind: "checkin", zone: null } });
    const text = JSON.stringify(seen);
    expect(text).not.toContain(athlete.id);
    expect(text).not.toContain("Test vision-visit");
    expect(seen.exercises.some((x: { id: string }) => x.id === squat)).toBe(true);

    // Scanning again in the same visit keeps the one session.
    await scan(athlete);
    expect((await db.from("vision_sessions").select("id").eq("user_id", athlete.id)).data).toHaveLength(1);
  });

  it("is only reachable with a box's key, and not by members or staff", async () => {
    expect(await roster("fvb_wrong")).toBeNull();
    expect(await send([], "fvb_wrong")).toBeNull();
    for (const client of [owner, coach]) {
      expect((await client.rpc("vision_roster", { p_token: token })).error).not.toBeNull();
      expect((await client.rpc("ingest_vision_events", { p_token: token, p_events: [] })).error).not.toBeNull();
    }
    // The key's fingerprint is not readable, even by the owner; a coach sees no boxes at all.
    expect((await owner.from("vision_devices").select("token_hash")).error).not.toBeNull();
    expect((await owner.from("vision_devices").select("name")).data!.length).toBeGreaterThan(0);
    expect((await coach.from("vision_devices").select("name")).data).toHaveLength(0);
    expect((await coach.rpc("create_vision_device", { p_gym: gym, p_name: "Mine" })).error).not.toBeNull();

    const spare = (await owner.rpc("create_vision_device", { p_gym: gym, p_name: `Spare ${tag}` })).data;
    expect((await roster(spare.token)).enabled).toBe(true);
    expect((await owner.rpc("revoke_vision_device", { p_device: spare.id })).error).toBeNull();
    expect(await roster(spare.token)).toBeNull();
  });

  it("stores what the box saw for that member only, once", async () => {
    const athlete = await consenting("vision-sets");
    const other = await consenting("vision-other");
    await scan(athlete);
    const session = (await openSession(athlete)).id;

    expect(await send([{ type: "bound", id: `evt-${tag}-b`, session, at: new Date().toISOString(), by: "checkin" }])).toEqual({ accepted: 1, ignored: 0 });
    expect((await athlete.client.rpc("my_vision", { p_gym: gym })).data.session).toMatchObject({ id: session, following: true });

    const batch = [set(session, "1"), set(session, "2", { started_at: ago(58), ended_at: ago(45), reps: 4, load_kg: null, confidence: { reps: 0.8 } })];
    expect(await send(batch)).toEqual({ accepted: 2, ignored: 0 });
    // The box sends again after a dropped connection: nothing is doubled.
    expect(await send(batch)).toEqual({ accepted: 2, ignored: 0 });

    const mine = (await athlete.client.from("vision_sets").select("*").order("started_at")).data!;
    expect(mine).toHaveLength(2);
    expect(mine[1]).toMatchObject({ exercise_id: squat, exercise_key: "back_squat", reps: 5, load_kg: 100, load_confidence: 0.6, status: "pending" });
    expect(mine[0]).toMatchObject({ reps: 4, load_kg: null, load_confidence: null });

    // Nobody else can read them: not another member, not a coach, not the owner.
    for (const client of [other.client, coach, owner]) {
      expect((await client.from("vision_sets").select("id").eq("user_id", athlete.id)).data).toHaveLength(0);
      expect((await client.from("vision_sessions").select("id").eq("user_id", athlete.id)).data).toHaveLength(0);
    }
    // And nobody can write them.
    expect((await athlete.client.from("vision_sets").update({ reps: 50 }).eq("id", mine[0].id)).error).not.toBeNull();
    expect((await athlete.client.from("vision_sets").insert({ ...mine[0], id: undefined, event_id: "made-up-event" })).error).not.toBeNull();

    // Marking what was used is theirs to do, and only on their own.
    expect((await other.client.rpc("set_vision_sets_status", { p_sets: [mine[0].id], p_status: "used" })).data).toBe(0);
    expect((await athlete.client.rpc("set_vision_sets_status", { p_sets: [mine[0].id], p_status: "used" })).data).toBe(1);
    expect((await athlete.client.from("vision_sets").select("status").eq("id", mine[0].id).single()).data!.status).toBe("used");
  });

  it("drops what does not belong to the visit, without losing the rest", async () => {
    const athlete = await consenting("vision-drop");
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    const result = await send([
      set(session, "ok"),
      set("00000000-0000-0000-0000-000000000001", "nobody"),
      set("not-a-uuid", "junk"),
      set(session, "before", { started_at: ago(7200), ended_at: ago(7100) }),
      set(session, "future", { started_at: ago(10), ended_at: new Date(Date.now() + 600_000).toISOString() }),
      set(session, "absurd", { reps: 5000 }),
      { type: "wave", id: `evt-${tag}-w`, session },
    ]);
    expect(result).toEqual({ accepted: 1, ignored: 6 });
    expect((await athlete.client.from("vision_sets").select("id")).data).toHaveLength(1);
  });

  it("lets a lost member say where they are, but only during a visit", async () => {
    const zone = (await owner.from("vision_zones").insert({ gym_id: gym, slug: `rack-${tag}`, name: "Rack 1", kind: "rack" }).select().single()).data!;
    const athlete = await consenting("vision-link");
    // Not from home: there is no visit to attach it to.
    expect((await athlete.client.rpc("request_vision_link", { p_zone: zone.id })).error?.message).toContain("no_open_session");
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    await send([{ type: "bound", id: `evt-${tag}-lb`, session, at: new Date().toISOString() }]);
    await send([{ type: "lost", id: `evt-${tag}-ll`, session, at: new Date().toISOString() }]);
    expect((await athlete.client.rpc("my_vision", { p_gym: gym })).data.session.following).toBe(false);

    expect((await athlete.client.rpc("request_vision_link", { p_zone: zone.id })).error).toBeNull();
    const entry = (await roster()).sessions.find((s: { id: string }) => s.id === session);
    expect(entry.link).toMatchObject({ kind: "zone", zone: `rack-${tag}` });
    // News from before they asked is not about this link.
    expect(await send([{ type: "bound", id: `evt-${tag}-old`, session, at: ago(60) }])).toEqual({ accepted: 0, ignored: 1 });

    const nobody = await newAthlete("vision-link-none");
    expect((await nobody.client.rpc("request_vision_link", { p_zone: zone.id })).error?.message).toContain("consent_required");

    await athlete.client.rpc("end_vision_session");
    expect(await openSession(athlete)).toBeNull();
    expect((await roster()).sessions.some((s: { id: string }) => s.id === session)).toBe(false);
  });

  it("fills in what a station is for", async () => {
    await owner.from("vision_zones").insert({ gym_id: gym, slug: `sled-${tag}`, name: "Sled lane", kind: "station", exercise_id: squat, load_kg: 152 });
    const athlete = await consenting("vision-station");
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    await send([set(session, "sled", { zone: `sled-${tag}`, exercise: "sled_push", exercise_id: null, reps: null, load_kg: null, distance_m: 50, confidence: {} })]);
    const row = (await athlete.client.from("vision_sets").select("*").single()).data!;
    expect(row).toMatchObject({ exercise_id: squat, exercise_key: "sled_push", load_kg: 152, load_confidence: 1, exercise_confidence: 1, distance_m: 50 });
    // Only admins lay out the floor.
    expect((await coach.from("vision_zones").insert({ gym_id: gym, slug: `mine-${tag}`, name: "Mine" })).error).not.toBeNull();
    expect((await athlete.client.from("vision_zones").select("name").eq("slug", `sled-${tag}`)).data).toHaveLength(1);
  });
});

describe("taking it back", () => {
  it("deletes what the cameras noted and stops the box at once", async () => {
    const athlete = await consenting("vision-withdraw", true);
    expect((await db.rpc("save_vision_face", { p_user: athlete.id, p_gym: gym, p_photo: "x".repeat(200) })).error).toBeNull();
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    await send([set(session, "w1")]);
    expect((await roster()).sessions.find((s: { id: string }) => s.id === session).face).toBe(true);
    expect((await db.rpc("vision_face", { p_token: token, p_session: session })).data).toEqual({ photo: "x".repeat(200), user_id: athlete.id });

    // The photo alone first: the cameras still follow, but can no longer look for a face.
    expect((await athlete.client.rpc("withdraw_vision_consent", { p_gym: gym, p_kind: "face" })).error).toBeNull();
    expect((await db.from("vision_faces").select("user_id").eq("user_id", athlete.id)).data).toHaveLength(0);
    expect((await db.rpc("vision_face", { p_token: token, p_session: session })).data).toBeNull();
    expect((await athlete.client.from("vision_sets").select("id")).data).toHaveLength(1);

    expect((await athlete.client.rpc("withdraw_vision_consent", { p_gym: gym, p_kind: "tracking" })).error).toBeNull();
    expect((await db.from("vision_sets").select("id").eq("user_id", athlete.id)).data).toHaveLength(0);
    expect((await db.from("vision_sessions").select("id").eq("user_id", athlete.id)).data).toHaveLength(0);
    expect((await roster()).sessions.some((s: { id: string }) => s.id === session)).toBe(false);
    // Anything the box still sends about them goes nowhere.
    expect(await send([set(session, "late")])).toEqual({ accepted: 0, ignored: 1 });
    expect((await scan(athlete)).tracked).toBe(false);
    // The record that they once agreed, and when they stopped, is kept.
    const record = (await athlete.client.from("vision_consents").select("kind, withdrawn_at").order("kind")).data!;
    expect(record.map((r) => r.kind)).toEqual(["face", "tracking"]);
    expect(record.every((r) => r.withdrawn_at)).toBe(true);
  });

  it("refuses a photo without the agreement for it", async () => {
    const athlete = await consenting("vision-nophoto");
    expect((await db.rpc("save_vision_face", { p_user: athlete.id, p_gym: gym, p_photo: "x".repeat(200) })).error?.message).toContain("consent_required");
    expect((await athlete.client.rpc("save_vision_face", { p_user: athlete.id, p_gym: gym, p_photo: "x".repeat(200) })).error).not.toBeNull();
    expect((await athlete.client.from("vision_faces").select("user_id")).error).not.toBeNull();
    expect((await owner.from("vision_faces").select("user_id")).error).not.toBeNull();
  });

  it("lets an admin delete a member's camera data, on the record", async () => {
    const athlete = await consenting("vision-admin");
    await scan(athlete);
    await send([set((await openSession(athlete)).id, "a1")]);
    expect((await coach.rpc("delete_vision_data", { p_gym: gym, p_user: athlete.id })).error).not.toBeNull();
    expect((await owner.rpc("delete_vision_data", { p_gym: gym, p_user: athlete.id })).error).toBeNull();
    expect((await db.from("vision_sets").select("id").eq("user_id", athlete.id)).data).toHaveLength(0);
    expect((await athlete.client.rpc("my_vision", { p_gym: gym })).data.tracking).toBe(false);
    const logged = await owner.from("audit_log").select("action").eq("entity", "vision_data").eq("entity_id", athlete.id);
    expect(logged.data).toHaveLength(1);
  });

  it("stops everything when the gym switches the cameras off, and says so in the change log", async () => {
    const athlete = await consenting("vision-off");
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    expect((await coach.from("gyms").update({ vision_enabled: false }).eq("id", gym).select()).data).toHaveLength(0);
    expect((await owner.from("gyms").update({ vision_enabled: false }).eq("id", gym)).error).toBeNull();
    expect(await roster()).toMatchObject({ enabled: false, sessions: [] });
    expect(await send([set(session, "off")])).toEqual({ accepted: 0, ignored: 1 });
    expect((await scan(athlete)).tracked).toBe(false);
    await owner.from("gyms").update({ vision_enabled: true }).eq("id", gym);
    const logged = await owner.from("audit_log").select("details").eq("entity", "vision_settings").order("created_at", { ascending: false }).limit(1).single();
    expect(logged.data!.details).toMatchObject({ before: { enabled: false }, after: { enabled: true } });
  });

  it("clears out old notes every night, used or not", async () => {
    const athlete = await consenting("vision-old", true);
    await db.rpc("save_vision_face", { p_user: athlete.id, p_gym: gym, p_photo: "x".repeat(200) });
    await scan(athlete);
    const session = (await openSession(athlete)).id;
    await send([set(session, "old"), set(session, "new", { started_at: ago(58), ended_at: ago(50) })]);
    const old = new Date(Date.now() - 15 * 86_400_000).toISOString();
    await db.from("vision_sets").update({ created_at: old, status: "used" }).eq("event_id", `evt-${tag}-old`);
    await db.from("vision_sessions").update({ opened_at: ago(5 * 3600) }).eq("id", session);
    await db.from("vision_faces").update({ last_used_at: new Date(Date.now() - 366 * 86_400_000).toISOString() }).eq("user_id", athlete.id);

    expect((await db.rpc("clean_vision")).error).toBeNull();
    expect((await db.from("vision_sets").select("event_id").eq("user_id", athlete.id)).data).toEqual([{ event_id: `evt-${tag}-new` }]);
    expect((await db.from("vision_sessions").select("ended_at").eq("id", session).single()).data!.ended_at).not.toBeNull();
    expect((await db.from("vision_faces").select("user_id").eq("user_id", athlete.id)).data).toHaveLength(0);
  });
});
