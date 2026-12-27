import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticate } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { boxKey, isJpeg, MAX_PHOTO_BYTES, photosReady, sealPhoto, unsealPhoto } from "@/lib/vision";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const refuse = (error: string, status: number, message: string) => answer({ error, message }, status);

// A member gives the photo the cameras may use to find them again. Only ever the caller's own: the
// member comes from their session. It is encrypted here, before the database sees it. Taking it
// back needs no route: withdrawing the agreement in the app deletes it.
export async function PUT(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return refuse("not_authenticated", 401, "Please sign in again.");
  if (!photosReady()) return refuse("photos_not_configured", 503, "Face photos are not available yet.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) return refuse("photo_too_large", 413, "That photo is too large.");
  const photo = Buffer.from(await request.arrayBuffer());
  if (photo.length > MAX_PHOTO_BYTES) return refuse("photo_too_large", 413, "That photo is too large.");
  if (!isJpeg(photo)) return refuse("invalid_photo", 400, "That photo could not be read. Take it again.");

  const db = createAdminClient(auth.user.id);
  const { data: gym } = await db.rpc("default_gym_id");
  if (!gym) return refuse("unavailable", 503, "Try again in a moment.");
  const { error } = await db.rpc("save_vision_face", { p_user: auth.user.id, p_gym: gym, p_photo: sealPhoto(photo, auth.user.id) });
  if (error?.message.includes("consent_required")) return refuse("consent_required", 409, "Agree to the face photo first.");
  if (error) return refuse("unavailable", 503, "Try again in a moment.");
  return answer({ saved: true });
}

// A box asks for the photo of one visit under way, to look for that member. It is given the
// picture and nothing else: no name, no member number.
export async function GET(request: Request) {
  const key = boxKey(request);
  const session = z.uuid().safeParse(new URL(request.url).searchParams.get("session"));
  if (!key) return answer({ error: "forbidden" }, 401);
  if (!session.success) return answer({ error: "invalid_request" }, 400);
  if (!photosReady()) return answer({ error: "not_found" }, 404);
  const { data, error } = await createAdminClient().rpc("vision_face", { p_token: key, p_session: session.data });
  if (error) return answer({ error: "unavailable" }, 503);
  const found = data as { photo: string; user_id: string } | null;
  const photo = found ? unsealPhoto(found.photo, found.user_id) : null;
  // The same answer for a wrong key, a visit that is over and a member who gave no photo.
  if (!photo) return answer({ error: "not_found" }, 404);
  return new NextResponse(new Uint8Array(photo), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
}
