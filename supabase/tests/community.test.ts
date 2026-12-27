import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, anon, gymId, isoDate, makeMember, newAthlete, newSession, service, signIn } from "./helpers";

const db = service();
let gym: string;
let owner: SupabaseClient;
let coach: SupabaseClient;
beforeAll(async () => {
  gym = await gymId();
  owner = await signIn("owner@furyco.test");
  coach = await signIn("coach@furyco.test");
});

type Athlete = Awaited<ReturnType<typeof newAthlete>>;
type Post = { id: string; name: string; caption: string | null; high_fives: number; high_fived: boolean; comments: number; is_mine: boolean; is_staff: boolean; prs: { title: string }[]; milestone: number | null; tier: string | null };
type Comment = { id: string; body: string; name: string; can_delete: boolean };

const today = isoDate(new Date());
const problem = async (call: PromiseLike<{ error: { message: string } | null }>) => (await call).error?.message;
const join = (a: { client: SupabaseClient }, leaderboards = true, tv = false) => a.client.rpc("join_community", { p_gym: gym, p_on_leaderboards: leaderboards, p_on_tv: tv }).throwOnError();
const feed = async (a: { client: SupabaseClient }) => (await a.client.rpc("community_feed", { p_gym: gym, p_limit: 50 }).throwOnError()).data as Post[];
const sees = async (a: { client: SupabaseClient }, post: string) => (await feed(a)).some((p) => p.id === post);
const open = async (a: { client: SupabaseClient }, post: string) => (await a.client.rpc("community_post", { p_post: post }).throwOnError()).data as { post: Post; comments: Comment[] };
const comment = async (a: Athlete, post: string, body: string) => (await a.client.rpc("add_community_comment", { p_post: post, p_body: body }).throwOnError()).data as string;

/** A paying athlete with a name of their own, who has joined unless told otherwise. */
async function member(name: string, joined = true) {
  const athlete = await newAthlete("community");
  await makeMember(athlete.id);
  await db.from("profiles").update({ full_name: name }).eq("id", athlete.id).throwOnError();
  if (joined) await join(athlete);
  return athlete;
}

type Item = { title: string; metrics: string[]; timer_kind?: string; timer_seconds?: number };
async function workout(title: string, items: Item[] = [{ title: "Fran", metrics: ["time"] }]) {
  const { data } = await db.from("workouts").insert({ gym_id: gym, title, status: "published", publish_at: "2026-11-01T00:00:00Z", scheduled_date: addDays(today, -3) }).select("id").single().throwOnError();
  const rows = (await db.from("workout_items").insert(items.map((item, position) => ({ timer_kind: null, timer_seconds: null, ...item, workout_id: data!.id, position }))).select("id, position").order("position").throwOnError()).data!;
  return { id: data!.id as string, items: rows.map((r) => r.id as string) };
}
async function log(a: { client: SupabaseClient }, w: { id: string }, entries: object[], tier: string | null = null, notes = "My knee hurts") {
  const { data } = await a.client.rpc("submit_workout_log", { p_workout: w.id, p_performed_on: today, p_entries: entries, p_tier: tier, p_notes: notes, p_rpe: 9.5 }).throwOnError();
  return (data as { log_id: string }).log_id;
}
async function shared(a: Athlete, caption: string | null = null) {
  const w = await workout("Shared day");
  const id = await log(a, w, [{ workout_item_id: w.items[0], time_seconds: 200 }], "rx");
  return { log: id, post: (await a.client.rpc("share_workout", { p_log: id, p_caption: caption }).throwOnError()).data as string };
}

