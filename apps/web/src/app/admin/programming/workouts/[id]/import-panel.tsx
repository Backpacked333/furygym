"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Textarea, buttonClass, cx } from "@/components/ui";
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

  useEffect(() => () => running.current?.abort(), []);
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
    <section aria-label="Import a workout" className="mb-4 rounded-[26px] bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold">Import a workout</h2>
          <p className="text-[13px] text-muted">Paste it or photograph the whiteboard. AI turns it into blocks for you to check.</p>
        </div>
        <Button type="button" aria-expanded={open} onClick={() => { if (open) stop(); setOpen(!open); }}>{open ? "Close" : "Import"}</Button>
      </div>

      {open ? (
        <div className="mt-4 space-y-3">
          <Textarea
            aria-label="Workout text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy === "import"}
            maxLength={20_000}
            rows={7}
            placeholder={"Back squat 5 x 5 @ 75-80%, rest 2 min\n\nAMRAP 12\n10 kettlebell swings\n200 m run"}
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className={cx(buttonClass("secondary"), "cursor-pointer focus-within:shadow-[0_0_0_2px_var(--color-accent)]", busy === "import" && "pointer-events-none opacity-50")}>
              {photo ? "Change photo" : "Choose photo"}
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
            {photo ? (
              <span className="flex items-center gap-2">
                {/* A preview of a file on this device: there is nothing for next/image to optimise. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="The photo to import" className="h-16 rounded-xl" />
                <Button type="button" small variant="ghost" disabled={busy === "import"} onClick={() => setPhoto(null)}>Remove photo</Button>
              </span>
            ) : null}
            <span className="ml-auto flex gap-2">
              {busy === "import" ? <Button type="button" variant="ghost" onClick={stop}>Cancel</Button> : null}
              <Button type="button" variant="primary" disabled={busy !== null || (!text.trim() && !photo)} onClick={() => void run()}>
                {busy === "import" ? "Reading…" : busy === "photo" ? "Opening photo…" : "Add blocks"}
              </Button>
            </span>
          </div>
          {busy === "import" ? <p role="status" className="text-[13px] text-muted">This can take up to a minute. You can keep editing below.</p> : null}
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-3 rounded-2xl bg-bad/15 px-3 py-2 text-sm text-bad">{error}</p> : null}
      {result ? (
        <div role="status" className="mt-3 rounded-2xl bg-raised px-4 py-3 text-sm">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 text-good"><Icon name="check" size={16} /></span>
            <p className="flex-1 font-semibold">Added {result.count} {result.count === 1 ? "block" : "blocks"} below. Check them, then press Save workout: nothing is saved yet.</p>
            <Button type="button" small variant="ghost" onClick={() => setResult(null)}>Dismiss</Button>
          </div>
          {result.notes.length ? <ul className="mt-2 list-disc space-y-1 pl-10 text-[13px] text-muted">{result.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
        </div>
      ) : null}
    </section>
  );
}
