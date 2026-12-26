import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_MESSAGES, aiReady, askAi } from "@/lib/ai/client";
import { IMPORT_SYSTEM, importContent, importFormat, toBlocks, type ImportAnswer } from "@/lib/ai/import";
import { REPLY_SYSTEM, bestLifts, removePersonalDetails, replyContent, replyFormat, type ReplyFacts } from "@/lib/ai/reply";
import { describeEntry, groupEntries } from "@/lib/format";
import { workoutSchema } from "@/lib/workouts";
import { answer, block, failure, standIn } from "./anthropic-stand-in";

const SQUAT = "11111111-1111-4111-8111-111111111111";
const library = [
  { id: SQUAT, name: "Back Squat", video_url: "https://example.com/squat" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Bench Press", video_url: null },
];
const reply = (...blocks: Record<string, unknown>[]) => ({ title: "Monday", overview: "", blocks: blocks.map(block), unclear: [] }) as ImportAnswer;

describe("turning an answer into blocks", () => {
  it("fills in a lift, matched to the library", () => {
    const { items, notes } = toBlocks(reply({ section: "Strength", title: "Back squats", movement: "back-squats", prescription: "5 x 5 @ 75-80%", log: ["load", "reps", "load"], sets: 5, reps: 5, percent_low: 75, percent_high: 80, set_rest_seconds: 120 }), library);
    expect(notes).toEqual([]);
    expect(items).toEqual([expect.objectContaining({ title: "Back squats", section: "Strength", exercise_id: SQUAT, video_url: "https://example.com/squat", metrics: ["load", "reps"], target_sets: 5, target_reps: 5, target_percent_low: 75, target_percent_high: 80, rest_seconds: 120 })]);
  });

  it("logs nothing for a warm-up, even of a lift that is normally logged", () => {
    expect(toBlocks(reply({ title: "Back Squat", movement: "Back Squat", log: [] }), library).items[0].metrics).toEqual([]);
  });

  it("matches the exact name first, and does not choose between two that are close", () => {
    const twins = [{ id: SQUAT, name: "Pull-Up", video_url: null }, { id: "33333333-3333-4333-8333-333333333333", name: "Pull Up", video_url: null }];
    for (const twin of twins) expect(toBlocks(reply({ title: "x", movement: twin.name }), twins).items[0].exercise_id).toBe(twin.id);
    const { items, notes } = toBlocks(reply({ title: "x", movement: "pull ups" }), twins);
    expect(items[0].exercise_id).toBeNull();
    expect(notes).toEqual([expect.stringContaining("More than one exercise in your library could be: pull ups")]);
  });

  it("names movements it does not know and leaves them as custom blocks", () => {
    const { items, notes } = toBlocks(reply({ title: "Front squat", movement: "Front Squat" }, { title: "Sled", movement: "Sled Push" }), library);
    expect(items.map((i) => i.exercise_id)).toEqual([null, null]);
    expect(notes).toEqual(["Not in your exercise library, so added as custom blocks: Front Squat, Sled Push."]);
  });

  it("does not confuse movements written in another alphabet", () => {
    const { items } = toBlocks(reply({ title: "Pull", movement: "Подтягивание" }), [{ ...library[0], name: "Приседание" }]);
    expect(items[0].exercise_id).toBeNull();
  });

  it.each([
    ["an AMRAP with no length", { clock: "amrap" }],
    ["an EMOM with no rounds", { clock: "emom", clock_seconds: 60 }],
    ["an EMOM with 500 rounds", { clock: "emom", clock_seconds: 60, clock_rounds: 500 }],
    ["intervals of 2 seconds", { clock: "intervals", clock_seconds: 2, clock_rounds: 8 }],
  ])("drops only the clock for %s", (_, clock) => {
    const { items, notes } = toBlocks(reply({ title: "Finisher", prescription: "Row hard", sets: 3, ...clock }), library);
    expect(items[0]).toMatchObject({ title: "Finisher", prescription: "Row hard", target_sets: 3 });
    expect(items[0].timer_kind).toBeUndefined();
    expect(notes).toEqual([expect.stringMatching(/^Finisher: the .+ clock did not make sense/)]);
  });

  it("keeps good clocks, without numbers they do not use", () => {
    const { items, notes } = toBlocks(reply(
      { title: "A", clock: "amrap", clock_seconds: 720, clock_rounds: 3, clock_rest_seconds: 10 },
      { title: "B", clock: "emom", clock_seconds: 60, clock_rounds: 10 },
      { title: "C", clock: "for_time" },
      { title: "D", clock: "intervals", clock_seconds: 40, clock_rest_seconds: 20, clock_rounds: 8 },
    ), library);
    expect(notes).toEqual([]);
    expect(items.map((i) => [i.timer_kind, i.timer_seconds, i.timer_rounds, i.timer_rest_seconds])).toEqual([["amrap", 720, null, null], ["emom", 60, 10, null], ["for_time", null, null, null], ["intervals", 40, 8, 20]]);
  });

  it("puts percentages the right way round, and refuses impossible ones", () => {
    const percents = (low: number | null, high: number | null) => {
      const { items, notes } = toBlocks(reply({ title: "Squat", percent_low: low, percent_high: high }), library);
      return [items[0].target_percent_low ?? null, items[0].target_percent_high ?? null, notes.length];
    };
    expect(percents(80, 75)).toEqual([75, 80, 0]);
    expect(percents(null, 70)).toEqual([70, null, 0]);
    expect(percents(70, 70)).toEqual([70, null, 0]);
    expect(percents(70, 700)).toEqual([null, null, 1]);
  });

  it("drops single bad numbers and keeps the rest", () => {
    const { items, notes } = toBlocks(reply({ title: "Squat", sets: 5, reps: 2.5, set_rest_seconds: -3 }), library);
    expect(items[0].target_sets).toBe(5);
    expect(items[0].target_reps).toBeUndefined();
    expect(items[0].rest_seconds).toBeUndefined();
    expect(notes).toHaveLength(2);
  });

  it("takes zero to mean not given", () => {
    const { items, notes } = toBlocks(reply({ title: "Row", clock: "for_time", clock_seconds: 0, clock_rounds: 0, clock_rest_seconds: 0, sets: 0, reps: 0, percent_low: 0, percent_high: 0, set_rest_seconds: 0 }), library);
    expect(notes).toEqual([]);
    expect(items[0]).toMatchObject({ timer_kind: "for_time", timer_seconds: null });
    expect(items[0].target_percent_low).toBeUndefined();
  });

  it("skips empty blocks and never leaves one without a title", () => {
    const { items } = toBlocks(reply({}, { prescription: "Run 400 m" }, { movement: "Bench Press" }), library);
    expect(items.map((i) => i.title)).toEqual(["Untitled block", "Bench Press"]);
    expect(toBlocks(reply(), library)).toEqual({ title: "Monday", overview: "", items: [], notes: [] });
  });

  it("passes on what could not be read", () => {
    expect(toBlocks({ ...reply({ title: "Row" }), unclear: ["The last line is smudged.", " "] }, library).notes).toEqual(["The last line is smudged."]);
  });

  it("always gives the editor something it can save", () => {
    const wild = reply(...[-1, 0, 1.5, 9999999].flatMap((n) => ["amrap", "emom", "for_time", "intervals"].map((clock) => ({ title: "x", clock, clock_seconds: n, clock_rounds: n, clock_rest_seconds: n, sets: n, reps: n, percent_low: n, percent_high: n, set_rest_seconds: n }))));
    const { items } = toBlocks(wild, library);
    expect(items).toHaveLength(16);
    expect(workoutSchema.safeParse({ title: "x", publish: "draft", items }).error).toBeUndefined();
  });
});

const session = (performed_on: string, over: Partial<ReplyFacts["log"]> = {}): ReplyFacts["log"] => ({ performed_on, workout: "Lower body", tier: "rx", rpe: 8, duration_seconds: 3100, notes: null, entries: [{ title: "Back Squat", load: 225, load_unit: "lb", reps: 5, sets: null, time_seconds: null, distance_m: null, rpe: null, comments: null, is_pr: true }], ...over });
const person = { full_name: "Alex O'Brien", email: "alex.obrien@example.com", phone: "+1 (555) 010-7788" };

describe("what a draft reply sends", () => {
  it("contains the training and none of the athlete's details", () => {
    const [content] = replyContent({
      person,
      log: session("2026-12-20", { notes: "Alex here, call 555-010-7788 or 555.010.7788, or mail Alex.OBrien@Example.com / a.o+gym@mail.co.uk. o’brien's knee felt fine at 225." }),
      prescribed: [{ title: "Back Squat", prescription: "5 x 5 @ 75%", scaling: null }],
      earlier: [session("2026-12-13", { entries: [{ ...session("x").entries[0], load: 215, is_pr: false, comments: "ALEX was tired" }] })],
      records: [{ exercise_name: "Back Squat", reps: 5, load: 225, load_unit: "lb", performed_on: "2026-12-20" }],
    }) as [{ type: "text"; text: string }];
    for (const secret of [/alex/i, /brien/i, /@example/i, /mail\.co/i, /7788/, /2026/]) expect(content.text).not.toMatch(secret);
    for (const fact of ["5 x 5 @ 75%", "225 lb", "personal record", "215 lb", 'days_before="7"', "set this session", "knee felt fine at 225"]) expect(content.text).toContain(fact);
  });

  it("recognises a phone number on file however it is written", () => {
    for (const written of ["5550107788", "555 010 7788", "(555) 010-7788", "+15550107788", "010 7788", "1-555-010-7788"]) expect(removePersonalDetails(`ring ${written} ok`, person)).toBe("ring [removed] ok");
    expect(removePersonalDetails("ring 07700 900123 ok", { ...person, phone: "07700900123" })).toBe("ring [removed] ok");
    expect(removePersonalDetails("ring +44 7700 900123 ok", { full_name: null, email: null, phone: null })).toBe("ring [removed] ok");
  });

  it("leaves training numbers and other words alone", () => {
    const text = "135 185 225 245 x 5, then 5-4-3-2-1 @ 80%. 2000 m row in 7:45. Always finished 21-15-9.";
    expect(removePersonalDetails(text, { full_name: "Al M", email: null, phone: null })).toBe(text);
  });

  it("takes out every part of a name, however short or joined", () => {
    const strip = (full_name: string, text: string) => removePersonalDetails(text, { full_name, email: null, phone: null });
    expect(strip("Mary-Jane O'Neil", "Mary Jane, mary, JANE and Mary-Jane")).not.toMatch(/mary|jane/i);
    expect(strip("J Smith", "J here, jumped a box")).toBe("[removed] here, jumped a box");
    expect(strip("王 伟", "我是王伟")).toBe("我是[removed][removed]");
  });

  it("takes details out before cutting a long note, so no piece of one is left", () => {
    for (const secret of ["alex.obrien@example.com", "555-010-7788", "O'Brien"]) {
      for (let keep = 1; keep < secret.length; keep++) {
        const [content] = replyContent({ person, log: session("2026-12-20", { notes: `${"y".repeat(3_999 - keep)} ${secret} end` }), prescribed: [], earlier: [], records: [] }) as [{ type: "text"; text: string }];
        const tail = content.text.match(/y+([^y]*?)…?”/)![1];
        expect(" [removed] end".startsWith(tail), `${secret}, ${keep}: "${tail}"`).toBe(true);
      }
    }
  });

  it("knows the best lift for each exercise and rep count", () => {
    const lift = (exercise_id: string, reps: number, load_kg: number) => ({ exercise_id, reps, load_kg });
    expect(bestLifts([lift("a", 5, 100), lift("a", 5, 90), lift("a", 3, 80), lift("b", 5, 70)])).toEqual([lift("a", 5, 100), lift("a", 3, 80), lift("b", 5, 70)]);
  });

  it("sends only the start of a very long note", () => {
    const [content] = replyContent({ person, log: session("2026-12-20", { notes: "x".repeat(1_000_000) }), prescribed: [], earlier: [], records: [] }) as [{ type: "text"; text: string }];
    expect(content.text.length).toBeLessThan(5_000);
  });

  it("has nothing to say about a session with no results", () => {
    const [content] = replyContent({ person, log: session("2026-12-20", { entries: [], rpe: null, tier: null, duration_seconds: null }), prescribed: [], earlier: [], records: [] }) as [{ type: "text"; text: string }];
    expect(content.text).toContain("<this_session>\nLower body\n</this_session>");
    expect(content.text).not.toMatch(/null|undefined|NaN/);
  });
});

it("writes pace and splits, and counts sets that were the same", () => {
  const none = { load: null, load_unit: "lb", reps: null, sets: null, time_seconds: null, distance_m: null, rpe: null };
  expect(describeEntry({ ...none, distance_m: 2000, pace_seconds: 112, pace_unit: "500m", splits: [110, 113.6] })).toBe("2000 m · 1:52 / 500m · splits 1:50, 1:54");
  const set = (set_index: number, title: string, load: number, is_pr = false, sets: number | null = null) => ({ ...none, set_index, load, reps: 5, sets, is_pr, workout_items: { title } });
  expect(groupEntries([set(3, "Squat", 235, true), set(1, "Squat", 235), set(2, "Squat", 235), set(4, "Squat", 240), set(5, "Row", 90, false, 3), set(6, "Row", 90, false, 3)])).toEqual([
    { title: "Squat", lines: [{ text: "235 lb · 5 reps", sets: 3, pr: true }, { text: "240 lb · 5 reps", sets: 1, pr: false }] },
    { title: "Row", lines: [{ text: "90 lb · 3 sets · 5 reps", sets: 1, pr: false }, { text: "90 lb · 3 sets · 5 reps", sets: 1, pr: false }] },
  ]);
});

it("writes times without a sixtieth second", () => {
  const none = { load: null, load_unit: "lb", reps: null, sets: null, distance_m: null, rpe: null };
  expect(describeEntry({ ...none, time_seconds: 119.6 })).toBe("2:00");
  expect(describeEntry({ ...none, time_seconds: 65.2 })).toBe("1:05");
});

describe("asking Anthropic", () => {
  let server: Awaited<ReturnType<typeof standIn>>;
  const ask = (signal?: AbortSignal) => askAi({ system: REPLY_SYSTEM, content: [{ type: "text", text: "hello" }], format: replyFormat, maxTokens: 1000 }, signal);
  beforeAll(async () => { server = await standIn(); });
  afterAll(() => server.close());
  beforeEach(() => {
    server.sent.length = 0;
    vi.stubEnv("ANTHROPIC_BASE_URL", server.url);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("ANTHROPIC_MODEL", "stand-in");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("needs both a key and a model", async () => {
    expect(aiReady()).toBe(true);
    vi.stubEnv("ANTHROPIC_MODEL", "");
    expect(aiReady()).toBe(false);
    expect(await ask()).toEqual({ error: AI_MESSAGES.off, tokens: null });
    expect(server.sent).toHaveLength(0);
  });

  it("returns a finished answer and what it used", async () => {
    server.respond(answer({ reply: "Strong work." }));
    expect(await ask()).toEqual({ data: { reply: "Strong work." }, tokens: { input: 1200, output: 340 } });
    const [{ body, headers }] = server.sent;
    expect(headers.authorization).toBe("Bearer test-key");
    expect(body).toMatchObject({ model: "stand-in", fallbacks: "default", output_config: { effort: "medium", format: { type: "json_schema" } } });
    // No tools, so nothing a coach pastes or an athlete writes can make it do anything.
    expect(body).not.toHaveProperty("tools");
  });

  it("counts an attempt that was declined before another model answered", async () => {
    const reply = answer({ reply: "Hi" });
    Object.assign((reply.body as { usage: object }).usage, { iterations: [{ type: "message", input_tokens: 1200, output_tokens: 10 }, { type: "fallback_message", input_tokens: 1200, output_tokens: 340 }] });
    server.respond(reply);
    expect((await ask()).tokens).toEqual({ input: 2400, output: 350 });
  });

  it.each([
    ["a refusal", answer("", "refusal"), AI_MESSAGES.refused, 1],
    ["an answer that was cut off", answer('{"reply": "Str', "max_tokens"), AI_MESSAGES.tooLong, 1],
    ["an answer in the wrong format", answer("{}", "schema_enforcement_failed"), AI_MESSAGES.unusable, 1],
    ["finished text that is not JSON", answer("Sure! Here you go"), AI_MESSAGES.unusable, 1],
    ["JSON without the reply", answer({ message: "x" }), AI_MESSAGES.unusable, 1],
    ["a bad key", failure(401, "authentication_error"), AI_MESSAGES.setup, 1],
    ["an unknown model", failure(404, "not_found_error"), AI_MESSAGES.setup, 1],
    ["a busy service, after one retry", failure(529, "overloaded_error"), AI_MESSAGES.busy, 2],
  ])("explains %s", async (_, reply, message, requests) => {
    server.respond(reply);
    expect(await ask()).toMatchObject({ error: message });
    expect(server.sent).toHaveLength(requests);
  });

  it("gives up when it takes too long", async () => {
    server.respond({ ...answer({ reply: "late" }), delayMs: 2000 });
    expect(await ask(AbortSignal.timeout(100))).toEqual({ error: AI_MESSAGES.timeout, tokens: null });
  });

  it("sends a format Anthropic accepts", async () => {
    server.respond(answer(reply({ title: "Row" })));
    await askAi({ system: IMPORT_SYSTEM, content: importContent({ text: "Row", photo: "abc", library }), format: importFormat, maxTokens: 1000 });
    const { schema } = server.sent[0].body.output_config.format;
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== "object") return;
      const o = node as Record<string, unknown>;
      // Every object must be closed with every field required; these keywords are refused.
      if (o.type === "object") {
        expect(o.additionalProperties).toBe(false);
        expect(o.required).toEqual(Object.keys(o.properties as object));
      }
      for (const word of ["minimum", "maximum", "minLength", "maxLength", "maxItems", "nullable"]) expect(o).not.toHaveProperty(word);
      Object.values(o).forEach(visit);
    };
    visit(schema);
    expect(server.sent[0].body.messages[0].content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "abc" } });
    // The library goes as names only.
    expect(JSON.stringify(server.sent[0].body)).not.toContain(SQUAT);
  });
});
