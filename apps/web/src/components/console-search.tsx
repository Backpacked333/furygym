"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { SearchHit } from "@/app/api/search/route";
import { Icon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui";

export type Command = { title: string; detail: string; href: string; icon: IconName };
type Hit = Omit<SearchHit, "group"> & { group: string; icon?: IconName };
const GROUP_ICONS: Record<string, IconName> = { Athletes: "people", Workouts: "dumbbell", Programs: "run" };

/** The console's search: jump to an athlete, a workout, a program or a page, or start a job. ⌘K, Ctrl K or / opens it. */
export function ConsoleSearch({ commands, pages }: { commands: Command[]; pages: Command[] }) {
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
      const typing = (event.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      const slash = event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (!slash && (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey))) return;
      // A menu or another dialog that is open keeps its keys.
      if (slash && document.querySelector("dialog[open]")) return;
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

  const matching = (group: string, list: Command[]): Hit[] => list.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())).map((c) => ({ group, ...c }));
  const hits = [...(q.length >= 2 && found.q === q ? found.hits : []), ...matching("Start", commands), ...matching("Go to", pages)];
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
      <button type="button" onClick={open} aria-label="Search" className="flex h-10 items-center gap-2 rounded-control bg-fill px-3 text-[14px] text-muted transition-colors hover:bg-high hover:text-ink md:w-full">
        <Icon name="search" size={18} />
        <span className="hidden flex-1 text-left md:block">Search</span>
        <kbd className="hidden rounded-md bg-fill px-1.5 py-0.5 font-sans text-[11px] text-faint md:block">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search the console"
        onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}
        className="sheet mx-auto mt-[10vh] w-[min(38rem,calc(100vw-1.5rem))] overflow-hidden rounded-card bg-surface p-0 text-ink shadow-[0_0_0_1px_var(--color-line),0_32px_80px_rgba(0,0,0,0.75)] backdrop:bg-black/65"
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
            className="h-15 w-full bg-transparent text-[18px] outline-none placeholder:text-faint"
          />
        </div>
        <ul id="console-search-results" role="listbox" aria-label="Results" className="max-h-[56vh] overflow-y-auto p-2">
          {hits.map((hit, i) => (
            <li key={`${hit.group} ${hit.href}`} role="presentation">
              {hits[i - 1]?.group !== hit.group ? <p className="px-3 pb-1 pt-2.5 text-xs text-faint">{hit.group}</p> : null}
              <div
                id={`console-search-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(hit)}
                className={cx("flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5", i === active && "bg-fill")}
              >
                <Icon name={hit.icon ?? GROUP_ICONS[hit.group] ?? "search"} size={19} className={i === active ? "shrink-0 text-accent" : "shrink-0 text-faint"} />
                <span className="min-w-0 flex-1 truncate font-medium">{hit.title}</span>
                <span className="min-w-0 max-w-[45%] truncate text-[13px] text-muted">{hit.detail}</span>
              </div>
            </li>
          ))}
        </ul>
        <div aria-hidden className="hidden gap-5 border-t border-line px-5 py-3 text-xs text-faint sm:flex"><span>↑ ↓ to move</span><span>Enter to open</span><span>Esc to close</span></div>
        <p role="status" className={cx("px-5 pb-4 text-sm text-muted", hits.length > 0 && !waiting && !found.error && "sr-only")}>
          {waiting ? "Searching…" : q.length >= 2 && found.error ? "Search is not available right now. Try again." : hits.length ? `${hits.length} results` : "Nothing found."}
        </p>
      </dialog>
    </>
  );
}
