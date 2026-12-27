import { getLegal, LegalPage, LegalPending } from "@/components/legal";

export const metadata = { title: "Privacy policy" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { gymName, legal, cameras, cameraDays } = await getLegal();
  return (
    <LegalPage gymName={gymName} title="Privacy policy" updatedAt={legal?.privacy_policy ? legal.updated_at : null}>
      {legal?.privacy_policy || <LegalPending what="Our privacy policy" email={legal?.support_email} />}
      {cameras.length ? (
        <section id="cameras" className="mt-12 border-t border-line pt-8">
          <h2 className="text-xl font-semibold tracking-tight">Cameras and workout tracking</h2>
          <p className="mt-2 text-muted">Only for members who agree in the app. What the cameras note is deleted after {cameraDays} days. No video is stored. The full wording members agree to:</p>
          {cameras.map((policy) => (
            <div key={policy.kind} className="mt-6">
              <h3 className="font-semibold">{policy.title} <span className="text-[13px] font-normal text-muted">· version {policy.version}</span></h3>
              <div className="mt-2">{policy.body}</div>
            </div>
          ))}
        </section>
      ) : null}
    </LegalPage>
  );
}