describe("taking part", () => {
  it("is for paying members who joined, and nobody else", async () => {
    const stranger = await newAthlete("stranger");
    expect((await stranger.client.rpc("community_me", { p_gym: gym })).data).toMatchObject({ available: false, joined: false });
    expect(await problem(stranger.client.rpc("join_community", { p_gym: gym }))).toBe("community_unavailable");
    expect(await problem(stranger.client.rpc("community_feed", { p_gym: gym }))).toBe("community_unavailable");

    const athlete = await member("Dana Fox", false);
    expect((await athlete.client.rpc("community_me", { p_gym: gym })).data).toEqual({ available: true, joined: false, name: "Dana F.", on_leaderboards: true, on_tv: false, muted: false, blocked: [] });
    expect(await problem(athlete.client.rpc("community_feed", { p_gym: gym }))).toBe("community_join_first");
    const w = await workout("Not joined");
    const id = await log(athlete, w, [{ workout_item_id: w.items[0], time_seconds: 100 }]);
    expect(await problem(athlete.client.rpc("share_workout", { p_log: id }))).toBe("community_join_first");
    expect((await anon().rpc("community_feed", { p_gym: gym })).error?.code).toBe("42501");
  });

  it("ends when a membership does, and the rest of the gym stops seeing someone who left it", async () => {
    const [left, stays] = [await member("Left Person"), await member("Stays Person")];
    const { post } = await shared(left);
    expect(await sees(stays, post)).toBe(true);
    await db.from("gym_members").update({ status: "inactive" }).eq("user_id", left.id).throwOnError();
    expect(await sees(stays, post)).toBe(false);
    expect(await problem(left.client.rpc("community_feed", { p_gym: gym }))).toBe("community_unavailable");
  });

  it("can be left, which erases what they posted but not their training", async () => {
    const [athlete, other] = [await member("Goes Away"), await member("Other One")];
    const mine = await shared(athlete);
    const theirs = await shared(other);
    await comment(athlete, theirs.post, "Nice work");
    await athlete.client.rpc("high_five", { p_post: theirs.post, p_on: true }).throwOnError();
    await athlete.client.rpc("leave_community", { p_gym: gym }).throwOnError();
    expect(await sees(other, mine.post)).toBe(false);
    expect((await open(other, theirs.post)).post).toMatchObject({ comments: 0, high_fives: 0 });
    expect((await db.from("workout_logs").select("id").eq("id", mine.log)).data).toHaveLength(1);
  });
});

