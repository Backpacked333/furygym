"use server";

import { revalidatePath } from "next/cache";
import { checked, fail, optional, text, type ActionState } from "@/lib/action";
import { requireStaff } from "@/lib/auth";

const done = (ok: string): ActionState => {
  revalidatePath("/admin/community");
  return { ok };
};

/** Takes a post or comment down, or keeps it. Its open reports are answered either way. */
export async function moderate(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("moderate_community", {
    p_remove: checked(form, "remove"),
    p_post: optional(form, "post_id") ?? undefined,
    p_comment: optional(form, "comment_id") ?? undefined,
  });
  return error ? fail(error) : done("Done.");
}

export async function closeReport(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("close_community_report", { p_report: text(form, "id") });
  return error ? fail(error) : done("Closed.");
}

export async function muteMember(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const { error } = await supabase.rpc("mute_community_member", { p_gym: gym.id, p_user: text(form, "user_id"), p_on: checked(form, "on") });
  return error ? fail(error) : done("Done.");
}

export async function addWord(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const word = text(form, "word").toLowerCase();
  const { error } = await supabase.from("community_words").insert({ gym_id: gym.id, word });
  if (error?.code === "23505") return fail("That word is already on the list.");
  if (error?.code === "23514") return fail("Use 2 to 40 letters or numbers. Spaces, hyphens and apostrophes are fine inside a phrase.");
  return error ? fail(error) : done(`“${word}” can no longer be posted.`);
}

export async function removeWord(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireStaff();
  const { error } = await supabase.from("community_words").delete().eq("gym_id", gym.id).eq("word", text(form, "word"));
  return error ? fail(error) : done("Removed.");
}
