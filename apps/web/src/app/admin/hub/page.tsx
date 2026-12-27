import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { PhotoThumb } from "@/components/photo";
import { Badge, Card, Empty, Field, Input, PageHeader, Select, Textarea, Toggle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import type { Database } from "@/lib/database.types";
import { formatDate, todayInZone } from "@/lib/format";
import { HUB_KINDS, type HubKind } from "@/lib/hub";
import { photoFor } from "@/lib/photos";
import { deleteHubPost, saveHubPost } from "./actions";

export const metadata = { title: "Hyrox Hub" };

type Post = Database["public"]["Tables"]["hub_posts"]["Row"];

function PostFields({ post }: { post?: Post }) {
  return (
    <>
      {post ? <input type="hidden" name="id" value={post.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kind">
          <Select name="kind" defaultValue={post?.kind ?? "announcement"}>
            {Object.entries(HUB_KINDS).map(([kind, { label }]) => <option key={kind} value={kind}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Last day shown (optional)"><Input type="date" name="ends_on" defaultValue={post?.ends_on ?? ""} /></Field>
        <Field label="Title" className="sm:col-span-2"><Input name="title" defaultValue={post?.title} maxLength={80} required /></Field>
        <Field label="Text" className="sm:col-span-2"><Textarea name="body" defaultValue={post?.body ?? ""} maxLength={600} /></Field>
        <Field label="Web address" hint="Opens in the browser. Needed for a video or the shop."><Input name="link" type="url" defaultValue={post?.link ?? ""} placeholder="https://" /></Field>
        <Field label="Video length" hint="Only for a video, like 12:04."><Input name="duration" defaultValue={post?.duration ?? ""} placeholder="12:04" /></Field>
      </div>
      {/* The switch needs a name of its own on a page with many of them. */}
      <Toggle id={`published-${post?.id ?? "new"}`} name="published" label="Show in the app" on={post?.published ?? true} />
    </>
  );
}

export default async function HubPage() {
  const { supabase, gym } = await requireStaff();
  const { data: posts } = await supabase.from("hub_posts").select("*").order("created_at", { ascending: false });
  const today = todayInZone(gym.timezone);

  return (
    <>
      <PageHeader eyebrow="Facility" title="Hyrox Hub" description="News, videos, offers and the shop link that athletes open from Today in the app." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <Card title="Posts">
          {posts?.length ? (
            <ul className="-my-3 divide-y divide-line">
              {posts.map((post) => {
                const kind = HUB_KINDS[post.kind as HubKind];
                const over = post.ends_on != null && post.ends_on < today;
                return (
                  <li key={post.id} className="py-3" data-testid="hub-post">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        {post.kind === "announcement" ? null : <PhotoThumb name={post.kind === "shop" ? "merch" : post.kind === "offer" ? "recovery" : photoFor(post.title, post.body)} video={post.kind === "video"} />}
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{post.title}</span>
                          {post.body ? <span className="line-clamp-2 text-[13px] text-muted">{post.body}</span> : null}
                        </span>
                        <span className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                          <Badge tone={kind.tone}>{kind.label}{post.duration ? ` · ${post.duration}` : ""}</Badge>
                          {!post.published ? <Badge>Draft</Badge> : over ? <Badge>Ended</Badge> : <Badge tone="good">Live</Badge>}
                          {post.ends_on && !over ? <span className="text-xs text-muted">until {formatDate(post.ends_on, { month: "short", day: "numeric" })}</span> : null}
                        </span>
                      </summary>
                      <ActionForm action={saveHubPost} resetOnSuccess={false} className="mt-3 rounded-2xl bg-raised/50 p-3.5">
                        <PostFields post={post} />
                        <div className="mt-3"><SubmitButton small>Save</SubmitButton></div>
                      </ActionForm>
                      <div className="mt-2 flex justify-end">
                        <ActionButton action={deleteHubPost} fields={{ id: post.id }} variant="danger" confirm={`Delete “${post.title}”?`}>Delete</ActionButton>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>Nothing in the Hub yet. Athletes see its card on Today once the first post is live.</Empty>
          )}
        </Card>
        <Card title="New post" className="self-start">
          <ActionForm action={saveHubPost}>
            <PostFields />
            <div className="mt-4"><SubmitButton>Add to the Hub</SubmitButton></div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
