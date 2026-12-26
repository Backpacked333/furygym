import { NextResponse } from "next/server";
import type { z } from "zod";
import { fail } from "@/lib/action";
import { getViewer } from "@/lib/auth";
import { AI_MESSAGES, aiReady, askAi } from "./client";

type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;

export const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The signed-in coach, admin or owner, or the response that turns the request away. */
export async function staffForAi(): Promise<Viewer | NextResponse> {
  const viewer = await getViewer();
  if (!viewer) return refuse("Your session has ended. Sign in again in another tab, then retry.", 401);
  if (!viewer.isStaff) return refuse("You do not have permission to do that.", 403);
  if (!aiReady()) return refuse(AI_MESSAGES.off, 503);
  return viewer;
}

/** Counts the request against the gym's daily limit, makes it, and records what it used. */
export async function countedAsk<T extends z.ZodType>(viewer: Viewer, kind: "import" | "reply", request: Parameters<typeof askAi<T>>[0], signal: AbortSignal): Promise<{ data: z.infer<T> } | NextResponse> {
  const { data: id, error } = await viewer.supabase.rpc("claim_ai_request", { p_gym: viewer.gym.id, p_kind: kind });
  if (error) return refuse(fail(error)!.error!, error.message === "ai_limit_reached" ? 429 : 403);
  const result = await askAi(request, signal);
  if (result.tokens) {
    const { error: recordError } = await viewer.supabase.rpc("record_ai_tokens", { p_id: id, p_input: result.tokens.input, p_output: result.tokens.output });
    // The coach's work matters more than the token count, which is only for the settings page.
    if (recordError) console.error("Could not record AI tokens", recordError.message);
  }
  return "error" in result ? refuse(result.error, 502) : { data: result.data };
}
