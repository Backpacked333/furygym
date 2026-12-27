"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui";

export type NavItem = { href: string; label: string; icon: IconName; exact?: boolean };

export function useActive({ href, exact }: Pick<NavItem, "href" | "exact">) {
  const pathname = usePathname();
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** A sidebar entry that highlights itself when its section is open. */
export function NavLink({ href, label, icon, exact, onClick }: NavItem & { onClick?: () => void }) {
  const active = useActive({ href, exact });
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "relative flex h-9 items-center gap-3 whitespace-nowrap rounded-control px-2.5 text-[14px] transition-colors max-md:h-12 max-md:text-[16px]",
        active ? "bg-fill font-semibold text-ink" : "text-ink/75 hover:bg-fill-soft hover:text-ink",
      )}
    >
      <Icon name={icon} size={19} className={active ? "text-accent" : "text-faint"} />
      {label}
    </Link>
  );
}
