import { NextResponse } from "next/server";
import { IMPORT_SYSTEM, MAX_TEXT, importContent, importFormat, toBlocks, type LibraryExercise } from "@/lib/ai/import";
import { countedAsk, refuse, staffForAi } from "@/lib/ai/request";

export const maxDuration = 180;

const MAX_PHOTO = 3_000_000;

// Turns a coach's text or whiteboard photo into workout blocks. Nothing is saved: the editor shows
// the blocks and the coach decides. A route rather than a server action, because Next runs a page's
// actions one at a time, so a slow import would hold up "Save workout".
export async function POST(request: Request) {
  const viewer = await staffForAi();
  if (viewer instanceof NextResponse) return viewer;

  const form = await request.formData().catch(() => null);
  if (!form) return refuse("That could not be read. Try again with less text or a smaller photo.", 400);
  const typed = form.get("text");
  const text = typeof typed === "string" ? typed.trim() : "";
  const file = form.get("photo");
  if (text.length > MAX_TEXT) return refuse("That is too much text. Paste one workout at a time.", 400);

  let photo: string | null = null;
  if (file instanceof File) {
    if (file.size > MAX_PHOTO) return refuse("That photo is too large.", 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    // The browser always sends a JPEG it has redrawn itself, without the location a phone stores.
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return refuse("That file is not a photo that can be read.", 400);
    photo = bytes.toString("base64");
  }
  if (!text && !photo) return refuse("Paste a workout or choose a photo first.", 400);

  const { data: library, error } = await viewer.supabase.from("exercises").select("id, name, default_metrics, video_url").eq("archived", false).order("name");
  if (error) return refuse("Your exercise library could not be loaded. Try again.", 500);

  const answer = await countedAsk(viewer, "import", { system: IMPORT_SYSTEM, content: importContent({ text, photo, library }), format: importFormat, maxTokens: 16_000 }, request.signal);
  if (answer instanceof NextResponse) return answer;

  const workout = toBlocks(answer.data, library as LibraryExercise[]);
  if (!workout.items.length) return refuse(["No workout was found in that.", ...workout.notes].join(" "), 422);
  return NextResponse.json(workout);
}
