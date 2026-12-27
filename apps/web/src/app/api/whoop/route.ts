import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticate } from "@/lib/api-auth";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import { connect, disconnect, isConnected, recoverySince, signInUrl, WhoopError, workoutsBetween } from "@/lib/whoop";

/** Long enough to wait for another request that is renewing the keys. */
export const maxDuration = 60;

const time = z.iso.datetime({ offset: true });
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  // WHOOP asks for exactly eight characters.
  z.object({ action: z.literal("sign_in"), state: z.string().regex(/^[A-Za-z0-9]{8}$/) }),
  z.object({ action: z.literal("connect"), code: z.string().min(1).max(2000) }),
  z.object({ action: z.literal("workouts"), start: time, end: time })
    .refine(({ start, end }) => { const hours = (Date.parse(end) - Date.parse(start)) / 3_600_000; return hours > 0 && hours <= 26; }),
  z.object({ action: z.literal("recovery"), since: time }),
  z.object({ action: z.literal("disconnect") }),
]);

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const refuse = (error: string, status: number, message: string) => answer({ error, message }, status);

const problems: Record<WhoopError["code"], [status: number, message: string]> = {
  not_connected: [409, "WHOOP is no longer connected. Connect it again in Settings."],
  refused: [409, "WHOOP did not allow this. Disconnect it in Settings, then connect it again."],
  busy: [503, "WHOOP is busy. Try again in a minute."],
  unavailable: [502, "WHOOP could not be reached. Try again later."],
};

// A member's own WHOOP account, for the iPhone app. Only ever the caller's: the member comes from
// their session, never from the request.
export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return refuse("not_authenticated", 401, "Please sign in again.");
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("invalid_request", 400, "That request could not be read.");
  const input = parsed.data;
  if (!env.whoop) return input.action === "status" ? answer({ available: false, connected: false }) : refuse("whoop_not_configured", 503, "WHOOP is not available yet.");

  const [db, user] = [createAdminClient(), auth.user.id];
  try {
    switch (input.action) {
      case "status": return answer({ available: true, connected: await isConnected(db, user) });
      case "sign_in": return answer({ url: signInUrl(input.state) });
      case "connect": await connect(db, user, input.code); return answer({ connected: true });
      case "workouts": return answer({ workouts: await workoutsBetween(db, user, input.start, input.end) });
      case "recovery": return answer({ recovery: await recoverySince(db, user, input.since) });
      case "disconnect": await disconnect(db, user); return answer({ connected: false });
    }
  } catch (error) {
    if (error instanceof WhoopError) {
      if (input.action === "connect" && error.code === "refused") return refuse("whoop_refused", 409, "WHOOP did not complete the connection. Please try again.");
      return refuse(`whoop_${error.code}`, ...problems[error.code]);
    }
    console.error("WHOOP request failed", input.action, error instanceof Error ? error.message : "");
    return refuse("whoop_failed", 500, "Something went wrong. Please try again.");
  }
}