describe("a post", () => {
  it("shows what was agreed and none of the private parts of the log", async () => {
    const [athlete, other] = [await member("Alex van Rivera"), await member("Other One")];
    const { post } = await shared(athlete, "  First Rx!  ");
    const seen = (await feed(other)).find((p) => p.id === post)!;
    expect(seen).toMatchObject({ name: "Alex R.", caption: "First Rx!", tier: "rx", workout_title: "Shared day", is_mine: false, is_staff: false, high_fives: 0, comments: 0 });
    // Without the time it was posted, whose digits can look like the effort score: 04:39:29.585.
    const everything = JSON.stringify([seen, await open(other, post)], (key, value) => (key === "created_at" ? undefined : value));
    for (const secret of ["knee", "9.5", "rpe", "notes", athlete.email, "Rivera"]) expect(everything).not.toContain(secret);
  });

  it("follows the log: a corrected result, its records, and its deletion", async () => {
    const athlete = await member("Edits Things");
    const w = await workout("Corrected", [{ title: "Back Squat", metrics: ["load", "reps", "benchmark"] }]);
    const id = await log(athlete, w, [{ workout_item_id: w.items[0], load: 200, reps: 5 }]);
    const post = (await athlete.client.rpc("share_workout", { p_log: id }).throwOnError()).data as string;
    expect((await open(athlete, post)).post.prs.map((p) => p.title)).toEqual(["Back Squat"]);
    await log(athlete, w, [{ workout_item_id: w.items[0] }], "scaled");
    expect((await open(athlete, post)).post).toMatchObject({ prs: [], tier: "scaled" });
    expect((await athlete.client.rpc("shared_post", { p_log: id })).data).toBe(post);
    await athlete.client.from("workout_logs").delete().eq("id", id).throwOnError();
    expect(await problem(athlete.client.rpc("community_post", { p_post: post }))).toBe("community_gone");
  });

  it("can only be made from one's own log, once", async () => {
    const [athlete, thief] = [await member("Owns Log"), await member("Wants Log")];
    const { log: id, post } = await shared(athlete);
    expect(await problem(thief.client.rpc("share_workout", { p_log: id }))).toBe("log_not_found");
    expect((await athlete.client.rpc("share_workout", { p_log: id, p_caption: "Again" })).data).toBe(post);
    await thief.client.rpc("delete_community_post", { p_post: post }).throwOnError();
    expect((await open(thief, post)).post.caption).toBe("Again");
    await athlete.client.rpc("delete_community_post", { p_post: post }).throwOnError();
    expect(await sees(athlete, post)).toBe(false);
  });

  it("celebrates the visit that reached the gym's milestone, on that day only", async () => {
    const athlete = await member("Twenty Visits");
    const { data: g } = await db.from("gyms").select("milestone_visits").eq("id", gym).single().throwOnError();
    const session = await newSession(5, 0);
    const past = Array.from({ length: g!.milestone_visits - 1 }, (_, i) => ({ gym_id: gym, title: "Past", capacity: 5, starts_at: new Date(Date.now() - (i + 2) * 86_400_000).toISOString(), ends_at: new Date(Date.now() - (i + 2) * 86_400_000 + 3_600_000).toISOString() }));
    const { data: sessions } = await db.from("class_sessions").insert(past).select("id").throwOnError();
    const attended = (id: string) => ({ gym_id: gym, session_id: id, user_id: athlete.id, status: "attended" });
    await db.from("bookings").insert(sessions!.map((s) => attended(s.id))).throwOnError();
    const w = await workout("Milestone day");
    const { data: zone } = await db.rpc("gym_today", { p_gym: gym }).throwOnError();
    const { data: made } = await athlete.client.rpc("submit_workout_log", { p_workout: w.id, p_performed_on: zone, p_entries: [] }).throwOnError();
    const post = (await athlete.client.rpc("share_workout", { p_log: (made as { log_id: string }).log_id }).throwOnError()).data as string;
    expect((await open(athlete, post)).post.milestone).toBeNull();
    await db.from("bookings").insert(attended(session.id)).throwOnError();
    expect((await open(athlete, post)).post.milestone).toBe(g!.milestone_visits);
  });
});

