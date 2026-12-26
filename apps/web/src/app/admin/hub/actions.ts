"use server";

import { revalidatePath } from "next/cache";
import { checked, fail, optional, text, type ActionState } from "@/lib/action";
import { requireStaff } from "@/lib/auth";
import { HUB_KINDS, type HubKind } from "@/lib/hub";

const isWebPage = (link: string) => {
  try {
    return new URL(link).protocol === "https:" && !/\s/.test(link);
  } catch {
    return false;
  }
};

export async function saveHubPost(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const id = text(form, "id");
  const kind = text(form, "kind") as HubKind;
  const title = text(form, "title");
  const link = optional(form, "link");
  const duration = kind === "video" ? optional(form, "duration") : null;
  if (!(kind in HUB_KINDS)) return fail("Choose what kind of post this is.");
  if (!title) return fail("Give the post a title.");
  if (link && !isWebPage(link)) return fail("Use a full web address that starts with https://");
  if (!link && (kind === "video" || kind === "shop")) return fail(`A ${kind === "shop" ? "shop link" : "video"} needs a web address to open.`);
  if (duration && !/^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(duration)) return fail("Write the length of the video like 12:04.");
  const row = { gym_id: gym.id, kind, title, body: optional(form, "body"), link, duration, ends_on: optional(form, "ends_on"), published: checked(form, "published") };
  const { error } = id ? await supabase.from("hub_posts").update(row).eq("id", id) : await supabase.from("hub_posts").insert(row);
  if (error) return fail(error);
  revalidatePath("/admin/hub");
  return { ok: row.published ? "Saved. Athletes see it in the app." : "Saved as a draft." };
}

export async function deleteHubPost(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("hub_posts").delete().eq("id", text(form, "id"));
  if (error) return fail(error);
  revalidatePath("/admin/hub");
  return { ok: "Deleted." };
}
