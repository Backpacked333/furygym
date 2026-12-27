import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { anon, gymId, makeMember, newAthlete, newSession, service, signIn } from "./helpers";

const db = service();
let gym: string;
let owner: SupabaseClient;
let coach: SupabaseClient;
beforeAll(async () => {
  gym = await gymId();
  owner = await signIn("owner@furyco.test");
  coach = await signIn("coach@furyco.test");
});
// Each test looks at the whole queue, so none may leave anything in it.
afterEach(async () => { await db.from("push_devices").delete().neq("token", "").throwOnError(); });

const phone = () => randomBytes(32).toString("hex");
const queue = async () => (await db.from("push_queue").select("*").order("created_at").throwOnError()).data!;
const claim = async (limit = 25) => (await db.rpc("claim_push", { p_limit: limit }).throwOnError()).data as Record<string, string>[];

async function member(label: string, phones = 1) {
  const athlete = await newAthlete(label);
  await makeMember(athlete.id);
  const tokens = Array.from({ length: phones }, phone);
  for (const token of tokens) await athlete.client.rpc("register_push_device", { p_token: token }).throwOnError();
  return { ...athlete, tokens };
}

/** A class with one place: the first athlete has it and the second is waiting. */
async function fullClass(hours = 48, phones = 1) {
  const [booked, waiting] = [await member("booked"), await member("waiting", phones)];
  const session = await newSession(1, hours);
  const { data: booking } = await booked.client.rpc("book_class", { p_session: session.id }).throwOnError();
  const { data: wait } = await waiting.client.rpc("book_class", { p_session: session.id }).throwOnError();
  return { booked, waiting, session, booking: booking as { id: string }, wait: wait as { id: string } };
}

const cancelClass = (id: string, status = "cancelled") => owner.from("class_sessions").update({ status }).eq("id", id).throwOnError();

async function reply(athlete: { id: string }, workout = "Back Squat Day") {
  const { data: w } = await db.from("workouts").insert({ gym_id: gym, title: workout, status: "published", publish_at: "2026-11-01T00:00:00Z" }).select("id").single().throwOnError();
  const { data: log } = await db.from("workout_logs").insert({ gym_id: gym, user_id: athlete.id, workout_id: w!.id, performed_on: "2026-12-01" }).select("id").single().throwOnError();
  const { data: { user } } = await coach.auth.getUser();
  const { data: note } = await coach.from("coach_feedback").insert({ log_id: log!.id, coach_id: user!.id, body: "Private words" }).select("id").single().throwOnError();
  return { log: log!.id as string, note: note!.id as string };
}

describe("what is queued", () => {
  it("a waitlist place that opens, once for each of the athlete's phones", async () => {
    const { booked, waiting, booking, wait, session } = await fullClass(48, 2);
    expect(await queue()).toEqual([]);
    await booked.client.rpc("cancel_booking", { p_booking: booking.id }).throwOnError();
    const rows = await queue();
    expect(rows.map((r) => [r.user_id, r.kind, r.booking_id])).toEqual([[waiting.id, "waitlist", wait.id], [waiting.id, "waitlist", wait.id]]);
    expect(new Set(rows.map((r) => r.token))).toEqual(new Set(waiting.tokens));
    const sent = await claim();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ kind: "waitlist", class_title: session.title, session_id: session.id, subject_id: wait.id, timezone: "America/Chicago" });
  });

  it("a cancelled class, for those booked and those waiting", async () => {
    const { booked, waiting, session } = await fullClass();
    await cancelClass(session.id);
    expect((await queue()).map((r) => [r.kind, r.user_id]).sort()).toEqual([["cancelled", booked.id], ["cancelled", waiting.id]].sort());
    expect(await claim()).toHaveLength(2);
  });

  it("a coach's reply, without its words", async () => {
    const athlete = await member("reply");
    const { log, note } = await reply(athlete);
    const [sent, ...rest] = await claim();
    expect(rest).toEqual([]);
    expect(sent).toMatchObject({ kind: "reply", workout_title: "Back Squat Day", log_id: log, subject_id: note, token: athlete.tokens[0] });
    expect(JSON.stringify(sent)).not.toContain("Private words");
  });

  it("nothing for an ordinary booking or cancellation, or an athlete without the app", async () => {
    const athlete = await member("plain");
    const session = await newSession(5);
    const { data } = await athlete.client.rpc("book_class", { p_session: session.id }).throwOnError();
    await athlete.client.rpc("cancel_booking", { p_booking: (data as { id: string }).id }).throwOnError();
    const without = await member("no-phone", 0);
    await without.client.rpc("book_class", { p_session: session.id }).throwOnError();
    await cancelClass(session.id);
    expect(await queue()).toEqual([]);
  });

  it("nothing for a class that has already started", async () => {
    const { session } = await fullClass();
    await db.from("class_sessions").update({ starts_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", session.id).throwOnError();
    await cancelClass(session.id);
    expect(await queue()).toEqual([]);
  });

  it("nothing to athletes who did it themselves", async () => {
    const { booked, waiting, booking, session } = await fullClass();
    const credits = (n: number | null) => db.from("memberships").update({ credits_remaining: n }).eq("user_id", waiting.id).throwOnError();
    // With no classes left the place is not given to them; once they have some, they tap Book again.
    await credits(0);
    await booked.client.rpc("cancel_booking", { p_booking: booking.id }).throwOnError();
    await credits(3);
    const { data } = await waiting.client.rpc("book_class", { p_session: session.id }).throwOnError();
    expect((data as { status: string }).status).toBe("booked");
    expect(await queue()).toEqual([]);
  });
});

