"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Textarea, cx } from "@/components/ui";
import type { ImportedWorkout } from "@/lib/ai/import";

/** Longest side in pixels: enough to read a whiteboard, small enough to send from a phone. */
const PHOTO_SIDE = 1600;

/** Redraws the photo smaller as a JPEG. This also drops the location and time a phone stores in it. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/jpeg", 0.85));
}

/**
 * Paste a workout or choose a photo of one, and get blocks to check. `onImport` adds them to the
 * editor and returns anything else the coach should know.
 */
export function ImportPanel({ onImport }: { onImport: (workout: ImportedWorkout) => string[] }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState<"photo" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ count: number; notes: string[] } | null>(null);
  // Whatever is running now. Anything older finishes into nothing.
  const running = useRef<AbortController | null>(null);

  const panel = useRef<HTMLElement>(null);

  useEffect(() => () => running.current?.abort(), []);
  // The panel folds up when it is done, which on a phone would leave the result above the screen.
  useEffect(() => {
    if (result && !document.activeElement?.closest("[data-block], [data-inspector]")) panel.current?.scrollIntoView({ block: "nearest" });
  }, [result]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const begin = (what: "photo" | "import") => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setBusy(what);
    setError(null);
    return controller.signal;
  };
  const stop = () => {
    running.current?.abort();
    setBusy(null);
  };

  const choosePhoto = async (file: File) => {
    const signal = begin("photo");
    try {
      const blob = await shrink(file);
      if (signal.aborted) return;
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      if (signal.aborted) return;
      setError("That photo could not be opened. Try a JPEG or PNG.");
    }
    setBusy(null);
  };

  const run = async () => {
    const signal = begin("import");
    setResult(null);
    const form = new FormData();
    form.set("text", text);
    if (photo) form.set("photo", photo.blob, "workout.jpg");
    try {
      const response = await fetch("/api/ai/import", { method: "POST", body: form, signal });
      const answer = (await response.json()) as ImportedWorkout & { error?: string };
      if (signal.aborted) return;
      if (!response.ok) setError(answer.error ?? "The import did not work. Try again.");
      else {
        setResult({ count: answer.items.length, notes: [...onImport(answer), ...answer.notes] });
        // Start clean, so pressing Import again cannot add the same workout twice.
        setText("");
        setPhoto(null);
        setOpen(false);
      }
    } catch {
      if (signal.aborted) return;
      setError("The import could not be completed. Check your connection and try again.");
    }
    setBusy(null);
  };

  return (
    <section ref={panel} aria-label="Import a workout" className="scroll-mb-28 scroll-mt-4 rounded-card bg-surface p-5">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-hi"><Icon name="camera" size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold leading-tight">Import a workout</h2>
          <p className="mt-0.5 text-[13px] text-muted">Paste it or photograph the whiteboard.</p>
        </div>
        <Button type="button" variant={open ? "ghost" : "tinted"} aria-expanded={open} onClick={() => { if (open) stop(); setOpen(!open); }}>{open ? "Close" : "Import"}</Button>
      </div>

      {open ? (
        <div className="mt-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
            <Textarea
              aria-label="Workout text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={busy === "import"}
              maxLength={20_000}
              rows={7}
              className="disabled:opacity-60"
              placeholder={"Back squat 5 x 5 @ 75-80%, rest 2 min\n\nAMRAP 12\n10 kettlebell swings\n200 m run"}
            />
            <div className="flex flex-col gap-1">
              <label className={cx("relative flex min-h-28 flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-field text-[13px] font-semibold focus-within:shadow-[inset_0_0_0_2px_var(--color-accent-hi)]", photo ? "bg-raised" : "border border-dashed border-white/25 text-muted hover:bg-fill-soft hover:text-ink", busy === "import" && "pointer-events-none opacity-60")}>
                {photo ? (
                  <>
                    {/* A preview of a file on this device: there is nothing for next/image to optimise. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="The photo to import" className="absolute inset-0 size-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-raised py-1.5 text-center text-white">Change photo</span>
                  </>
                ) : (
                  <><Icon name="camera" size={22} />Choose photo</>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={busy === "import"}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = ""; // so the same photo can be chosen again
                    if (file) void choosePhoto(file);
                  }}
                />
              </label>
              {photo ? <Button type="button" small variant="ghost" disabled={busy === "import"} onClick={() => setPhoto(null)}>Remove photo</Button> : null}
            </div>
          </div>
          {busy === "import" ? <div className="working-bar mt-4 h-1 rounded-full bg-fill" /> : null}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <p role="status" className="mr-auto text-[13px] text-muted">
              {busy === "import" ? "This can take up to a minute. You can keep editing meanwhile." : "AI turns it into blocks for you to check. Nothing is saved until you save."}
            </p>
            {busy === "import" ? <Button type="button" variant="ghost" onClick={stop}>Cancel</Button> : null}
            <Button type="button" variant="primary" disabled={busy !== null || (!text.trim() && !photo)} onClick={() => void run()}>
              {busy === "import" ? "Reading…" : busy === "photo" ? "Opening photo…" : "Add blocks"}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-3 rounded-field bg-bad/15 px-3 py-2 text-sm text-bad">{error}</p> : null}
      {result ? (
        <div role="status" className="mt-4 border-t border-line pt-4 text-sm">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 text-good"><Icon name="check" size={16} /></span>
            <p className="flex-1"><span className="font-semibold">Added {result.count} {result.count === 1 ? "block" : "blocks"} below.</span> <span className="text-muted">Check each one, then save.</span></p>
            <Button type="button" small variant="ghost" onClick={() => setResult(null)}>Dismiss</Button>
          </div>
          {result.notes.length ? (
            <ul className="mt-3 space-y-1.5 rounded-field bg-warn/10 px-4 py-3 text-[13px] text-ink/85">
              {result.notes.map((n, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-warn" />{n}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
