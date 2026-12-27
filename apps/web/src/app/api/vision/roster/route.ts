import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { boxKey } from "@/lib/vision";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Asked every few seconds by a box in the gym: the places on the floor, what is being trained
// today, and the visits under way as bare numbers. Also how staff see that the box is running.
export async function GET(request: Request) {
  const key = boxKey(request);
  if (!key) return answer({ error: "forbidden" }, 401);
  const { data, error } = await createAdminClient().rpc("vision_roster", { p_token: key });
  if (error) return answer({ error: "unavailable" }, 503);
  if (!data) return answer({ error: "forbidden" }, 401);
  return answer(data as object);
}
