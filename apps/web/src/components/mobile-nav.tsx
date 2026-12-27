"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { cx } from "@/components/ui";

type Item = { href: string; label: string; icon: IconName; exact?: boolean };

/** What someone on the gym floor opens most, in thumb's reach. Everything else is under More. */
const FLOOR = ["/admin", "/admin/schedule", "/admin/checkin", "/admin/members"];

export function MobileNav({ sections, name, role }: { sections: { title: string; items: Item[] }[]; name: string; role: string }) {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const all = sections.flatMap((section) => section.items);
  const floor = FLOOR.map((href) => all.find((item) => item.href === href)).filter((item): item is Item => Boolean(item));
  const isOpen = (item: Item) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const elsewhere = !floor.some(isOpen);
  const tab = "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium";

  // The layout stays when the page changes, so the sheet has to be told to go.
  useEffect(() => sheet.current?.close(), [pathname]);

  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex h-[calc(60px+env(safe-area-inset-bottom))] border-t border-line bg-chrome/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {floor.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isOpen(item) ? "page" : undefined} className={cx(tab, isOpen(item) ? "text-ink" : "text-muted")}>
            <Icon name={item.icon} size={22} className={isOpen(item) ? "text-accent" : undefined} />
            {item.label}
          </Link>
        ))}
        <button type="button" onClick={() => sheet.current?.showModal()} className={cx(tab, elsewhere ? "text-ink" : "text-muted")}>
          <Icon name="more" size={22} className={elsewhere ? "text-accent" : undefined} />
          More
        </button>
      </nav>
      <dialog
        ref={sheet}
        aria-label="All pages"
        onClick={(event) => { if (event.target === sheet.current) sheet.current.close(); }}
        style={{ "--arrive": "24px" } as React.CSSProperties}
        className="mx-0 mb-0 mt-auto w-full max-w-none rounded-t-card bg-surface p-0 text-ink backdrop:bg-black/70 md:hidden"
      >
        <div className="max-h-[80svh] space-y-5 overflow-y-auto p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="px-3 pb-1 text-[13px] text-muted">{section.title}</h2>
              <div className="grid grid-cols-2 gap-1">
                {section.items.map((item) => <NavLink key={item.href} {...item} className="h-11" />)}
              </div>
            </section>
          ))}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <p className="min-w-0 truncate px-3 text-[15px]">{name} <span className="text-muted">{role}</span></p>
            <form action="/auth/signout" method="post"><button className="h-11 rounded-control px-3 text-[15px] text-muted">Sign out</button></form>
          </div>
        </div>
      </dialog>
    </>
  );
}
