import { generateKeyPairSync, verify, type KeyObject } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type ServerHttp2Session } from "node:http2";

// Stands in for Apple's push service in the unit and browser tests: the same protocol, no account,
// and the tests can see exactly what a phone would have been sent.

export type Pushed = { headers: IncomingHttpHeaders; token: string; payload: { aps: { alert: { title: string; body: string } } & Record<string, unknown>; kind: string; id: string } };
type Reply = { status: number; reason?: string } | "silence";

/** A key like the one Apple issues, made up for the test run. */
export function newKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { pem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), publicKey };
}

/** The claims in a request's key, or null if Apple would not accept the signature. */
export function readAuthorization(header: string | undefined, publicKey: KeyObject) {
  const [head, claims, signature] = (header ?? "").replace(/^bearer /, "").split(".");
  const ok = verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature ?? "", "base64url"));
  const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  return ok ? { ...read(head), ...read(claims) } : null;
}

export async function appleStandIn(port = 0) {
  const sent: Pushed[] = [];
  const open = new Set<ServerHttp2Session>();
  let next: (token: string) => Reply = () => ({ status: 200 });
  const server = createServer();
  server.on("session", (session) => { open.add(session); session.on("close", () => open.delete(session)); });
  server.on("stream", (stream, headers) => {
    let raw = "";
    stream.on("error", () => {});
    stream.on("data", (chunk) => (raw += chunk));
    stream.on("end", () => {
      const token = String(headers[":path"]).split("/").at(-1)!;
      sent.push({ headers, token, payload: JSON.parse(raw) });
      const reply = next(token);
      if (reply === "silence") return;
      stream.respond({ ":status": reply.status, "content-type": "application/json" });
      stream.end(reply.reason ? JSON.stringify({ reason: reply.reason }) : "");
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    sent,
    /** What each phone's push gets from now on. */
    respond: (reply: Reply | ((token: string) => Reply)) => { next = typeof reply === "function" ? reply : () => reply; },
    close: () => new Promise<void>((resolve) => { for (const s of open) s.destroy(); server.close(() => resolve()); }),
  };
}
