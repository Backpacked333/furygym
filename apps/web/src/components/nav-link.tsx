"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui";

/** A sidebar entry that highlights itself when its section is open. */
export function NavLink({ href, label, icon, exact, className }: { href: string; label: string; icon: IconName; exact?: boolean; className?: string }) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex items-center gap-3 whitespace-nowrap rounded-control px-3 text-[15px] transition-colors",
        active ? "bg-fill font-semibold text-white" : "text-muted hover:bg-fill-soft hover:text-ink",
        className ?? "h-9",
      )}
    >
      <Icon name={icon} size={20} className={active ? "text-accent" : undefined} />
      {label}
    </Link>
  );
}
