import { beforeAll, describe, expect, it } from "vitest";
import { anon, gymId, newAthlete, service, signIn } from "./helpers";

let gym: string;
let owner: Awaited<ReturnType<typeof signIn>>;
let coach: Awaited<ReturnType<typeof signIn>>;
const db = service();
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  gym = await gymId();
  owner = await signIn("owner@furyco.test");
  coach = await signIn("coach@furyco.test");
});

describe("Fury Hub", () => {
  it("shows athletes what is published and still current, and staff everything", async () => {
    const athlete = await newAthlete("hub-reader");
    const rows = [
      { gym_id: gym, kind: "announcement", title: "Hub: open", published: true },
      { gym_id: gym, kind: "announcement", title: "Hub: ends soon", published: true, ends_on: day(2) },
      { gym_id: gym, kind: "announcement", title: "Hub: over", published: true, ends_on: day(-2) },
      { gym_id: gym, kind: "announcement", title: "Hub: draft", published: false },
    ];
    expect((await coach.from("hub_posts").insert(rows)).error).toBeNull();

    const seen = await athlete.client.from("hub_posts").select("title").like("title", "Hub:%").order("title");
    expect(seen.data?.map((r) => r.title)).toEqual(["Hub: ends soon", "Hub: open"]);
    expect((await owner.from("hub_posts").select("title").like("title", "Hub:%")).data).toHaveLength(4);
    expect((await anon().from("hub_posts").select("title")).data ?? []).toEqual([]);
    await db.from("hub_posts").delete().like("title", "Hub:%");
  });

  it("lets only staff write", async () => {
    const athlete = await newAthlete("hub-writer");
    const made = await owner.from("hub_posts").insert({ gym_id: gym, kind: "offer", title: "Kept" }).select("id").single();
    expect(made.error).toBeNull();
    expect((await athlete.client.from("hub_posts").insert({ gym_id: gym, kind: "offer", title: "Mine" })).error).not.toBeNull();
    await athlete.client.from("hub_posts").update({ title: "Changed" }).eq("id", made.data!.id);
    await athlete.client.from("hub_posts").delete().eq("id", made.data!.id);
    expect((await db.from("hub_posts").select("title").eq("id", made.data!.id).single()).data?.title).toBe("Kept");
    await db.from("hub_posts").delete().eq("id", made.data!.id);
  });

  it("refuses links that are not web pages, and a video or shop without one", async () => {
    const post = (extra: object) => owner.from("hub_posts").insert({ gym_id: gym, title: "Refused", ...extra });
    for (const link of ["javascript:alert(1)", "tel:911", "http://example.com", "https://a b"]) {
      expect((await post({ kind: "offer", link })).error?.code).toBe("23514");
    }
    expect((await post({ kind: "video" })).error?.code).toBe("23514");
    expect((await post({ kind: "shop" })).error?.code).toBe("23514");
    expect((await post({ kind: "video", link: "https://youtu.be/x", duration: "long" })).error?.code).toBe("23514");
  });
});