describe("high-fives and comments", () => {
  it("count once each, and say who wrote what", async () => {
    const [athlete, fan] = [await member("Post Owner"), await member("Big Fan")];
    const { post } = await shared(athlete);
    for (let i = 0; i < 2; i++) await fan.client.rpc("high_five", { p_post: post, p_on: true }).throwOnError();
    const id = await comment(fan, post, " Huge! ");
    const view = await open(fan, post);
    expect(view.post).toMatchObject({ high_fives: 1, high_fived: true, comments: 1 });
    expect(view.comments).toMatchObject([{ id, body: "Huge!", name: "Big F.", can_delete: true }]);
    await fan.client.rpc("high_five", { p_post: post, p_on: false }).throwOnError();
    // Whoever's post it is may clear a comment from it; a bystander may not.
    const bystander = await member("By Stander");
    await bystander.client.rpc("delete_community_comment", { p_comment: id }).throwOnError();
    expect((await open(athlete, post)).comments).toHaveLength(1);
    await athlete.client.rpc("delete_community_comment", { p_comment: id }).throwOnError();
    expect((await open(athlete, post)).post).toMatchObject({ high_fives: 0, comments: 0 });
  });

  it("refuse strong language, the gym's own words, links, empty and overlong text", async () => {
    const athlete = await member("Says Things");
    const { post, log: id } = await shared(athlete);
    const say = (body: string) => problem(athlete.client.rpc("add_community_comment", { p_post: post, p_body: body }));
    await owner.from("community_words").insert({ gym_id: gym, word: "globo gym" }).throwOnError();
    expect(await say("What the FUCK")).toBe("community_language");
    expect(await say("Back to Globo Gym")).toBe("community_language");
    expect(await problem(athlete.client.rpc("share_workout", { p_log: id, p_caption: "bitch" }))).toBe("community_language");
    expect(await say("Buy at https://spam.example")).toBe("community_links");
    expect(await say("   ")).toBe("community_empty");
    expect(await say("a".repeat(501))).toBe("community_too_long");
    // Whole words only.
    expect(await say("Scunthorpe globo gymnastics")).toBeUndefined();
    await owner.from("community_words").delete().eq("word", "globo gym").throwOnError();
    // A pattern is not a word: it could match everything, or hang.
    expect((await owner.from("community_words").insert({ gym_id: gym, word: ".*" })).error?.code).toBe("23514");
    expect((await athlete.client.from("community_words").insert({ gym_id: gym, word: "mine" })).error).not.toBeNull();
  });

  it("slow down someone who floods a post", async () => {
    const athlete = await member("Types Fast");
    const { post } = await shared(athlete);
    await db.from("community_comments").insert(Array.from({ length: 20 }, () => ({ post_id: post, gym_id: gym, user_id: athlete.id, body: "again" }))).throwOnError();
    expect(await problem(athlete.client.rpc("add_community_comment", { p_post: post, p_body: "again" }))).toBe("community_slow_down");
  });
});

