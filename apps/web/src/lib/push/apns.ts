import { createPrivateKey, sign } from "node:crypto";
import { connect } from "node:http2";
import { env } from "@/lib/env";

// The only file that talks to Apple. Node's own HTTP/2 and signing are all it needs.

/** All are needed. Without them nothing is sent and the queue is left to expire. */
export const pushReady = () => Boolean(env.apns && env.pushSecret);

export type Push = {
  token: string;
  sandbox: boolean;
  /** When it stops being worth delivering, for a phone that is switched off now. */
  expiresAt: string;
  /** A newer notification about the same thing replaces the older one on the phone. */
  collapseId: string;
  payload: object;
};

/** "sent", "gone" when the phone no longer has the app, or what Apple said. */
export type PushResult = "sent" | "gone" | (string & {});

const REQUEST_LIMIT_MS = 10_000;
// Apple refuses keys signed over an hour ago, and more than one new one every 20 minutes.
const KEY_LIFE_MS = 40 * 60_000;
let signed: { value: string; at: number; keyId: string } | null = null;

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function authorization(apns: NonNullable<typeof env.apns>, now = Date.now()): string {
  if (signed && signed.keyId === apns.keyId && now - signed.at < KEY_LIFE_MS) return signed.value;
  const unsigned = `${encode({ alg: "ES256", kid: apns.keyId })}.${encode({ iss: apns.teamId, iat: Math.floor(now / 1000) })}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key: createPrivateKey(apns.privateKey), dsaEncoding: "ieee-p1363" });
  signed = { value: `bearer ${unsigned}.${signature.toString("base64url")}`, at: now, keyId: apns.keyId };
  return signed.value;
}

/**
 * Sends each push and hands its result to `done` as soon as it is known. Never throws for a failed push.
 * `confirm` is asked about each one last, once Apple can be reached: on false it is left out, with no result.
 */
export async function sendPushes<T extends Push>(
  pushes: T[],
  confirm: (push: T) => Promise<boolean>,
  done: (push: T, result: PushResult) => Promise<void>,
): Promise<void> {
  const apns = env.apns;
  if (!apns) throw new Error("Push is not set up.");
  const auth = authorization(apns);
  // Apple's two services are separate hosts; one connection to each carries everything.
  await Promise.all([false, true].map(async (sandbox) => {
    const batch = pushes.filter((p) => p.sandbox === sandbox);
    if (!batch.length) return;
    const session = connect(process.env.APNS_BASE_URL || (sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com"));
    // Every open request fails with the connection, and one that cannot be opened is caught below, so
    // each still gets its own result.
    session.on("error", () => {});
    try {
      const reached = await connected(session);
      await Promise.all(batch.map(async (push) => {
        if (!reached) return done(push, "Could not reach Apple");
        const wanted = await confirm(push).catch(() => null);
        if (wanted === null) return done(push, "Could not confirm the phone");
        if (wanted) await done(push, await send(session, push, auth, apns.bundleId).catch((): PushResult => "Could not reach Apple"));
      }));
    } finally {
      session.destroy();
    }
  }));
}

function connected(session: ReturnType<typeof connect>): Promise<boolean> {
  return new Promise((resolve) => {
    const limit = setTimeout(() => resolve(false), REQUEST_LIMIT_MS);
    const answer = (reached: boolean) => { clearTimeout(limit); resolve(reached); };
    session.once("connect", () => answer(true));
    session.once("close", () => answer(false));
  });
}

function send(session: ReturnType<typeof connect>, push: Push, auth: string, topic: string): Promise<PushResult> {
  return new Promise((resolve) => {
    if (session.destroyed) return resolve("Could not reach Apple");
    // Before the request is opened, so that one which cannot be written never reaches Apple half made.
    const payload = JSON.stringify(push.payload);
    const request = session.request({
      ":method": "POST",
      ":path": `/3/device/${push.token}`,
      authorization: auth,
      "apns-topic": topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(new Date(push.expiresAt).getTime() / 1000)),
      "apns-collapse-id": push.collapseId,
      "content-type": "application/json",
    });
    let status = 0;
    let body = "";
    request.setEncoding("utf8");
    request.setTimeout(REQUEST_LIMIT_MS, () => { resolve("Apple took too long"); request.close(); });
    request.on("response", (headers) => { status = Number(headers[":status"]); });
    request.on("data", (chunk: string) => { body += chunk; });
    request.on("error", () => resolve("Could not reach Apple"));
    // Also runs after an error or a timeout, when the first answer has already been given.
    request.on("close", () => resolve(status ? outcome(status, body) : "Could not reach Apple"));
    request.end(payload);
  });
}

function outcome(status: number, body: string): PushResult {
  if (status === 200) return "sent";
  let reason = "";
  try { reason = String(JSON.parse(body).reason ?? ""); } catch { /* Apple gave no reason. */ }
  if (status === 410 || reason === "BadDeviceToken") return "gone";
  if (reason === "ExpiredProviderToken") signed = null;
  return `${status} ${reason}`.trim().slice(0, 100);
}
