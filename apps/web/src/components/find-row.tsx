"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";

/** Narrows the rows of the card it sits in to the names that contain what is typed. Rows carry data-name. */
export function FindRow({ rows, label }: { rows: string; label: string }) {
  const box = useRef<HTMLLabelElement>(null);
  const [typed, setTyped] = useState("");
  const status = useRef<HTMLSpanElement>(null);
  // After every render: checking someone in redraws the rows.
  useEffect(() => {
    const words = typed.trim().toLowerCase();
    const all = [...(box.current?.closest("section")?.querySelectorAll<HTMLElement>(rows) ?? [])];
    for (const row of all) row.hidden = !(row.dataset.name ?? "").toLowerCase().includes(words);
    if (status.current) status.current.textContent = all.length > 0 && all.every((row) => row.hidden) ? "No one by that name" : "";
  });
  return (
    <>
      <span ref={status} role="status" className="text-[13px] text-muted" />
      <label ref={box} className="flex h-9 items-center gap-2 rounded-control bg-fill px-3 focus-within:shadow-[inset_0_0_0_2px_var(--color-accent-hi)]">
        <Icon name="search" size={16} className="text-muted" />
        <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label={label} placeholder={label} className="w-32 bg-transparent text-[14px] outline-none placeholder:text-muted" />
      </label>
    </>
  );
}
