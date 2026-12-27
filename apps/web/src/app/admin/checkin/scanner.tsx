"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { buttonClass, cx } from "@/components/ui";
import { scanCode, type ScanResult } from "./actions";

/**
 * Front-desk check-in. A handheld scanner types the athlete's code into the field and presses
 * Enter; browsers that can read QR codes from the camera can use that instead.
 */
export function Scanner({ timeZone }: { timeZone: string }) {
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [camera, setCamera] = useState<"off" | "on" | "unsupported">("off");
  const last = useRef("");
  // Counts scans, so two athletes in a row each get their own landing.
  const [scans, setScans] = useState(0);

  const submit = async (payload: string) => {
    const code = payload.trim();
    if (!code || busy) return;
    setBusy(true);
    setResult(await scanCode(code));
    setScans((n) => n + 1);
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
  const good = result?.result === "checked_in" || result?.result === "already_checked_in";

  const LABELS = { checked_in: "Checked in", already_checked_in: "Already checked in", no_booking: "No class booked", expired_code: "Code expired", invalid_code: "Not a Fury Co. code", inactive_member: "Inactive member", error: "Could not check in" };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* The answer leads on a phone; at the desk the scan field sits to its left. */}
      <section
        role="status"
        aria-live="polite"
        className={cx("flex min-h-60 flex-col items-center justify-center overflow-hidden rounded-card p-8 text-center transition-colors duration-200 sm:min-h-80 lg:order-last", !result ? "bg-surface" : good ? "bg-good text-black" : "bg-warn text-black")}
      >
        {!result ? (
          <>
            <Icon name="qr" size={56} className={cx("text-faint", busy && "animate-pulse text-accent")} />
            <p className="wide mt-5 text-[22px] font-bold">{busy ? "Checking…" : "Ready to scan"}</p>
            <p className="mt-1 max-w-xs text-pretty text-[14px] text-muted">The athlete opens the check-in button in the app and holds up the code.</p>
          </>
        ) : (
          <div key={scans} className="land flex max-w-full flex-col items-center">
            <p className="flex items-center gap-2 text-[17px] font-bold"><Icon name={good ? "check" : "alert"} size={22} />{LABELS[result.result]}</p>
            <p className="wide mt-3 max-w-full text-balance break-words text-[clamp(36px,6vw,72px)] font-extrabold leading-none">{result.athlete ?? "—"}</p>
            <p className="mt-4 text-[18px] font-medium">
              {result.class ? `${result.class}, ${time(result.starts_at)}` : result.result === "inactive_member" ? "Ask an administrator to review this member's access." : result.result === "no_booking" ? "Add them to a class from its roster." : result.result === "expired_code" ? "Ask the athlete to reopen the check-in screen." : (result.message ?? "")}
            </p>
            {result.result === "no_booking" ? <Link href="/admin/schedule" className="mt-5 rounded-control bg-black/85 px-4 py-2.5 text-[14px] font-semibold text-white">Open today’s classes</Link> : null}
          </div>
        )}
      </section>

      <section className="flex flex-col rounded-card bg-surface p-5">
        <h2 className="text-[16px] font-semibold">Scan a code</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted">Keep this field selected and use the scanner, or type the code and press Enter.</p>
        <form
          className="mt-4"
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
            className="w-full rounded-control bg-raised px-4 py-3.5 font-mono text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-accent-hi)]"
          />
        </form>
        <div className="mt-3">
          {camera === "on" ? (
            <video ref={video} muted playsInline className="aspect-square w-full rounded-field bg-black object-cover sm:aspect-video lg:aspect-square" />
          ) : (
            <button
              type="button"
              // Camera scanning needs the browser's built-in QR reader; where it is missing, say so.
              onClick={() => setCamera("BarcodeDetector" in window && Boolean(navigator.mediaDevices?.getUserMedia) ? "on" : "unsupported")}
              disabled={camera === "unsupported"}
              className={cx(buttonClass("secondary"), "h-auto! min-h-10 w-full whitespace-normal! py-2.5")}
            >
              <Icon name="camera" size={18} />
              {camera === "unsupported" ? "Camera scanning is not available in this browser" : "Use this device’s camera"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
