"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AppMark, Button, LinkButton, Wordmark } from "@/components/ui";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <Link href="/" aria-label="Fury Co. Athletics" className="mb-8 inline-flex items-center gap-2.5"><AppMark size={34} /><Wordmark size={16} /></Link>
      <h1 className="display text-balance text-[40px] uppercase">This page could not load</h1>
      <p className="mt-3 text-muted">Nothing was saved or changed. Check the connection and try again.</p>
      <div className="mt-6 flex gap-3">
        <Button variant="primary" onClick={() => retry()}>Try again</Button>
        <LinkButton href="/">Back to start</LinkButton>
      </div>
    </main>
  );
}
