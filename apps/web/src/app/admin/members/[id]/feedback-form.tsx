"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui";
import { addFeedback } from "../actions";

/** Not while a reply is being sent: the draft would land in the box that sending has just emptied. */
function DraftButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return <Button type="button" small variant="ghost" disabled={pending} onClick={onClick}>Draft reply</Button>;
}

/** The coach's reply to one session. A draft only ever fills the box; the coach edits it and presses Send. */
export function FeedbackForm({ logId, userId, canDraft }: { logId: string; userId: string; canDraft: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const running = useRef<AbortController | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const stop = () => {
    running.current?.abort();
    running.current = null;
    setDrafting(false);
  };

  const draft = async () => {
    // A quick second press lands before the button has gone. Each request counts against the daily limit.
    if (running.current) return;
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
    running.current = null;
    setDrafting(false);
  };

  return (
    // Sending makes a draft that is still on its way pointless.
    <ActionForm action={addFeedback} className="mt-3" onSubmit={() => { stop(); setError(null); }}>
      <input type="hidden" name="log_id" value={logId} />
      <input type="hidden" name="user_id" value={userId} />
      {/* One line until it is needed, so a page of sessions stays short. */}
      <div className="flex flex-wrap items-end gap-1 rounded-field bg-raised p-1.5 focus-within:shadow-[inset_0_0_0_2px_var(--color-accent-hi)]">
        <textarea
          ref={box}
          name="body"
          rows={1}
          aria-label="Feedback on this session"
          placeholder={drafting ? "Drafting a reply…" : "Write a reply…"}
          className="field-sizing-content max-h-60 min-h-7 min-w-0 flex-[1_1_13rem] resize-none bg-transparent px-2.5 py-1 text-sm leading-5 outline-none placeholder:text-faint not-supports-[field-sizing:content]:min-h-16"
        />
        <span className="ml-auto flex items-center gap-1">
          {canDraft ? (
            drafting ? (
              <><span role="status" className="animate-pulse text-xs text-muted motion-reduce:animate-none">Drafting…</span><Button type="button" small variant="ghost" onClick={stop}>Cancel</Button></>
            ) : (
              <DraftButton onClick={() => void draft()} />
            )
          ) : null}
          <SubmitButton small variant="secondary">Send</SubmitButton>
        </span>
      </div>
      {error ? <p role="alert" className="mt-2 rounded-field bg-bad/15 px-3 py-2 text-xs text-bad">{error}</p> : null}
    </ActionForm>
  );
}
