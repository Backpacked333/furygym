"use client";

import Link from "next/link";
import { useRef } from "react";
import { Icon } from "@/components/icons";
import { NavLink, useActive, type NavItem } from "@/components/nav-link";
import { Avatar, cx } from "@/components/ui";

const TABS: (NavItem & { short: string })[] = [
  { href: "/admin", label: "Dashboard", short: "Today", icon: "dashboard", exact: true },
  { href: "/admin/schedule", label: "Classes", short: "Classes", icon: "calendar" },
  { href: "/admin/checkin", label: "Check-in", short: "Scan", icon: "qr" },
  { href: "/admin/members", label: "Athletes", short: "Athletes", icon: "people" },
];

function Tab({ tab }: { tab: (typeof TABS)[number] }) {
  const active = useActive(tab);
  const scan = tab.icon === "qr";
  return (
    <Link href={tab.href} aria-current={active ? "page" : undefined} className={cx("flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-ink" : "text-faint")}>
      <span className={cx("flex items-center justify-center", scan && "h-8 w-12 rounded-control bg-accent-fill text-white")}>
        <Icon name={tab.icon} size={scan ? 20 : 23} className={active && !scan ? "text-accent" : undefined} />
      </span>
      {tab.short}
    </Link>
  );
}

/** A coach's phone on the floor: the four places they go, a thumb away, and everything else one tap further. */
export function MobileNav({ sections, name, role }: { sections: { title: string; items: NavItem[] }[]; name: string; role: string }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const close = () => sheet.current?.close();
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(4.25rem+env(safe-area-inset-bottom))] border-t border-line bg-chrome/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
        {TABS.map((tab) => <Tab key={tab.href} tab={tab} />)}
        <button type="button" onClick={() => sheet.current?.showModal()} className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-faint">
          <Icon name="menu" size={23} />
          More
        </button>
      </nav>
      <dialog
        ref={sheet}
        aria-label="All pages"
        onClick={(event) => { if (event.target === sheet.current) close(); }}
        className="sheet mx-0 mb-0 mt-auto max-h-[86dvh] w-full max-w-none overflow-y-auto rounded-t-[24px] bg-surface p-0 text-ink backdrop:bg-black/70 md:hidden"
      >
        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="mb-3 flex items-center gap-3 px-2">
            <Avatar name={name} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-tight">{name}</p>
              <p className="text-[13px] text-muted">{role}</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="flex size-11 items-center justify-center rounded-control text-muted hover:bg-fill"><Icon name="close" size={20} /></button>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {sections.map((section) => (
              <div key={section.title}>
                <p className="px-2.5 pb-1 text-xs text-faint">{section.title}</p>
                {section.items.map((item) => <NavLink key={item.href} {...item} onClick={close} />)}
              </div>
            ))}
          </div>
          <form action="/auth/signout" method="post" className="mt-4 border-t border-line pt-3">
            <button className="h-12 w-full rounded-control text-muted hover:bg-fill">Sign out</button>
          </form>
        </div>
      </dialog>
    </>
  );
}
