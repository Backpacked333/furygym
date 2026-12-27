import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";

// Camera tracking: the website's part. The box in the gym talks only to the three routes under
// /api/vision, with the key it was given when it was added on the Cameras page. The database
// checks that key and decides what the box may know (supabase/migrations/20270101000001_vision.sql).

/** How many events a box may send at once. It sends every few seconds, so this is minutes of a full gym. */
export const MAX_EVENTS = 200;
/** A face photo as the app sends it: a small JPEG, already cropped. */
export const MAX_PHOTO_BYTES = 400_000;
/** A box that has not asked for the roster for this long is treated as not running. */
export const BOX_ONLINE_MS = 2 * 60_000;

const time = z.iso.datetime({ offset: true });
const share = z.number().min(0).max(1).nullish();
const about = { id: z.string().min(8).max(80), session: z.uuid() };

/** What a box may send. The database checks again that each event belongs to a visit under way. */
export const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bound"), ...about, at: time, by: z.enum(["checkin", "zone", "face"]).optional() }),
  z.object({ type: z.literal("lost"), ...about, at: time }),
  z.object({ type: z.literal("ended"), ...about, at: time }),
  z.object({
    type: z.literal("set"), ...about,
    zone: z.string().max(40).nullish(),
    exercise: z.string().regex(/^[a-z0-9_]{1,40}$/),
    exercise_id: z.uuid().nullish(),
    started_at: time,
    ended_at: time,
    reps: z.number().int().min(0).max(1000).nullish(),
    load_kg: z.number().min(0).max(1000).nullish(),
    distance_m: z.number().min(0).max(100_000).nullish(),
    confidence: z.object({ exercise: share, reps: share, load: share }).nullish(),
  }),
]);
export type VisionEvent = z.infer<typeof eventSchema>;

/** The key a box sent, or null. Never logged. */
export function boxKey(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const key = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  return /^hvb_[0-9a-f]{64}$/.test(key) ? key : null;
}

export function boxStatus(seenAt: string | null | undefined, now: number): "never" | "online" | "offline" {
  if (!seenAt) return "never";
  return now - new Date(seenAt).getTime() <= BOX_ONLINE_MS ? "online" : "offline";
}

// MARK: face photos at rest

/** Whether face photos can be kept: the key that protects them is set. */
export const photosReady = () => Boolean(env.visionPhotoKey);

const lock = () => {
  if (!env.visionPhotoKey) throw new Error("VISION_PHOTO_KEY is not set");
  return Buffer.from(hkdfSync("sha256", env.visionPhotoKey, "", "hyrox-vision-faces", 32));
};

/** Tied to the member, so a row copied onto someone else's account cannot be opened. */
export function sealPhoto(photo: Buffer, user: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", lock(), iv).setAAD(Buffer.from(user));
  const sealed = Buffer.concat([cipher.update(photo), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

/** Null when it cannot be opened: the key was changed, or the row is not this member's. */
export function unsealPhoto(sealed: string, user: string): Buffer | null {
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", lock(), raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(user)).setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}

/** A JPEG by its first and last bytes. What is in it is for the box to judge. */
export function isJpeg(photo: Buffer): boolean {
  return photo.length > 1000 && photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff && photo[photo.length - 2] === 0xff && photo[photo.length - 1] === 0xd9;
}

// MARK: wording the gym can start from

/** Shown in the editor until the gym publishes its own. A starting point for a lawyer, not legal advice. */
export const STARTER_WORDING: Record<"tracking" | "face", { title: string; body: string }> = {
  tracking: {
    title: "Camera workout tracking",
    body: [
      "DRAFT FOR YOUR LAWYER TO REVIEW. Replace this text before switching the cameras on.",
      "",
      "If you agree, cameras in the training area will follow you during your visits and note the exercises you do, the number of reps, the weight where it can be read, and when each set started and ended.",
      "",
      "How it works. When you scan your check-in code at the front desk, the system starts following the person standing at the desk. It follows your body's position and movement. It does not record or keep video, and it does not use your face unless you separately agree to that.",
      "",
      "Who sees it. Only you. What the cameras noted is offered to you in the app so you can add it to your training log. Coaches and other members cannot see it unless you save it to your log or share it yourself.",
      "",
      "How long it is kept. What the cameras noted is deleted after [14] days, whether or not you used it. Anything you save to your training log is kept as part of your log.",
      "",
      "It is your choice. You do not have to agree to train here, and nothing about your membership changes if you do not. You can stop at any time in the app under Profile > Camera tracking, or by asking at the front desk. Stopping deletes what the cameras noted about you.",
      "",
      "We do not sell this information or share it with anyone outside the gym.",
    ].join("\n"),
  },
  face: {
    title: "Face photo for camera tracking",
    body: [
      "DRAFT FOR YOUR LAWYER TO REVIEW. Replace this text before switching the cameras on.",
      "",
      "This is optional and separate from camera workout tracking.",
      "",
      "If you agree, you give us one photo of your face. During your visits, the system in the gym compares it with what the cameras see, only to find you again when it has lost track of you. This comparison is a measurement of your face (biometric information).",
      "",
      "Where it is kept. The photo is stored encrypted. The measurement made from it exists only on the computer in the gym while you are checked in, and is not stored.",
      "",
      "How long it is kept. Your photo is deleted when you withdraw this agreement, when your membership ends, or after one year without a visit, whichever comes first.",
      "",
      "We do not sell, lease, trade or share your photo or the measurement with anyone.",
      "",
      "You can withdraw at any time in the app under Profile > Camera tracking, or by asking at the front desk. Camera tracking works without it: you can tell the app where you are instead.",
    ].join("\n"),
  },
};