describe("what is sent", () => {
  const skipped = async () => {
    expect(await claim()).toEqual([]);
    expect((await queue()).map((r) => r.result)).toEqual(["skipped"]);
  };

  it("not a place that was given up again", async () => {
    const { booked, waiting, booking, wait } = await fullClass();
    await booked.client.rpc("cancel_booking", { p_booking: booking.id }).throwOnError();
    await waiting.client.rpc("cancel_booking", { p_booking: wait.id }).throwOnError();
    await skipped();
  });

  it("not a cancellation that was undone", async () => {
    const athlete = await member("undone");
    const session = await newSession(5);
    await athlete.client.rpc("book_class", { p_session: session.id }).throwOnError();
    await cancelClass(session.id);
    await cancelClass(session.id, "scheduled");
    await skipped();
  });

  it("not a reply the coach deleted", async () => {
    const { note } = await reply(await member("deleted"));
    await coach.from("coach_feedback").delete().eq("id", note).throwOnError();
    expect(await queue()).toEqual([]);
  });

  it.each([["push_replies", "reply"], ["push_cancelled", "cancelled"], ["push_waitlist", "waitlist"]])("nothing once %s is off", async (column, kind) => {
    const { booked, waiting, booking, session } = await fullClass();
    if (kind === "reply") await reply(waiting);
    if (kind === "cancelled") await cancelClass(session.id);
    if (kind === "waitlist") await booked.client.rpc("cancel_booking", { p_booking: booking.id }).throwOnError();
    await db.from("push_devices").delete().eq("user_id", booked.id).throwOnError();
    await waiting.client.from("profiles").update({ [column]: false }).eq("id", waiting.id).throwOnError();
    await skipped();
  });

  it("nothing after it has expired", async () => {
    await reply(await member("late"));
    await db.from("push_queue").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("kind", "reply").throwOnError();
    expect(await claim()).toEqual([]);
  });

  it("a full batch that no longer applies does not hold up what is behind it", async () => {
    const off = await member("off", 3);
    await reply(off);
    await off.client.from("profiles").update({ push_replies: false }).eq("id", off.id).throwOnError();
    const next = await member("next");
    await reply(next);
    expect((await claim(3)).map((r) => r.token)).toEqual(next.tokens);
    expect(await claim(3)).toEqual([]);
  });

  it("each item to one sender, however many run at once", async () => {
    const athletes = await Promise.all(Array.from({ length: 8 }, (_, i) => member(`many${i}`)));
    const session = await newSession(20);
    for (const a of athletes) await a.client.rpc("book_class", { p_session: session.id }).throwOnError();
    await cancelClass(session.id);
    const taken = (await Promise.all(Array.from({ length: 6 }, () => claim(3)))).flat().map((r) => r.id);
    expect(new Set(taken).size).toBe(taken.length);
    const left = (await claim()).map((r) => r.id);
    expect(new Set([...taken, ...left]).size).toBe(8);
  });

  it("again after five minutes when it failed, three times at most, and never after it was sent", async () => {
    await reply(await member("retry"));
    const later = () => db.from("push_queue").update({ claimed_at: new Date(Date.now() - 301_000).toISOString() }).eq("kind", "reply").throwOnError();
    for (let i = 0; i < 3; i++) {
      const [row] = await claim();
      expect(row).toBeDefined();
      await db.rpc("finish_push", { p_id: row.id, p_result: "503 ServiceUnavailable" }).throwOnError();
      expect(await claim()).toEqual([]);
      await later();
    }
    expect(await claim()).toEqual([]);
    expect((await queue())[0]).toMatchObject({ attempts: 3, done_at: null, result: "503 ServiceUnavailable" });

    await db.from("push_queue").delete().eq("kind", "reply").throwOnError();
    await reply(await member("sent"));
    await db.rpc("finish_push", { p_id: (await claim())[0].id, p_result: "sent" }).throwOnError();
    await later();
    expect(await claim()).toEqual([]);
  });
});

