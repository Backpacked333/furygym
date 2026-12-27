import Link from "next/link";
import { AppMark, LinkButton, Wordmark } from "@/components/ui";
import { env } from "@/lib/env";
import { ReturnToApp } from "./return-to-app";

export const metadata = { title: "Thank you", robots: { index: false } };

export default async function CheckoutSuccess({ searchParams }: PageProps<"/checkout/success">) {
  const params = await searchParams;
  const toApp = params.return === "app";
  const fromPortal = params.portal === "1";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center px-6">
      <Link href="/" aria-label="Fury Co. Athletics" className="mb-8 inline-flex items-center gap-2.5"><AppMark size={34} /><Wordmark size={16} /></Link>
      <h1 className="display text-balance text-[40px] uppercase">{fromPortal ? "All set" : "You're in"}</h1>
      <p className="mt-2 text-sm text-muted">
        {fromPortal
          ? "Your billing details are up to date."
          : "Payment received. Your access is being switched on and will appear in the app within a few seconds. A receipt is on its way by email."}
      </p>
      {toApp ? <ReturnToApp href={`${env.iosAppScheme}://checkout/success`} /> : <LinkButton href="/account" variant="primary" className="mt-6">Go to your account</LinkButton>}
    </main>
  );
}
