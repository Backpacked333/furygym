import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { formatDate } from "@/lib/format";

export type SearchHit = { group: "Athletes" | "Workouts" | "Programs"; title: string; detail: string; href: string };

/** Console search: athletes by name or email, workouts and online programs by title. Staff only. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer?.isStaff) return NextResponse.json({ error: "forbidden" }, { status: viewer ? 403 : 401 });
  const typed = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (typed.length < 2) return NextResponse.json({ hits: [] });
  // Typed characters are looked for as they are, not as wildcards.
  const like = `%${typed.replace(/[\\%_]/g, "\\$&")}%`;
  const { supabase, gym } = viewer;
  const people = () => supabase.from("gym_members").select("user_id, role, profiles!inner(full_name, email)").eq("gym_id", gym.id).limit(6);
  const [byName, byEmail, workouts, programs] = await Promise.all([
    people().ilike("profiles.full_name", like),
    people().ilike("profiles.email", like),
    supabase.from("workouts").select("id, title, scheduled_date, is_template, tracks(name)").eq("gym_id", gym.id).ilike("title", like)
      .or("scheduled_date.not.is.null,is_template.eq.true").order("scheduled_date", { ascending: false, nullsFirst: false }).limit(6),
    supabase.from("programs").select("id, name, duration_weeks").eq("gym_id", gym.id).ilike("name", like).limit(4),
  ]);
  const failed = byName.error ?? byEmail.error ?? workouts.error ?? programs.error;
  if (failed) return NextResponse.json({ error: "Search is not available right now." }, { status: 500 });

  const seen = new Set<string>();
  const hits: SearchHit[] = [
    ...[...(byName.data ?? []), ...(byEmail.data ?? [])].filter((m) => !seen.has(m.user_id) && seen.add(m.user_id)).slice(0, 6)
      .map((m) => ({ group: "Athletes" as const, title: m.profiles.full_name || m.profiles.email || "Member", detail: m.role === "athlete" ? (m.profiles.email ?? "") : m.role, href: `/admin/members/${m.user_id}` })),
    ...(workouts.data ?? []).map((w) => ({
      group: "Workouts" as const, title: w.title, href: `/admin/programming/workouts/${w.id}`,
      detail: [w.tracks?.name, w.is_template ? "Template" : w.scheduled_date ? formatDate(w.scheduled_date) : null].filter(Boolean).join(" · "),
    })),
    ...(programs.data ?? []).map((p) => ({ group: "Programs" as const, title: p.name, detail: `${p.duration_weeks} weeks`, href: `/admin/programs/${p.id}` })),
  ];
  return NextResponse.json({ hits });
}
