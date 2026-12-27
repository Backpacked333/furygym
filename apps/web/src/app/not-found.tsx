import Link from "next/link";
import { AppMark, LinkButton, Wordmark } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 pt-6">
      <Link href="/" aria-label="Fury Co. Athletics, home" className="flex w-fit items-center gap-2.5 rounded-control"><AppMark size={34} /><Wordmark size={19} /></Link>
      <p className="num mt-[18vh] text-[120px] font-bold leading-none text-faint" aria-hidden>404</p>
      <h1 className="wide mt-4 text-[36px] font-bold leading-tight">Page not found</h1>
      <p className="mt-3 text-muted">That link is out of date or was mistyped.</p>
      <div className="mt-6">
        <LinkButton href="/" variant="primary">Back to start</LinkButton>
      </div>
    </main>
  );
}
