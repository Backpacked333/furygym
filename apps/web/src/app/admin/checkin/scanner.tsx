"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Avatar, buttonClass, cx, inputClass } from "@/components/ui";
import { scanCode, type ScanResult } from "./actions";

const RECENT = 8;
const LABELS: Record<ScanResult["result"], string> = {
  checked_in: "Checked in", already_checked_in: "Already checked in", no_booking: "No class booked", expired_code: "Code expired",
  invalid_code: "Not a Fury Co. code", inactive_member: "Inactive member", error: "Could not check in",
};
const isGood = (r: ScanResult) => r.result === "checked_in" || r.result === "already_checked_in";

/**
 * Front-desk check-in. A handheld scanner types the athlete's code into the field and presses
 * Enter; browsers that can read QR codes from the camera can use that instead.
 */
export function Scanner({ timeZone, children }: { timeZone: string; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [recent, setRecent] = useState<(ScanResult & { at: string })[]>([]);
  const [camera, setCamera] = useState<"off" | "on" | "unsupported">("off");
  const last = useRef("");

  const submit = async (payload: string) => {
    const code = payload.trim();
    if (!code || busy) return;
    setBusy(true);
    const scanned = await scanCode(code);
    setResult(scanned);
    if (scanned.athlete) setRecent((list) => [{ ...scanned, at: new Date().toISOString() }, ...list].slice(0, RECENT));
    setValue("");
    setBusy(false);
    input.current?.focus();
  };

  useEffect(() => {
    if (camera !== "on") return;
    type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
    const Ctor = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    if (!Ctor) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    const detector = new Ctor({ formats: ["qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        timer = setInterval(async () => {
          if (!video.current) return;
          const codes = await detector.detect(video.current).catch(() => []);
          const raw = codes[0]?.rawValue;
          // The same code stays in view for a moment; only act on a new one.
          if (raw && raw !== last.current) {
            last.current = raw;
            void submit(raw);
          }
        }, 500);
      })
      .catch(() => setCamera("unsupported"));
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  const time = (iso?: string) => (iso ? new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "");
  const good = result != null && isGood(result);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <section
          role="status"
          aria-live="polite"
          className={cx("flex min-h-[340px] flex-col items-start justify-end rounded-card p-6 md:p-8", !result ? "plane" : good ? "bg-good text-black" : "bg-warn text-black")}
        >
          {!result ? (
            <>
              <Icon name="qr" size={44} className="mb-auto text-faint" />
              <p className="display text-[clamp(34px,5vw,56px)]">{busy ? "Checking…" : "Ready to scan"}</p>
              <p className="mt-2 text-muted">Athletes open the red check-in button in the app.</p>
            </>
          ) : (
            <>
              <p className="mb-auto inline-flex items-center gap-2 text-[17px] font-semibold"><Icon name={good ? "check" : "alert"} size={22} />{LABELS[result.result]}</p>
              <p className="display mt-10 text-balance text-[clamp(40px,7vw,80px)] leading-[0.95]">{result.athlete ?? "Try again"}</p>
              <p className="mt-3 text-[17px] font-medium text-black/75">
                {result.class ? `${result.class} · ${time(result.starts_at)}` : result.result === "inactive_member" ? "Ask an administrator to review this member's access." : result.result === "no_booking" ? "Add them to a class from its roster." : result.result === "expired_code" ? "Ask the athlete to reopen the check-in screen." : (result.message ?? "")}
              </p>
            </>
          )}
        </section>

        <section className="plane rounded-card p-5">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(value);
            }}
          >
            <input
              ref={input}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-label="Check-in code"
              placeholder="Waiting for a scan…"
              autoComplete="off"
              className={cx(inputClass, "min-w-0 flex-1 basis-56 font-mono")}
            />
            {camera === "on" ? null : (
              <button
                type="button"
                // Camera scanning needs the browser's built-in QR reader; where it is missing, say so.
                onClick={() => setCamera("BarcodeDetector" in window && Boolean(navigator.mediaDevices?.getUserMedia) ? "on" : "unsupported")}
                disabled={camera === "unsupported"}
                className={cx(buttonClass("secondary"), "h-11")}
              >
                <Icon name="qr" size={18} />
                {camera === "unsupported" ? "No camera scanning in this browser" : "Use this device’s camera"}
              </button>
            )}
          </form>
          <p className="mt-2.5 text-[13px] text-muted">Using a handheld scanner? Keep this field selected and scan.</p>
          {camera === "on" ? <video ref={video} muted playsInline className="mt-4 aspect-video w-full rounded-field bg-black object-cover" /> : null}
        </section>
      </div>

      <div className="space-y-4">
        {children}
        {recent.length ? (
          <section className="plane rounded-card p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Just scanned</h2>
            <ul className="-mb-2 divide-y divide-line">
              {recent.map((r) => (
                <li key={r.at} className="flex items-center gap-3 py-2.5">
                  <Avatar name={r.athlete} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold leading-tight">{r.athlete}</span>
                    <span className={cx("text-[13px]", isGood(r) ? "text-muted" : "text-warn")}>{isGood(r) ? r.class : LABELS[r.result]}</span>
                  </span>
                  <span className="figure text-[15px] text-muted">{time(r.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
