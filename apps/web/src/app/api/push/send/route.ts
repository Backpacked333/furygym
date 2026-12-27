import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { pushReady, sendPushes } from "@/lib/push/apns";
import { pushPayload } from "@/lib/push/message";
import { createAdminClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const BATCH = 25;
/** Stops taking more in time to finish what it has. The next run, a minute later, does the rest. */
const WORK_FOR_MS = 30_000;

const digest = (text: string) => createHash("sha256").update(text).digest();

// Called once a minute by the database (private.run_push) while something is waiting. Runs may
// overlap: the database never gives the same item to two of them.
export async function POST(request: Request) {
  const given = request.headers.get("authorization") ?? "";
  if (!env.pushSecret || !timingSafeEqual(digest(given), digest(`Bearer ${env.pushSecret}`))) {
    return NextResponse.json({ error: "forbidden" }, { status: 401 });
  }
  if (!pushReady()) return NextResponse.json({ error: "push_not_configured" }, { status: 503 });

  const db = createAdminClient();
  const started = Date.now();
  const failures = new Set<string>();
  let sent = 0;
  let failed = 0;
  while (Date.now() - started < WORK_FOR_MS) {
    const { data: rows, error } = await db.rpc("claim_push", { p_limit: BATCH });
    if (error) {
      console.error("could not read the push queue", error.message);
      return NextResponse.json({ error: "queue_unavailable", sent, failed }, { status: 500 });
    }
    // The claim looks past rows that are no longer true, so an empty batch means nothing is waiting.
    if (!rows.length) break;
    const pushes = rows.map((row) => ({ id: row.id, token: row.token, sandbox: row.sandbox, expiresAt: row.expires_at, collapseId: row.subject_id, payload: pushPayload(row) }));
    const confirm = async (push: { id: string }) => (await db.rpc("confirm_push", { p_id: push.id }).throwOnError()).data === true;
    await sendPushes(pushes, confirm, async (push, result) => {
      if (result === "sent") sent++;
      else if (result !== "gone") { failed++; failures.add(result); }
      const { error: unsaved } = await db.rpc("finish_push", { p_id: push.id, p_result: result });
      if (unsaved) console.error("could not record a push result", unsaved.message);
    });
  }
  // Never the phone's token or the athlete: only what Apple said.
  if (failures.size) console.error("pushes failed", failed, [...failures]);
  return NextResponse.json({ sent, failed });
}
