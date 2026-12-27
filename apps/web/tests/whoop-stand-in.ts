import { createServer } from "node:http";

// Stands in for WHOOP in the tests: the same addresses and answers, no account, and the tests can see
// what was asked. Like WHOOP, it cancels a refresh key the moment it is used.

export type WhoopWorkout = { id: string; start: string; end: string; sport_name?: string; score_state: string; score?: Record<string, unknown> };

export async function whoopStandIn(port = 0) {
  const state = {
    asked: [] as { method: string; path: string; query: URLSearchParams; form: URLSearchParams; authorization?: string }[],
    workouts: [] as WhoopWorkout[],
    recoveries: [] as object[],
    /** Keys that work now. */
    access: new Set<string>(),
    refresh: new Set<string>(),
    expiresIn: 3600,
    /** Answers everything with this instead. */
    failWith: null as null | { status: number; body?: object },
    renewalDelayMs: 0,
  };
  let issued = 0;
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", async () => {
      const url = new URL(request.url!, "http://whoop");
      const form = new URLSearchParams(raw);
      state.asked.push({ method: request.method!, path: url.pathname, query: url.searchParams, form, authorization: request.headers.authorization });
      const reply = (status: number, body?: object) => response.writeHead(status, { "content-type": "application/json" }).end(body ? JSON.stringify(body) : "");
      if (state.failWith) return reply(state.failWith.status, state.failWith.body);
      if (url.pathname === "/oauth/oauth2/token") {
        if (form.get("client_secret") !== "whoop-secret") return reply(401, { error: "invalid_client" });
        if (form.get("grant_type") === "refresh_token") {
          if (!state.refresh.delete(form.get("refresh_token")!)) return reply(400, { error: "invalid_grant" });
          state.access.clear();
          await new Promise((resolve) => setTimeout(resolve, state.renewalDelayMs));
        } else if (form.get("code") !== "good-code") return reply(400, { error: "invalid_grant" });
        const pair = { access_token: `access-${++issued}`, refresh_token: `refresh-${issued}` };
        state.access.add(pair.access_token);
        state.refresh.add(pair.refresh_token);
        return reply(200, { ...pair, expires_in: state.expiresIn, scope: "offline", token_type: "bearer" });
      }
      const key = (request.headers.authorization ?? "").replace("Bearer ", "");
      if (!state.access.has(key)) return reply(401);
      if (url.pathname === "/developer/v2/user/access" && request.method === "DELETE") { state.access.delete(key); return response.writeHead(204).end(); }
      if (url.pathname === "/developer/v2/activity/workout") return reply(200, { records: state.workouts });
      if (url.pathname === "/developer/v2/recovery") return reply(200, { records: state.recoveries });
      reply(404);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    state,
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
