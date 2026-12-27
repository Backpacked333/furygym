import Link from "next/link";
import { AppMark, Wordmark, buttonClass } from "@/components/ui";

/** The bar across the top of the public pages, over the photograph. */
export function PublicHeader({ signedIn }: { signedIn?: boolean }) {
  return (
    <header className="absolute inset-x-0 top-0 z-10">
      <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="Fury Co. Athletics, home" className="flex items-center gap-2.5 rounded-control">
          <AppMark size={34} />
          <Wordmark size={19} />
        </Link>
        <Link href={signedIn ? "/account" : "/login"} className={buttonClass("ghost") + " text-ink!"}>{signedIn ? "Your account" : "Sign in"}</Link>
      </div>
    </header>
  );
}
