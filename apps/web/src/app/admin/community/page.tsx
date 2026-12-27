import Link from "next/link";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Badge, Card, Empty, Field, Input, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { addWord, closeReport, moderate, muteMember, removeWord } from "./actions";

export const metadata = { title: "Community" };

const REASONS: Record<string, string> = { abuse: "Bullying or abuse", sexual: "Sexual content", spam: "Spam", privacy: "Shares something private", other: "Something else" };
const LIST = 40;

export default async function CommunityPage() {
  const { supabase, gym } = await requireStaff();
  const [reports, posts, comments, members, mutes, words] = await Promise.all([
    supabase.from("community_reports").select("id, post_id, comment_id, quoted, reason, created_at, author_id, author:profiles!community_reports_author_id_fkey(full_name), post:community_posts(removed_at, workout_logs(workouts(title)))").is("resolved_at", null).order("created_at"),
    supabase.from("community_posts").select("id, user_id, caption, created_at, removed_at, workout_logs(workouts(title)), author:community_members(profiles(full_name))").order("created_at", { ascending: false }).limit(LIST),
    supabase.from("community_comments").select("id, user_id, body, created_at, removed_at, author:community_members(profiles(full_name))").order("created_at", { ascending: false }).limit(LIST),
    supabase.from("community_members").select("user_id", { count: "exact", head: true }),
    supabase.from("community_mutes").select("user_id, created_at, profiles!community_mutes_user_id_fkey(full_name)").order("created_at"),
    supabase.from("community_words").select("word").order("word"),
  ]);
  const failed = [reports, posts, comments, mutes, words].find((r) => r.error)?.error;
  if (failed) throw new Error(failed.message);
  const muted = new Set((mutes.data ?? []).map((m) => m.user_id));

  // One decision for each post or comment, however many people reported it.
  type Report = NonNullable<typeof reports.data>[number];
  const cases = new Map<string, Report[]>();
  for (const report of reports.data ?? []) {
    const key = report.comment_id ?? report.post_id ?? report.id;
    cases.set(key, [...(cases.get(key) ?? []), report]);
  }
  const recent = [
    ...(posts.data ?? []).map((p) => ({ id: p.id, field: "post_id", user: p.user_id, name: p.author?.profiles?.full_name, what: `shared ${p.workout_logs?.workouts?.title ?? "a workout"}`, words: p.caption, at: p.created_at, removed: p.removed_at })),
    ...(comments.data ?? []).map((c) => ({ id: c.id, field: "comment_id", user: c.user_id, name: c.author?.profiles?.full_name, what: "commented", words: c.body, at: c.created_at, removed: c.removed_at })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIST);

  const person = (id: string, name: string | null | undefined) => <Link href={`/admin/members/${id}`} className="font-semibold hover:underline">{name || "(no name)"}</Link>;
  const mute = (id: string, name: string | null | undefined) => muted.has(id)
    ? <Badge tone="warn">Muted</Badge>
    : <ActionButton action={muteMember} fields={{ user_id: id, on: "true" }} confirm={`Mute ${name || "this member"}? They can still read the feed, but cannot post, comment or give high-fives until you unmute them.`}>Mute</ActionButton>;

  return (
    <>
      <PageHeader eyebrow="Facility" title="Community" description={`What athletes share with each other in the app. ${members.count ?? 0} ${members.count === 1 ? "person has" : "people have"} joined.`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4">
          <Card title="Reported" actions={cases.size ? <Badge tone="warn" dot>{cases.size} to review</Badge> : null}>
            {cases.size ? (
              <ul className="-my-3 divide-y divide-line">
                {[...cases].map(([key, group]) => {
                  const [first] = group;
                  const target = first.comment_id ? { comment_id: first.comment_id } : first.post_id ? { post_id: first.post_id } : null;
                  return (
                    <li key={key} className="space-y-2 py-3" data-testid="community-report">
                      <p>{person(first.author_id, first.author?.full_name)} <span className="text-muted">{first.comment_id ? "commented" : first.post_id ? `shared ${first.post?.workout_logs?.workouts?.title ?? "a workout"}` : "has deleted this since"}</span></p>
                      {first.quoted ? <blockquote className="whitespace-pre-line break-words rounded-2xl bg-raised px-3.5 py-2.5 text-[15px]">{first.quoted}</blockquote> : null}
                      <p className="text-[13px] text-muted">
                        {[...new Set(group.map((r) => REASONS[r.reason] ?? r.reason))].join(" · ")} · reported by {group.length} · {formatDateTime(first.created_at, gym.timezone)}
                        {group.length >= 3 ? " · hidden from everyone until you decide" : ""}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {target ? (
                          <>
                            <ActionButton action={moderate} fields={{ ...target, remove: "true" }} variant="danger">Take down</ActionButton>
                            <ActionButton action={moderate} fields={target}>Keep</ActionButton>
                          </>
                        ) : <ActionButton action={closeReport} fields={{ id: first.id }}>Close</ActionButton>}
                        {mute(first.author_id, first.author?.full_name)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <Empty>Nothing has been reported.</Empty>}
          </Card>

          <Card title="Latest">
            {recent.length ? (
              <ul className="-my-3 divide-y divide-line">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 py-3" data-testid="community-item">
                    <Avatar name={r.name} size={34} />
                    <div className="min-w-0 flex-1">
                      <p>{person(r.user, r.name)} <span className="text-muted">{r.what}</span></p>
                      {r.words ? <p className={`whitespace-pre-line break-words text-[15px] ${r.removed ? "text-muted line-through" : ""}`}>{r.words}</p> : null}
                      <p className="text-[13px] text-muted">{formatDateTime(r.at, gym.timezone)}</p>
                    </div>
                    {r.removed
                      ? <ActionButton action={moderate} fields={{ [r.field]: r.id }}>Put back</ActionButton>
                      : <ActionButton action={moderate} fields={{ [r.field]: r.id, remove: "true" }} variant="danger" confirm="Take this down? Athletes will no longer see it.">Take down</ActionButton>}
                  </li>
                ))}
              </ul>
            ) : <Empty>Nobody has shared a workout yet.</Empty>}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Blocked words">
            <p className="mb-3 text-[13px] text-muted">Posts and comments with slurs, strong language or web links are refused already. Add anything else your gym does not want.</p>
            <ActionForm action={addWord} className="flex items-end gap-2">
              <Field label="Word or phrase" className="flex-1"><Input name="word" maxLength={40} required /></Field>
              <SubmitButton>Add</SubmitButton>
            </ActionForm>
            {words.data?.length ? (
              <ul className="mt-3 divide-y divide-line">
                {words.data.map(({ word }) => (
                  <li key={word} className="flex items-center justify-between gap-2 py-2" data-testid="community-word"><span>{word}</span><ActionButton action={removeWord} fields={{ word }}>Remove</ActionButton></li>
                ))}
              </ul>
            ) : null}
          </Card>
          <Card title="Muted">
            {mutes.data?.length ? (
              <ul className="-my-2 divide-y divide-line">
                {mutes.data.map((m) => (
                  <li key={m.user_id} className="flex items-center justify-between gap-2 py-2" data-testid="community-muted">{person(m.user_id, m.profiles?.full_name)}<ActionButton action={muteMember} fields={{ user_id: m.user_id }}>Unmute</ActionButton></li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">Nobody is muted.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