describe("blocking and reporting", () => {
  it("hides two people from each other everywhere, and can be undone", async () => {
    const [a, b, c] = [await member("Ann Block"), await member("Bob Block"), await member("Cat Third")];
    const mine = await shared(a);
    const theirs = await shared(b);
    const third = await shared(c);
    await comment(b, third.post, "From Bob");
    await a.client.rpc("block_member", { p_user: b.id, p_on: true }).throwOnError();
    expect([await sees(a, theirs.post), await sees(b, mine.post), await sees(c, mine.post)]).toEqual([false, false, true]);
    expect((await open(a, third.post)).comments).toEqual([]);
    expect(await problem(b.client.rpc("add_community_comment", { p_post: mine.post, p_body: "Hi" }))).toBe("community_gone");
    expect((await a.client.rpc("community_me", { p_gym: gym })).data.blocked).toEqual([{ id: b.id, name: "Bob B." }]);
    // The other one is not told.
    expect((await b.client.rpc("community_me", { p_gym: gym })).data.blocked).toEqual([]);
    await b.client.rpc("block_member", { p_user: a.id, p_on: false }).throwOnError();
    expect(await sees(b, mine.post)).toBe(false);
    await a.client.rpc("block_member", { p_user: b.id, p_on: false }).throwOnError();
    expect(await sees(a, theirs.post)).toBe(true);
  });

  it("hides a report from its reporter at once, and from everyone after three until staff decide", async () => {
    const [author, ...reporters] = [await member("Bad Poster"), await member("Rep One"), await member("Rep Two"), await member("Rep Three")];
    const witness = await member("Wit Ness");
    const { post } = await shared(author, "Rude words");
    const report = (a: Athlete) => a.client.rpc("report_community", { p_reason: "abuse", p_post: post });
    expect(await problem(report(author))).toBe("community_own");
    await report(reporters[0]).throwOnError();
    expect([await sees(reporters[0], post), await sees(witness, post)]).toEqual([false, true]);
    await report(reporters[1]).throwOnError();
    await report(reporters[2]).throwOnError();
    expect(await sees(witness, post)).toBe(false);
    const { data: rows } = await coach.from("community_reports").select("quoted, reason, author_id").eq("post_id", post).throwOnError();
    expect(rows).toHaveLength(3);
    expect(rows![0]).toEqual({ quoted: "Rude words", reason: "abuse", author_id: author.id });

    expect(await problem(author.client.rpc("moderate_community", { p_remove: false, p_post: post }))).toBe("forbidden");
    await coach.rpc("moderate_community", { p_remove: false, p_post: post }).throwOnError();
    expect(await sees(witness, post)).toBe(true);
    await coach.rpc("moderate_community", { p_remove: true, p_post: post }).throwOnError();
    expect([await sees(witness, post), await sees(author, post)]).toEqual([false, false]);
    const { data: p } = await db.from("community_posts").select("log_id").eq("id", post).single().throwOnError();
    expect(await problem(author.client.rpc("share_workout", { p_log: p!.log_id }))).toBe("community_removed");
    const { data: history } = await owner.from("audit_log").select("action").eq("entity_id", post).order("id").throwOnError();
    expect(history!.map((h) => h.action)).toEqual(["keep", "remove"]);
  });

  it("keeps the words for staff when the author deletes a reported comment", async () => {
    const [author, reporter] = [await member("Del Etes"), await member("Rep Orter")];
    const { post } = await shared(reporter);
    const id = await comment(author, post, "Something nasty");
    await reporter.client.rpc("report_community", { p_reason: "abuse", p_comment: id }).throwOnError();
    expect((await open(reporter, post)).comments).toEqual([]);
    await author.client.rpc("delete_community_comment", { p_comment: id }).throwOnError();
    const { data: row } = await coach.from("community_reports").select("id, quoted, comment_id").eq("reporter_id", reporter.id).single().throwOnError();
    expect(row).toMatchObject({ quoted: "Something nasty", comment_id: null });
    expect(await problem(reporter.client.rpc("close_community_report", { p_report: row!.id }))).toBe("forbidden");
    await coach.rpc("close_community_report", { p_report: row!.id }).throwOnError();
  });

  it("lets staff mute someone, which leaving and joining again does not lift", async () => {
    const [loud, other] = [await member("Too Loud"), await member("Other One")];
    const { post } = await shared(other);
    expect(await problem(loud.client.rpc("mute_community_member", { p_gym: gym, p_user: other.id, p_on: true }))).toBe("forbidden");
    await coach.rpc("mute_community_member", { p_gym: gym, p_user: loud.id, p_on: true }).throwOnError();
    await loud.client.rpc("leave_community", { p_gym: gym }).throwOnError();
    await join(loud);
    expect(await sees(loud, post)).toBe(true);
    expect(await problem(loud.client.rpc("add_community_comment", { p_post: post, p_body: "Hi" }))).toBe("community_muted");
    expect(await problem(loud.client.rpc("high_five", { p_post: post, p_on: true }))).toBe("community_muted");
    await coach.rpc("mute_community_member", { p_gym: gym, p_user: loud.id, p_on: false }).throwOnError();
    await comment(loud, post, "Hi");
  });

  it("gives athletes no way to the tables behind it", async () => {
    const athlete = await member("Curious Cat");
    for (const table of ["community_members", "community_posts", "community_comments", "community_reports", "community_mutes"]) {
      expect((await athlete.client.from(table).select("*").throwOnError()).data).toEqual([]);
    }
    for (const table of ["community_blocks", "community_high_fives"]) {
      for (const client of [athlete.client, owner]) expect((await client.from(table).select("*")).error?.code).toBe("42501");
    }
    expect((await athlete.client.from("community_posts").insert({ gym_id: gym, user_id: athlete.id, log_id: athlete.id })).error?.code).toBe("42501");
  });
});

