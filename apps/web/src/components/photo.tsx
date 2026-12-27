import Image from "next/image";
import Link from "next/link";
import { AppMark, Wordmark } from "@/components/ui";
import type { Photo as Name } from "@/lib/photos";

/** A stock photograph filling its box. Decoration: the words beside it say what it is about. */
export function Photo({ name, sizes, className = "", priority }: { name: Name; sizes: string; className?: string; priority?: boolean }) {
  return <Image src={`/photos/${name}.jpg`} alt="" fill sizes={sizes} priority={priority} className={`object-cover ${className}`} />;
}

/** The small picture at the start of a row, with a play mark when it stands for a video. */
export function PhotoThumb({ name, video }: { name: Name; video?: boolean }) {
  return (
    <span className="relative block h-11 w-16 shrink-0 overflow-hidden rounded-control bg-raised">
      <Photo name={name} sizes="64px" />
      {video ? (
        <span className="absolute inset-0 grid place-items-center bg-black/35" aria-hidden>
          <svg viewBox="0 0 24 24" className="size-4 fill-white"><path d="M7 4.5v15l13-7.5z" /></svg>
        </span>
      ) : null}
    </span>
  );
}

/** Sign-in and sign-up: the form on the left, a photograph beside it on a wide screen and behind the top on a phone. */
export function PhotoSplit({ name, children }: { name: Name; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(480px,5fr)_7fr]">
      <div className="relative isolate flex flex-col">
        <div className="absolute inset-x-0 top-0 -z-10 h-80 lg:hidden">
          <Photo name={name} sizes="100vw" className="opacity-60" priority />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-bg" />
        </div>
        <Link href="/" aria-label="Fury Co. Athletics, home" className="flex w-fit items-center gap-2.5 rounded-control p-6 sm:p-8">
          <AppMark size={34} />
          <Wordmark size={19} />
        </Link>
        <div className="flex flex-1 flex-col justify-center">{children}</div>
      </div>
      <div className="relative hidden lg:block">
        <Photo name={name} sizes="60vw" priority />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-transparent to-transparent to-40%" />
      </div>
    </div>
  );
}
