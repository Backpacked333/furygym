import Link from "next/link";
import { ConsoleSearch } from "@/components/console-search";
import { MobileNav } from "@/components/mobile-nav";
import { NavLink } from "@/components/nav-link";
import { AppMark, Avatar, Wordmark } from "@/components/ui";
import type { IconName } from "@/components/icons";
import { requireStaff } from "@/lib/auth";
import { titleCase } from "@/lib/format";

type Item = { href: string; label: string; icon: IconName; exact?: boolean; admin?: boolean };

const sections: { title: string; items: Item[] }[] = [
  {
    title: "Coaching",
    items: [
      { href: "/admin", label: "Dashboard", icon: "dashboard", exact: true },
      { href: "/admin/programming", label: "Programming", icon: "columns" },
      { href: "/admin/exercises", label: "Exercise Library", icon: "dumbbell" },
      { href: "/admin/schedule", label: "Classes", icon: "calendar" },
      { href: "/admin/members", label: "Athletes", icon: "people" },
      { href: "/admin/programs", label: "Online Programs", icon: "run" },
    ],
  },
  {
    title: "Business",
    items: [
      { href: "/admin/memberships", label: "Memberships", icon: "card", admin: true },
      { href: "/admin/reports", label: "Revenue", icon: "cash", admin: true },
      { href: "/admin/plans", label: "Plans & Settings", icon: "settings", admin: true },
      { href: "/admin/activity", label: "Activity", icon: "clock", admin: true },
    ],
  },
  {
    title: "Facility",
    items: [
      { href: "/admin/display", label: "Displays", icon: "display" },
      { href: "/admin/checkin", label: "Check-in", icon: "qr" },
      { href: "/admin/hub", label: "Fury Hub", icon: "megaphone" },
      { href: "/admin/community", label: "Community", icon: "heart" },
    ],
  },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await requireStaff();
  const name = viewer.profile?.full_name || viewer.user.email || "";
  const shown = sections.map((section) => ({ ...section, items: section.items.filter((item) => !item.admin || viewer.isAdmin) })).filter((section) => section.items.length);
  const role = viewer.role ? titleCase(viewer.role) : "";
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-line bg-chrome md:sticky md:top-0 md:h-screen md:w-[240px] md:border-b-0 md:border-r">
        <div className="flex items-center gap-3 px-5 py-3 md:flex-wrap md:gap-y-4 md:px-3 md:pb-4 md:pt-5">
          <Link href="/admin" aria-label="Dashboard home" className="flex min-w-0 flex-1 items-center gap-3 md:pl-2">
            <AppMark size={34} />
            <span className="min-w-0">
              <Wordmark size={15} />
              {viewer.gym.name.toLowerCase() === "fury co. athletics" ? null : <span className="block truncate text-[13px] text-muted">{viewer.gym.name}</span>}
            </span>
          </Link>
          <div className="md:w-full"><ConsoleSearch pages={shown.flatMap((section) => section.items.map(({ label, href }) => ({ label, href })))} /></div>
        </div>
        <nav className="hidden flex-1 flex-col gap-5 overflow-y-auto px-3 pb-3 md:flex">
          {shown.map((section) => (
            <div key={section.title} className="flex flex-col gap-0.5">
              <p className="px-3 pb-1 text-[13px] text-faint">{section.title}</p>
              {section.items.map((item) => <NavLink key={item.href} {...item} />)}
            </div>
          ))}
        </nav>
        <div className="hidden border-t border-line p-3 md:block">
          <div className="flex items-center gap-3 px-2 py-1">
            <Avatar name={name} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight">{name}</p>
              <p className="text-xs text-muted">{role}</p>
            </div>
            <form action="/auth/signout" method="post">
              <button className="rounded-control px-2 py-1.5 text-xs text-muted hover:bg-fill hover:text-ink">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-8"><div className="mx-auto max-w-[1560px]">{children}</div></main>
      <MobileNav sections={shown} name={name} role={role} />
    </div>
  );
}
