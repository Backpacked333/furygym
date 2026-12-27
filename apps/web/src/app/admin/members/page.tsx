import Link from "next/link";
import { Avatar, Badge, Card, Empty, PageHeader, StatusBadge, Table, Td, cx } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, titleCase } from "@/lib/format";
import { MemberSearch } from "./search";

export const metadata = { title: "Athletes" };

const FILTERS = [
  ["all", "Everyone"],
  ["active", "Active"],
  ["past_due", "Past due"],
  ["frozen", "Frozen"],
  ["none", "No membership"],
  ["staff", "Staff"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const { supabase, gym } = await requireStaff();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const show: Filter = FILTERS.find(([key]) => key === params.show)?.[0] ?? "all";

  const [{ data: members }, { data: memberships }, { data: enrollments }] = await Promise.all([
    supabase.from("gym_members").select("user_id, role, status, joined_at, profiles(full_name, email, phone)").order("joined_at", { ascending: false }),
    supabase.from("memberships").select("user_id, status, credits_remaining, membership_plans(name)").in("status", ["active", "past_due", "frozen"]),
    supabase.from("enrollments").select("user_id, programs(name)").eq("status", "active"),
  ]);

  const statusesOf = (userId: string) => (memberships ?? []).filter((x) => x.user_id === userId).map((x) => x.status);
  const matches = (m: { user_id: string; role: string }, filter: Filter) => {
    if (filter === "all") return true;
    if (filter === "staff") return m.role !== "athlete";
    // Staff train for free, so "no membership" is athletes only: the people still to be set up.
    if (filter === "none") return m.role === "athlete" && statusesOf(m.user_id).length === 0;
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
      <PageHeader title="Athletes" description={`${members?.length ?? 0} ${members?.length === 1 ? "person" : "people"} at ${gym.name}, athletes and staff.`} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter members" className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {FILTERS.map(([key, label]) => (
            <Link key={key} href={hrefFor(key)} aria-current={show === key ? "page" : undefined} className={cx("flex h-10 shrink-0 items-center gap-1.5 rounded-control px-3 text-[14px] font-medium transition-colors", show === key ? "bg-ink text-bg" : "text-muted hover:bg-fill hover:text-ink")}>
              {label} <span className={cx("num", show === key ? "opacity-70" : "text-faint")}>{counts[key]}</span>
            </Link>
          ))}
        </nav>
        <MemberSearch q={q} show={show !== "all" ? show : undefined} />
      </div>
      <Card>
        {rows.length ? (
          <Table head={["Name", <span key="r" className="hidden md:inline">Role</span>, "Membership", <span key="p" className="hidden md:inline">Programs</span>, <span key="j" className="hidden md:inline">Joined</span>]}>
            {rows.map((m) => {
              const mine = (memberships ?? []).filter((x) => x.user_id === m.user_id);
              const programs = (enrollments ?? []).filter((x) => x.user_id === m.user_id);
              return (
                <tr key={m.user_id}>
                  <Td>
                    <span className="flex items-center gap-3">
                      <Avatar name={m.profiles?.full_name || m.profiles?.email} size={36} />
                      <span className="min-w-0">
                        <Link href={`/admin/members/${m.user_id}`} className="font-semibold hover:underline">{m.profiles?.full_name || "(no name)"}</Link>
                        <span className="block text-[13px] text-muted max-md:max-w-[42vw] max-md:truncate">{m.profiles?.email}</span>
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
                    )) : <span className="text-muted">None</span>}
                  </Td>
                  <Td className="text-muted max-md:hidden">{programs.map((p) => p.programs?.name).join(", ") || "—"}</Td>
                  <Td className="whitespace-nowrap text-muted max-md:hidden">{formatDateTime(m.joined_at, gym.timezone).split(",").slice(0, 2).join(",")}</Td>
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
