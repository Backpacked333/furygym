import Link from "next/link";
import { Avatar, Badge, Card, Empty, Input, PageHeader, StatusBadge, Table, Td, buttonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { dateInZone, formatDate, titleCase } from "@/lib/format";

export const metadata = { title: "Members" };

const FILTERS = [
  ["all", "Everyone"],
  ["active", "Active"],
  ["past_due", "Past due"],
  ["frozen", "Frozen"],
  ["quiet", "Not seen in 14 days"],
  ["none", "No membership"],
  ["staff", "Staff"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const { supabase, gym } = await requireStaff();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const show: Filter = FILTERS.find(([key]) => key === params.show)?.[0] ?? "all";

  const [{ data: members }, { data: memberships }, { data: enrollments }, { data: quiet }] = await Promise.all([
    supabase.from("gym_members").select("user_id, role, status, joined_at, profiles(full_name, email, phone)").order("joined_at", { ascending: false }),
    supabase.from("memberships").select("user_id, status, credits_remaining, membership_plans(name)").in("status", ["active", "past_due", "frozen"]),
    supabase.from("enrollments").select("user_id, programs(name)").eq("status", "active"),
    supabase.rpc("quiet_members", { p_gym: gym.id, p_days: 14 }),
  ]);
  const lastSeen = new Map((quiet ?? []).map((m) => [m.user_id, m.last_visit as string | null]));

  const statusesOf = (userId: string) => (memberships ?? []).filter((x) => x.user_id === userId).map((x) => x.status);
  const matches = (m: { user_id: string; role: string }, filter: Filter) => {
    if (filter === "all") return true;
    if (filter === "staff") return m.role !== "athlete";
    // Staff train for free, so "no membership" is athletes only: the people still to be set up.
    if (filter === "none") return m.role === "athlete" && statusesOf(m.user_id).length === 0;
    if (filter === "quiet") return lastSeen.has(m.user_id);
    return statusesOf(m.user_id).includes(filter);
  };
  const counts = Object.fromEntries(FILTERS.map(([key]) => [key, (members ?? []).filter((m) => matches(m, key)).length])) as Record<Filter, number>;
  const hrefFor = (filter: Filter) => {
    const query = new URLSearchParams();
    if (filter !== "all") query.set("show", filter);
    if (q) query.set("q", q);
    return `/admin/members${query.size ? `?${query}` : ""}`;
  };

  const rows = (members ?? []).filter((m) => {
    if (!matches(m, show)) return false;
    if (!q) return true;
    return `${m.profiles?.full_name ?? ""} ${m.profiles?.email ?? ""}`.toLowerCase().includes(q);
  });

  return (
    <>
      <PageHeader
        eyebrow="Coaching"
        title="Members"
        description={`${members?.length ?? 0} ${members?.length === 1 ? "person" : "people"} at ${gym.name}, athletes and staff.`}
        actions={
          <form className="flex w-full gap-2 sm:w-96">
            {show !== "all" ? <input type="hidden" name="show" value={show} /> : null}
            <Input name="q" defaultValue={q} placeholder="Search by name or email" className="py-2" />
            <button className={buttonClass("secondary")}>Search</button>
          </form>
        }
      />
      <nav aria-label="Filter members" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <Link key={key} href={hrefFor(key)} aria-current={show === key ? "page" : undefined} className={`inline-flex h-9 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition-colors ${show === key ? "bg-ink text-bg" : "bg-fill text-muted hover:text-ink"}`}>
            {label} <span className={`figure text-[15px] ${key === "past_due" && counts[key] && show !== key ? "text-warn" : "opacity-60"}`}>{counts[key]}</span>
          </Link>
        ))}
      </nav>
      <Card>
        {rows.length ? (
          <Table head={["Name", "Role", "Membership", "Programs", "Joined"]} secondary={[1, 3, 4]}>
            {rows.map((m) => {
              const mine = (memberships ?? []).filter((x) => x.user_id === m.user_id);
              const programs = (enrollments ?? []).filter((x) => x.user_id === m.user_id);
              return (
                <tr key={m.user_id} className="relative transition-colors hover:bg-fill-soft">
                  <Td>
                    <span className="flex items-center gap-3">
                      <Avatar name={m.profiles?.full_name} size={36} />
                      <span className="min-w-0">
                        {/* The whole row opens the person. */}
                        <Link href={`/admin/members/${m.user_id}`} className="font-semibold leading-tight after:absolute after:inset-0">{m.profiles?.full_name || "(no name)"}</Link>
                        <span className="block text-[13px] text-muted max-md:max-w-36 max-md:truncate">{m.profiles?.email}</span>
                      </span>
                    </span>
                  </Td>
                  <Td className="max-md:hidden">{m.role === "athlete" ? <span className="text-muted">Athlete</span> : <Badge tone="accent">{titleCase(m.role)}</Badge>}</Td>
                  <Td>
                    {mine.length ? mine.map((x, i) => (
                      <span key={i} className="mr-2 inline-flex items-center gap-1.5">
                        {x.membership_plans?.name}
                        {x.credits_remaining != null ? <span className="text-xs text-muted">({x.credits_remaining} left)</span> : null}
                        {x.status !== "active" ? <StatusBadge status={x.status} /> : null}
                      </span>
                    )) : <span className="text-faint">None</span>}
                    {lastSeen.has(m.user_id) ? <span className="block text-[13px] text-warn">{lastSeen.get(m.user_id) ? `Last in ${formatDate(dateInZone(new Date(lastSeen.get(m.user_id)!), gym.timezone), { month: "short", day: "numeric" })}` : "Never checked in"}</span> : null}
                  </Td>
                  <Td className="text-muted max-md:hidden">{programs.map((p) => p.programs?.name).join(", ") || "—"}</Td>
                  <Td className="whitespace-nowrap text-muted max-md:hidden">{formatDate(dateInZone(new Date(m.joined_at), gym.timezone), { month: "short", day: "numeric", year: "numeric" })}</Td>
                </tr>
              );
            })}
          </Table>
        ) : (
          <Empty>{q ? "No members match that search." : show === "none" ? "Every athlete has a membership." : "No members in this group."}</Empty>
        )}
      </Card>
    </>
  );
}
