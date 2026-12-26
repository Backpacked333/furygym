import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

// Stands in for Anthropic's server in the unit and browser tests, so they need no key, cost nothing
// and can see exactly what would have been sent.

type Block = { type: string; text?: string; source?: { type: string; media_type: string; data: string } };
export type SentRequest = { headers: IncomingMessage["headers"]; body: { model: string; system: string; messages: { role: string; content: Block[] }[]; output_config: { format: { schema: unknown } } } & Record<string, unknown>; text: string };
type Reply = { status?: number; body?: unknown; delayMs?: number };

/** A finished answer, or one that stopped for another reason. */
export const answer = (value: unknown, stop_reason = "end_turn"): Reply => ({
  body: {
    id: "msg_test", type: "message", role: "assistant", model: "stand-in", stop_reason, stop_sequence: null,
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
    usage: { input_tokens: 1200, output_tokens: 340, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  },
});
export const failure = (status: number, type: string): Reply => ({ status, body: { type: "error", error: { type, message: "stand-in failure" } } });

export async function standIn(port = 0) {
  const sent: SentRequest[] = [];
  let next: Reply = answer({});
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const body = JSON.parse(raw);
      sent.push({ headers: request.headers, body, text: body.messages[0].content.map((b: Block) => b.text ?? "").join("\n") });
      const { status = 200, body: reply, delayMs = 0 } = next;
      setTimeout(() => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply)), delayMs);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    sent,
    /** What every request gets from now on. */
    respond: (reply: Reply) => { next = reply; },
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

const EMPTY = {
  section: "", title: "", movement: "", prescription: "", scaling: "", notes: "", log: [] as string[],
  clock: "none", clock_seconds: null, clock_rounds: null, clock_rest_seconds: null,
  sets: null, reps: null, percent_low: null, percent_high: null, set_rest_seconds: null,
};
/** One block as the AI would answer it, with everything not mentioned left empty. */
export const block = (fields: Record<string, unknown>) => ({ ...EMPTY, ...fields });
