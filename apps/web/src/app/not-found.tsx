import Link from "next/link";
import { AppMark, LinkButton, Wordmark } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <Link href="/" aria-label="Fury Co. Athletics" className="mb-8 inline-flex items-center gap-2.5"><AppMark size={34} /><Wordmark size={16} /></Link>
      <h1 className="display text-balance text-[40px] uppercase">Page not found</h1>
      <p className="mt-3 text-muted">That link is out of date or was mistyped.</p>
      <div className="mt-6">
        <LinkButton href="/" variant="primary">Back to start</LinkButton>
      </div>
    </main>
  );
}