describe("effort from a watch", () => {
  it("is shown only when the member adds it, and goes when they share again without it", async () => {
    const [athlete, other] = [await member("Wat Ch"), await member("See Er")];
    const { log: id, post } = await shared(athlete);
    const seen = async () => (await other.client.rpc("community_post", { p_post: post }).throwOnError()).data.post;
    expect(await seen()).toMatchObject({ heart_rate: null, calories: null });
    await athlete.client.rpc("share_workout", { p_log: id, p_heart_rate: 148, p_calories: 412 }).throwOnError();
    expect(await seen()).toMatchObject({ heart_rate: 148, calories: 412 });
    await athlete.client.rpc("share_workout", { p_log: id }).throwOnError();
    expect(await seen()).toMatchObject({ heart_rate: null, calories: null });
    expect((await athlete.client.rpc("share_workout", { p_log: id, p_heart_rate: 900 })).error).not.toBeNull();
    expect((await other.client.rpc("share_workout", { p_log: id, p_heart_rate: 100 })).error?.message).toContain("log_not_found");
  });

  it("from WHOOP is marked as WHOOP's, and goes when they disconnect", async () => {
    const [athlete, other] = [await member("Who Op"), await member("Look Er")];
    const [whoop, watch] = [await shared(athlete), await shared(athlete)];
    const effort = async (post: string) => {
      const { heart_rate, calories, strain, effort_from } = (await other.client.rpc("community_post", { p_post: post }).throwOnError()).data.post;
      return [heart_rate, calories, strain, effort_from];
    };
    await athlete.client.rpc("share_workout", { p_log: whoop.log, p_heart_rate: 148, p_strain: 12.3, p_effort_from: "whoop" }).throwOnError();
    await athlete.client.rpc("share_workout", { p_log: watch.log, p_heart_rate: 150 }).throwOnError();
    expect(await effort(whoop.post)).toEqual([148, null, 12.3, "whoop"]);
    expect(await effort(watch.post)).toEqual([150, null, null, "apple"]);
    // Strain is WHOOP's own number and may not be passed off as anything else.
    expect((await athlete.client.rpc("share_workout", { p_log: watch.log, p_strain: 9 })).error).not.toBeNull();
    expect((await athlete.client.rpc("share_workout", { p_log: whoop.log, p_strain: 22, p_effort_from: "whoop" })).error).not.toBeNull();
    await db.rpc("forget_whoop", { p_user: athlete.id }).throwOnError();
    expect(await effort(whoop.post)).toEqual([null, null, null, null]);
    expect(await effort(watch.post)).toEqual([150, null, null, "apple"]);
  });
});

