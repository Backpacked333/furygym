import { dateInZone, formatDate, formatTime } from "@/lib/format";
import type { Database } from "@/lib/database.types";

export type Claimed = Database["public"]["Functions"]["claim_push"]["Returns"][number];

// Titles are the gym's own and have no length limit, while Apple allows 4 KB in all.
const clip = (text: string) => (text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text);

function wording(row: Claimed): { title: string; body: string } {
  // What a coach wrote stays out of it: this can be read on a locked phone.
  if (row.kind === "reply") return { title: "Your coach replied", body: `About ${clip(row.workout_title)}.` };
  const day = formatDate(dateInZone(new Date(row.starts_at), row.timezone));
  const when = `${clip(row.class_title)}, ${day} at ${formatTime(row.starts_at, row.timezone)}.`;
  return row.kind === "waitlist"
    ? { title: "You’re in", body: `${when} Can’t make it? Cancel in the app.` }
    : { title: "Class cancelled", body: when };
}

/** What the phone receives. The app reads `kind` and `id` to open the right screen (HyroxCore's PushNotice). */
export function pushPayload(row: Claimed) {
  return {
    aps: {
      alert: wording(row),
      sound: "default",
      // Wakes the app so it can drop the reminder it set for a class that is not happening.
      ...(row.kind === "cancelled" ? { "content-available": 1 } : {}),
    },
    kind: row.kind,
    id: row.kind === "reply" ? row.log_id : row.session_id,
  };
}
