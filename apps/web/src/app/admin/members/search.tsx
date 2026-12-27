"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { Icon } from "@/components/icons";

/** Narrows the list while typing. Still a plain form, so Enter works before the page has finished loading. */
export function MemberSearch({ q, show }: { q: string; show?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, start] = useTransition();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <form onSubmit={() => clearTimeout(timer.current)} className="flex h-10 w-full items-center gap-2.5 rounded-control bg-fill px-3.5 focus-within:shadow-[inset_0_0_0_2px_var(--color-accent-hi)] sm:w-72">
      <Icon name="search" size={17} className={pending ? "animate-pulse text-accent" : "text-muted"} />
      {show ? <input type="hidden" name="show" value={show} /> : null}
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder="Search by name or email"
        aria-label="Search by name or email"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted"
        onChange={(event) => {
          const next = new URLSearchParams(params);
          const typed = event.target.value.trim();
          if (typed) next.set("q", typed); else next.delete("q");
          clearTimeout(timer.current);
          timer.current = setTimeout(() => start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false })), 180);
        }}
      />
    </form>
  );
}