describe("leaderboards", () => {
  type Row = { title: string; score: string; tier: string | null; rank: number; name: string; is_me: boolean; value: number };
  const board = async (a: { client: SupabaseClient }, w: { id: string }) => (await a.client.rpc("workout_leaderboard", { p_workout: w.id }).throwOnError()).data as Row[];

  it("rank each block on what it records, Rx and Scaled apart, with ties sharing a place", async () => {
    const [a, b, c, d, e] = [await member("Ann A"), await member("Bob B"), await member("Cat C"), await member("Dan D"), await member("Eve E")];
    const w = await workout("Ranked", [
      { title: "Warm-up", metrics: ["comments"] },
      { title: "Squat", metrics: ["load", "reps"] },
      { title: "Fran", metrics: ["time"], timer_kind: "for_time" },
      { title: "Cindy", metrics: ["reps"], timer_kind: "amrap", timer_seconds: 1200 },
    ]);
    const [, squat, fran, cindy] = w.items;
    const enter = (who: Athlete, load: number, unit: string, time: number, reps: number, tier: string) => log(who, w, [
      { workout_item_id: squat, set_index: 1, load: load - 20, load_unit: unit, reps: 5 }, { workout_item_id: squat, set_index: 2, load, load_unit: unit, reps: 3 },
      { workout_item_id: fran, time_seconds: time }, { workout_item_id: cindy, reps }], tier);
    await enter(a, 200, "lb", 300, 400, "rx");
    await enter(b, 100, "kg", 250, 400, "rx");
    await enter(c, 150, "lb", 200, 300, "scaled");
    await enter(d, 300, "lb", 100, 500, "rx");
    // Neither Rx nor Scaled: ranked with Rx, not a second first place.
    await log(e, w, [{ workout_item_id: fran, time_seconds: 275 }]);
    await join(d, false);

    const rows = await board(a, w);
    const block = (title: string, tier: string) => rows.filter((r) => r.title === title && r.tier === tier).map((r) => [r.rank, r.name, r.value]);
    expect([...new Set(rows.map((r) => r.title))]).toEqual(["Squat", "Fran", "Cindy"]);
    expect(block("Squat", "rx")).toEqual([[1, "Bob B.", 100], [2, "Ann A.", 90.72]]);
    expect(rows.filter((r) => r.title === "Fran" && r.tier !== "scaled").map((r) => [r.rank, r.name])).toEqual([[1, "Bob B."], [2, "Eve E."], [3, "Ann A."]]);
    expect(block("Fran", "scaled")).toEqual([[1, "Cat C.", 200]]);
    expect(block("Cindy", "rx")).toEqual([[1, "Ann A.", 400], [1, "Bob B.", 400]]);
    expect(rows.filter((r) => r.is_me).every((r) => r.name === "Ann A.")).toBe(true);

    await a.client.rpc("block_member", { p_user: b.id, p_on: true }).throwOnError();
    expect((await board(a, w)).some((r) => r.name === "Bob B.")).toBe(false);
  });

  it("are closed to people who have not joined or cannot see the workout", async () => {
    const [outsider, athlete] = [await member("Out Sider", false), await member("In Sider")];
    const w = await workout("Closed board");
    expect(await problem(outsider.client.rpc("workout_leaderboard", { p_workout: w.id }))).toBe("community_join_first");
    await db.from("workouts").update({ status: "draft", publish_at: null }).eq("id", w.id).throwOnError();
    expect(await problem(athlete.client.rpc("workout_leaderboard", { p_workout: w.id }))).toBe("workout_locked");
    expect((await athlete.client.rpc("workout_leaderboard", { p_workout: athlete.id })).error).not.toBeNull();
  });

  it("reach the gym's screens only when staff switch them on, for members who agreed", async () => {
    const [shown, hidden] = [await member("On Screen"), await member("Off Screen")];
    await join(shown, true, true);
    const w = await workout("On the TV", [{ title: "Squat", metrics: ["load"] }, { title: "Row", metrics: ["time"] }]);
    for (const [who, time] of [[shown, 95], [hidden, 80]] as const) await log(who, w, [{ workout_item_id: w.items[0], load: 100 }, { workout_item_id: w.items[1], time_seconds: time }]);
    const { data: before } = await db.from("display_state").select("mode, workout_id, show_results").eq("gym_id", gym).single().throwOnError();
    const { data: secret } = await db.from("gym_secrets").select("display_token").eq("gym_id", gym).single().throwOnError();
    const screen = async () => (await anon().rpc("get_display", { p_token: secret!.display_token }).throwOnError()).data.workouts[0].results;
    await db.from("display_state").update({ mode: "manual", workout_id: w.id, show_results: false }).eq("gym_id", gym).throwOnError();
    expect(await screen()).toBeNull();
    await db.from("display_state").update({ show_results: true }).eq("gym_id", gym).throwOnError();
    expect(await screen()).toEqual({ title: "Row", score: "time", tier: null, rows: [{ rank: 1, name: "On S.", value: 95 }] });
    // Rx and "neither" are one list here too, as on the leaderboard in the app.
    const rx = await member("Rx Too");
    await join(rx, true, true);
    await log(rx, w, [{ workout_item_id: w.items[1], time_seconds: 90 }], "rx");
    expect((await screen()).rows.map((r: { name: string }) => r.name)).toEqual(["Rx T.", "On S."]);
    await join(rx, true, false);
    await join(shown, true, false);
    expect(await screen()).toBeNull();
    await db.from("display_state").update(before!).eq("gym_id", gym).throwOnError();
  });
});
