import { LinkButton, Wordmark } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <Wordmark size={18} />
      <h1 className="wide mt-3 text-[34px] font-bold leading-tight">Page not found</h1>
      <p className="mt-3 text-muted">That link is out of date or was mistyped.</p>
      <div className="mt-6">
        <LinkButton href="/" variant="primary">Back to start</LinkButton>
      </div>
    </main>
  );
}
