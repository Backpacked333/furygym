import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { boxKey, eventSchema, MAX_EVENTS } from "@/lib/vision";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const bodySchema = z.object({ events: z.array(z.unknown()).max(MAX_EVENTS) });

// What a box in the gym saw. It may send the same events again after a dropped connection; each is
// stored once. An event that cannot be read is counted and left out, so the rest are not lost.
export async function POST(request: Request) {
  const key = boxKey(request);
  if (!key) return answer({ error: "forbidden" }, 401);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ error: "invalid_request" }, 400);
  const events = parsed.data.events.map((event) => eventSchema.safeParse(event)).flatMap((result) => (result.success ? [result.data] : []));
  const unreadable = parsed.data.events.length - events.length;

  const { data, error } = await createAdminClient().rpc("ingest_vision_events", { p_token: key, p_events: events });
  if (error) return answer({ error: "unavailable" }, 503);
  // The key is wrong or was revoked. The box stops and shows that on its own screen.
  if (!data) return answer({ error: "forbidden" }, 401);
  const counts = data as { accepted: number; ignored: number };
  return answer({ accepted: counts.accepted, ignored: counts.ignored + unreadable });
}
