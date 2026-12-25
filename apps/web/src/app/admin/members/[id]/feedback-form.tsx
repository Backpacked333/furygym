"use client";

import { useEffect, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Button, Textarea } from "@/components/ui";
import { addFeedback } from "../actions";

/** The coach's reply to one session. A draft only ever fills the box; the coach edits it and presses Send. */
export function FeedbackForm({ logId, userId, canDraft }: { logId: string; userId: string; canDraft: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const running = useRef<AbortController | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const stop = () => {
    running.current?.abort();
    setDrafting(false);
  };

  const draft = async () => {
    const before = box.current?.value ?? "";
    const replace = "Replace what you have written with a draft?";
    if (before.trim() && !window.confirm(replace)) return;
    const controller = new AbortController();
    running.current = controller;
    setDrafting(true);
    setError(null);
    try {
      const response = await fetch("/api/ai/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ log_id: logId }), signal: controller.signal });
      const answer = (await response.json()) as { reply?: string; error?: string };
      if (controller.signal.aborted) return;
      const now = box.current?.value ?? "";
      if (!response.ok || !answer.reply) setError(answer.error ?? "The draft did not work. Try again.");
      // The coach may have started typing while waiting.
      else if (box.current && (now === before || !now.trim() || window.confirm(replace))) {
        box.current.value = answer.reply;
        box.current.focus();
      }
    } catch {
      if (controller.signal.aborted) return;
      setError("The draft could not be completed. Check your connection and try again.");
    }
    setDrafting(false);
  };

  return (
    // Sending makes a draft that is still on its way pointless.
    <ActionForm action={addFeedback} className="mt-2" onSubmit={() => { stop(); setError(null); }}>
      <input type="hidden" name="log_id" value={logId} />
      <input type="hidden" name="user_id" value={userId} />
      <Textarea ref={box} name="body" aria-label="Feedback on this session" placeholder="Send feedback on this session…" rows={2} className="field-sizing-content min-h-0 py-2 text-[13px]" />
      <div className="mt-1.5 flex items-center justify-end gap-2">
        {canDraft ? (
          drafting ? (
            <><span role="status" className="text-xs text-muted">Drafting…</span><Button type="button" small variant="ghost" onClick={stop}>Cancel</Button></>
          ) : (
            <Button type="button" small variant="ghost" onClick={() => void draft()}>Draft reply</Button>
          )
        ) : null}
        <SubmitButton small variant="secondary">Send</SubmitButton>
      </div>
      {error ? <p role="alert" className="mt-2 rounded-2xl bg-bad/15 px-3 py-2 text-xs text-bad">{error}</p> : null}
    </ActionForm>
  );
}