describe("phones", () => {
  const phones = async (user: string) => (await db.from("push_devices").select("token").eq("user_id", user).throwOnError()).data!.map((d) => d.token);

  it("move to whoever signed in last, and leave with whoever signs out", async () => {
    const first = await member("first");
    const [token] = first.tokens;
    await reply(first);
    const second = await member("second", 0);
    await second.client.rpc("register_push_device", { p_token: token.toUpperCase() }).throwOnError();
    // Meant for the first athlete, so it must not appear on what is now the second one's phone.
    expect(await claim()).toEqual([]);
    expect([await phones(first.id), await phones(second.id)]).toEqual([[], [token]]);
    // A late sign-out by the first athlete does not switch off the second one's notifications.
    await first.client.rpc("remove_push_device", { p_token: token }).throwOnError();
    expect(await phones(second.id)).toEqual([token]);
    await second.client.rpc("remove_push_device", { p_token: token }).throwOnError();
    expect(await phones(second.id)).toEqual([]);
  });

  it("are checked once more after the claim, right before Apple is asked", async () => {
    const confirm = async (id: string) => (await db.rpc("confirm_push", { p_id: id }).throwOnError()).data;
    const [kept, moved, left, muted] = [await member("kept"), await member("moved"), await member("left"), await member("muted")];
    for (const athlete of [kept, moved, left, muted]) await reply(athlete);
    const rows = await claim();
    const id = (athlete: { tokens: string[] }) => rows.find((r) => r.token === athlete.tokens[0])!.id;
    const second = await member("second", 0);
    await second.client.rpc("register_push_device", { p_token: moved.tokens[0] }).throwOnError();
    await left.client.rpc("remove_push_device", { p_token: left.tokens[0] }).throwOnError();
    await db.from("profiles").update({ push_replies: false }).eq("id", muted.id).throwOnError();
    expect([await confirm(id(kept)), await confirm(id(moved)), await confirm(id(left)), await confirm(id(muted))]).toEqual([true, false, false, false]);
    const results = new Map((await queue()).map((r) => [r.id, r.result]));
    expect([results.get(id(kept)), results.get(id(moved)), results.get(id(muted))]).toEqual([null, "skipped", "skipped"]);
    // Skipped for good, even if the first athlete signs in again.
    await moved.client.rpc("register_push_device", { p_token: moved.tokens[0] }).throwOnError();
    expect(await confirm(id(moved))).toBe(false);
    // Nor when the sender never heard that it was skipped, and reports a failure.
    await db.rpc("finish_push", { p_id: id(moved), p_result: "Could not confirm the phone" }).throwOnError();
    expect((await queue()).find((r) => r.id === id(moved))).toMatchObject({ result: "skipped", done_at: expect.any(String) });
  });

  it("are forgotten when Apple says the app is gone, unless it has registered again since", async () => {
    const athlete = await member("gone");
    await reply(athlete);
    let [row] = await claim();
    await athlete.client.rpc("register_push_device", { p_token: athlete.tokens[0] }).throwOnError();
    await db.rpc("finish_push", { p_id: row.id, p_result: "gone" }).throwOnError();
    expect(await phones(athlete.id)).toEqual(athlete.tokens);
    await reply(athlete);
    [row] = await claim();
    await db.rpc("finish_push", { p_id: row.id, p_result: "gone" }).throwOnError();
    expect(await phones(athlete.id)).toEqual([]);
    expect(await queue()).toEqual([]);
  });

  it("are limited to the five used most recently", async () => {
    const athlete = await member("collector", 7);
    expect(new Set(await phones(athlete.id))).toEqual(new Set(athlete.tokens.slice(2)));
    expect((await athlete.client.rpc("register_push_device", { p_token: "not a token" })).error).not.toBeNull();
  });

  it("and the queue cannot be read or used by athletes, staff or visitors", async () => {
    const athlete = await member("curious");
    await reply(athlete);
    const [{ id }] = await queue();
    for (const client of [athlete.client, owner]) {
      expect((await client.from("push_devices").select("token")).error?.code).toBe("42501");
      expect((await client.from("push_queue").select("id")).error?.code).toBe("42501");
      expect((await client.rpc("claim_push", { p_limit: 5 })).error?.code).toBe("42501");
      expect((await client.rpc("confirm_push", { p_id: id })).error?.code).toBe("42501");
      expect((await client.rpc("finish_push", { p_id: id, p_result: "sent" })).error?.code).toBe("42501");
    }
    expect((await anon().rpc("register_push_device", { p_token: phone() })).error?.code).toBe("42501");
  });

  it("go with the account", async () => {
    const athlete = await member("leaver");
    await reply(athlete);
    expect((await db.auth.admin.deleteUser(athlete.id)).error).toBeNull();
    expect(await phones(athlete.id)).toEqual([]);
    expect(await queue()).toEqual([]);
  });
});
