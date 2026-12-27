"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { SearchHit } from "@/app/api/search/route";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";

type Hit = Omit<SearchHit, "group"> & { group: string };

/** The sidebar's search: jump to an athlete, a workout, a program or a page. ⌘K or Ctrl K opens it. */
export function ConsoleSearch({ pages }: { pages: { label: string; href: string }[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  // Results carry the words they answer, so an older answer never shows under newer words.
  const [found, setFound] = useState<{ q: string; hits: Hit[]; error?: boolean }>({ q: "", hits: [] });
  const [active, setActive] = useState(0);
  const q = typed.trim();
  const waiting = q.length >= 2 && found.q !== q;

  const open = () => {
    setTyped("");
    setActive(0);
    dialog.current?.showModal();
  };

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (!dialog.current?.open) open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const answer = (await response.json()) as { hits?: SearchHit[] };
        setFound({ q, hits: answer.hits ?? [], error: !response.ok });
      } catch {
        if (!controller.signal.aborted) setFound({ q, hits: [], error: true });
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const places: Hit[] = pages.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())).map((p) => ({ group: "Pages", title: p.label, detail: "", href: p.href }));
  const hits = [...(q.length >= 2 && found.q === q ? found.hits : []), ...places];
  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    dialog.current?.close();
    router.push(hit.href);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((n) => (hits.length ? (n + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      // Not a page that happens to match while the athlete is still being looked up.
      if (!waiting) go(hits[active]);
    }
  };

  return (
    <>
      <button type="button" onClick={open} aria-label="Search" className="flex h-9 items-center gap-2 rounded-xl bg-fill px-3 text-[15px] text-muted hover:bg-high md:w-full">
        <Icon name="search" size={18} />
        <span className="hidden flex-1 text-left md:block">Search</span>
        <kbd className="hidden font-sans text-xs text-faint md:block">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search the console"
        onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}
        className="mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] rounded-[26px] bg-surface p-0 text-ink shadow-[0_0_0_1px_var(--color-line),0_24px_64px_rgba(0,0,0,0.7)] backdrop:bg-black/60"
      >
        <div className="flex items-center gap-3 border-b border-line px-5">
          <Icon name="search" size={20} className="shrink-0 text-muted" />
          <input
            autoFocus
            value={typed}
            onChange={(event) => { setTyped(event.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded
            aria-controls="console-search-results"
            aria-activedescendant={hits[active] ? `console-search-${active}` : undefined}
            aria-label="Search athletes, workouts, programs and pages"
            placeholder="Athlete, workout, program or page"
            className="h-14 w-full bg-transparent text-[17px] outline-none placeholder:text-faint"
          />
        </div>
        <ul id="console-search-results" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
          {hits.map((hit, i) => (
            <li key={hit.href} role="presentation">
              {hits[i - 1]?.group !== hit.group ? <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-[0.6px] text-muted">{hit.group}</p> : null}
              <div
                id={`console-search-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(hit)}
                className={cx("flex cursor-pointer items-baseline justify-between gap-3 rounded-xl px-3 py-2", i === active && "bg-fill")}
              >
                <span className="min-w-0 truncate font-semibold">{hit.title}</span>
                <span className="min-w-0 shrink-0 truncate text-[13px] text-muted">{hit.detail}</span>
              </div>
            </li>
          ))}
        </ul>
        <p role="status" className={cx("px-5 pb-4 text-sm text-muted", hits.length > 0 && !waiting && !found.error && "sr-only")}>
          {waiting ? "Searching…" : q.length >= 2 && found.error ? "Search is not available right now. Try again." : hits.length ? `${hits.length} results` : "Nothing found."}
        </p>
      </dialog>
    </>
  );
}
