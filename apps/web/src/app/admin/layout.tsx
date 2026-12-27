import { ConsoleSearch, type Command } from "@/components/console-search";
import { MobileNav } from "@/components/mobile-nav";
import { NavLink, type NavItem } from "@/components/nav-link";
import { AppMark, Avatar, Wordmark } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { titleCase, todayInZone } from "@/lib/format";

type Item = NavItem & { admin?: boolean };

// Grouped by where the work happens: at the desk, on the whiteboard, around the community, in the office.
const sections: { title: string; items: Item[] }[] = [
  {
    title: "Floor",
    items: [
      { href: "/admin", label: "Dashboard", icon: "dashboard", exact: true },
      { href: "/admin/checkin", label: "Check-in", icon: "qr" },
      { href: "/admin/schedule", label: "Classes", icon: "calendar" },
      { href: "/admin/display", label: "Displays", icon: "display" },
    ],
  },
  {
    title: "Coaching",
    items: [
      { href: "/admin/members", label: "Athletes", icon: "people" },
      { href: "/admin/programming", label: "Programming", icon: "columns" },
      { href: "/admin/exercises", label: "Exercise Library", icon: "dumbbell" },
      { href: "/admin/programs", label: "Online Programs", icon: "run" },
    ],
  },
  {
    title: "Club",
    items: [
      { href: "/admin/hub", label: "Fury Hub", icon: "megaphone" },
      { href: "/admin/community", label: "Community", icon: "heart" },
    ],
  },
  {
    title: "Office",
    items: [
      { href: "/admin/memberships", label: "Memberships", icon: "card", admin: true },
      { href: "/admin/reports", label: "Revenue", icon: "cash", admin: true },
      { href: "/admin/plans", label: "Plans & Settings", icon: "settings", admin: true },
      { href: "/admin/activity", label: "Activity", icon: "clock", admin: true },
    ],
  },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await requireStaff();
  const name = viewer.profile?.full_name || viewer.user.email || "";
  const role = viewer.role ? titleCase(viewer.role) : "";
  const shown = sections
    .map((section) => ({ title: section.title, items: section.items.filter((item) => !item.admin || viewer.isAdmin).map(({ href, label, icon, exact }) => ({ href, label, icon, exact })) }))
    .filter((section) => section.items.length);
  const today = todayInZone(viewer.gym.timezone);
  const commands: Command[] = [
    { title: "Write today’s workout", detail: "New workout", href: `/admin/programming/workouts/new?date=${today}`, icon: "plus" },
    { title: "Scan someone in", detail: "Front desk", href: "/admin/checkin", icon: "qr" },
    ...(viewer.isAdmin ? [{ title: "Put a class on the calendar", detail: "One-off or weekly", href: "/admin/schedule#add-class", icon: "calendar" as const }] : []),
  ];
  const pages = shown.flatMap((section) => section.items.map(({ label, href, icon }) => ({ title: label, href, icon, detail: section.title })));

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="z-20 flex shrink-0 flex-col bg-bg max-md:sticky max-md:top-0 max-md:border-b max-md:border-line md:sticky md:top-0 md:h-screen md:w-[236px] md:border-r md:border-line">
        <div className="flex items-center gap-3 px-5 py-3 md:block md:px-4 md:pb-3 md:pt-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 md:px-1.5">
            <AppMark size={30} />
            <div className="min-w-0">
              <Wordmark size={16} />
              {viewer.gym.name !== "Fury Co. Athletics" ? <p className="truncate text-xs text-muted">{viewer.gym.name}</p> : null}
            </div>
          </div>
          <div className="md:mt-5"><ConsoleSearch commands={commands} pages={pages} /></div>
        </div>
        <nav aria-label="Console" className="hidden flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4 pt-2 md:flex">
          {shown.map((section) => (
            <div key={section.title} className="flex flex-col gap-0.5">
              <p className="px-2.5 pb-1 text-xs text-faint">{section.title}</p>
              {section.items.map((item) => <NavLink key={item.href} {...item} />)}
            </div>
          ))}
        </nav>
        <div className="hidden border-t border-line p-4 md:block">
          <div className="flex items-center gap-3">
            <Avatar name={name} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold leading-tight">{name}</p>
              <p className="text-xs text-muted">{role}</p>
            </div>
            <form action="/auth/signout" method="post">
              <button className="rounded-control px-2 py-1.5 text-xs text-muted hover:bg-fill hover:text-ink">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:px-8 md:pb-12 md:pt-8 2xl:px-12">
        <div className="mx-auto max-w-[1440px]">{children}</div>
      </main>
      <MobileNav sections={shown} name={name} role={role} />
    </div>
  );
}
