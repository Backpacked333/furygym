import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PhotoSplit } from "@/components/photo";
import { Field, Input } from "@/components/ui";
import { signUp } from "./actions";

export const metadata = { title: "Create an account" };

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const { next } = await searchParams;
  return (
    <PhotoSplit name="pullup">
      <main className="mx-auto w-full max-w-[400px] px-6 pb-16 pt-6">
        <h1 className="wide text-[34px] font-bold leading-tight">Create your account</h1>
        <p className="mt-2 text-muted">One account for the gym, online programs and the app.</p>
        <ActionForm action={signUp} className="mt-6 space-y-4">
          <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
          <Field label="Full name"><Input name="full_name" autoComplete="name" required /></Field>
          <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
          <Field label="Password" hint="At least 8 characters."><Input name="password" type="password" autoComplete="new-password" minLength={8} required /></Field>
          <SubmitButton className="h-12! w-full text-[16px]!">Create account</SubmitButton>
        </ActionForm>
        <p className="mt-8 text-sm text-muted">Already have one? <Link href="/login" className="font-semibold text-ink underline underline-offset-4">Sign in</Link></p>
      </main>
    </PhotoSplit>
  );
}
