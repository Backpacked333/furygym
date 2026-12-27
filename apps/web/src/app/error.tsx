"use client";

import { useEffect } from "react";
import { AppMark, Button, LinkButton, Wordmark } from "@/components/ui";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-2xl px-6 pt-6">
      <div className="flex items-center gap-2.5"><AppMark size={34} /><Wordmark size={19} /></div>
      <h1 className="wide mt-[20vh] text-[36px] font-bold leading-tight">This page could not load</h1>
      <p className="mt-3 text-muted">Nothing was saved or changed. Check the connection and try again.</p>
      <div className="mt-6 flex gap-3">
        <Button variant="primary" onClick={() => retry()}>Try again</Button>
        <LinkButton href="/">Back to start</LinkButton>
      </div>
    </main>
  );
}
