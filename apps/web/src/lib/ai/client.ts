import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "@/lib/env";

// The only file that talks to Anthropic. The AI is given no tools: all it can do is fill in the
// format it is asked for, and what comes back is shown to a coach, never saved or sent by itself.

/** Both are needed. Without them every AI button is hidden. */
export const aiReady = () => Boolean(env.anthropicApiKey && env.anthropicModel);

/** Long enough for a full whiteboard. Covers the one automatic retry too. */
const TIME_LIMIT_MS = 110_000;

export const AI_MESSAGES = {
  off: "AI is not set up for this gym.",
  refused: "The AI would not answer this one. Please write it yourself.",
  tooLong: "That is too much to do in one go. Try a smaller part of it.",
  unusable: "The AI’s answer could not be used. Try again, or write it yourself.",
  timeout: "The AI took too long. Try again, or write it yourself.",
  busy: "The AI service is busy or cannot be reached. Try again in a minute.",
  setup: "The AI service did not accept the request. Ask whoever manages the website to check the Anthropic key, model and credit.",
} as const;

export type AiResult<T> = { data: T; tokens: Tokens } | { error: string; tokens: Tokens | null };
type Tokens = { input: number; output: number };
type Content = Anthropic.Beta.BetaContentBlockParam[];

/** Asks for one answer in the given format. Never throws: failures come back as a message for the coach. */
export async function askAi<T extends z.ZodType>(request: { system: string; content: Content; format: T; maxTokens: number }, signal?: AbortSignal): Promise<AiResult<z.infer<T>>> {
  if (!env.anthropicApiKey || !env.anthropicModel) return { error: AI_MESSAGES.off, tokens: null };
  const client = new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 1 });
  const limit = AbortSignal.timeout(TIME_LIMIT_MS);

  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await client.beta.messages.create(
      {
        model: env.anthropicModel,
        max_tokens: request.maxTokens,
        system: request.system,
        messages: [{ role: "user", content: request.content }],
        output_config: { effort: "medium", format: betaZodOutputFormat(request.format) },
        // If the model declines a request, Anthropic tries its recommended substitute once.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal: signal ? AbortSignal.any([signal, limit]) : limit },
    );
  } catch (error) {
    return { error: explain(error), tokens: null };
  }

  const tokens = countTokens(message.usage);
  // Why it stopped comes first: only a finished answer is safe to read.
  if (message.stop_reason === "refusal") return { error: AI_MESSAGES.refused, tokens };
  if (message.stop_reason === "max_tokens" || message.stop_reason === "model_context_window_exceeded") return { error: AI_MESSAGES.tooLong, tokens };
  if (message.stop_reason !== "end_turn") return { error: AI_MESSAGES.unusable, tokens };

  const answer = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).at(-1);
  try {
    const parsed = request.format.safeParse(JSON.parse(answer ?? ""));
    return parsed.success ? { data: parsed.data, tokens } : { error: AI_MESSAGES.unusable, tokens };
  } catch {
    return { error: AI_MESSAGES.unusable, tokens };
  }
}

/** Every attempt that ran, so the count includes one the first model declined. */
function countTokens(usage: Anthropic.Beta.BetaUsage): Tokens {
  const attempts = usage.iterations?.length ? usage.iterations : [usage];
  return attempts.reduce(
    (sum, a) => ({
      input: sum.input + a.input_tokens + (a.cache_creation_input_tokens ?? 0) + (a.cache_read_input_tokens ?? 0),
      output: sum.output + a.output_tokens,
    }),
    { input: 0, output: 0 },
  );
}

function explain(error: unknown): string {
  if (error instanceof Anthropic.APIUserAbortError || error instanceof Anthropic.APIConnectionTimeoutError) return AI_MESSAGES.timeout;
  // Enough to look the failure up in the Anthropic console, and nothing that was in the request.
  if (error instanceof Anthropic.APIError) console.error("Anthropic request failed", { status: error.status, type: error.type, requestId: error.requestID });
  else console.error("Anthropic request failed", error instanceof Error ? error.name : "unknown error");
  if (error instanceof Anthropic.ContentTooLargeError) return AI_MESSAGES.tooLong;
  if (error instanceof Anthropic.APIConnectionError || error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) return AI_MESSAGES.busy;
  return AI_MESSAGES.setup;
}
