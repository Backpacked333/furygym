"use server";

import { revalidatePath } from "next/cache";
import { checked, fail, integer, optional, text, type ActionState } from "@/lib/action";
import { requireAdmin } from "@/lib/auth";

const DRAFT = /draft for your lawyer/i;

/** Switches camera tracking on or off for the gym, and sets how long its notes are kept. */
export async function saveVisionSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireAdmin();
  const enabled = checked(form, "vision_enabled");
  const days = integer(form, "vision_retention_days");
  if (days == null || days < 1 || days > 90) return fail("Keep the cameras' notes for between 1 and 90 days.");
  if (enabled) {
    // Nobody can agree to wording that does not exist, so switching on without it would do nothing.
    const { data: wording } = await supabase.from("vision_policies").select("id").eq("gym_id", gym.id).eq("kind", "tracking").eq("active", true).maybeSingle();
    if (!wording) return fail("Publish the wording members agree to before switching the cameras on.");
  }
  const { error } = await supabase.from("gyms").update({ vision_enabled: enabled, vision_retention_days: days }).eq("id", gym.id);
  if (error) return fail(error);
  revalidatePath("/admin/vision");
  return { ok: enabled ? "Camera tracking is on for members who agree to it." : "Camera tracking is off. The boxes stop following anyone within a few seconds." };
}

/** Publishes new wording. Members who agreed to the earlier wording are asked again before they are followed. */
export async function publishVisionWording(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireAdmin();
  const kind = text(form, "kind");
  const title = text(form, "title");
  const body = text(form, "body");
  if (kind !== "tracking" && kind !== "face") return fail("Choose which wording to publish.");
  if (!title || body.length < 20) return fail("Enter a title and the full wording.");
  if (DRAFT.test(body)) return fail("This is still the draft. Have your lawyer approve the wording, then remove the draft note at the top.");
  const { error } = await supabase.rpc("publish_vision_policy", { p_gym: gym.id, p_kind: kind, p_title: title, p_body: body });
  if (error) return fail(error);
  revalidatePath("/admin/vision");
  return { ok: "Published. Members who agreed to the earlier wording are asked again in the app before the cameras follow them." };
}

export async function addVisionBox(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireAdmin();
  const name = text(form, "name");
  if (!name || name.length > 60) return fail("Give the box a name of up to 60 characters, such as “Main floor”.");
  const { data, error } = await supabase.rpc("create_vision_device", { p_gym: gym.id, p_name: name });
  if (error) return fail(error);
  revalidatePath("/admin/vision");
  // The only time the key exists outside the box: the database keeps a fingerprint of it.
  return { ok: `Added. Copy this key into the box now. It is not shown again: ${(data as { token: string }).token}` };
}

export async function revokeVisionBox(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("revoke_vision_device", { p_device: text(form, "id") });
  if (error) return fail(error);
  revalidatePath("/admin/vision");
  return { ok: "Removed." };
}

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export async function addVisionZone(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireAdmin();
  const name = text(form, "name");
  const slug = slugOf(text(form, "slug") || name);
  if (!name || !slug) return fail("Give the place a name, such as “Rack 1”.");
  const load = text(form, "load");
  const amount = load === "" ? null : Number(load);
  if (amount != null && (!Number.isFinite(amount) || amount < 0 || amount > 2000)) return fail("Enter the weight as a number.");
  const { error } = await supabase.from("vision_zones").insert({
    gym_id: gym.id,
    name,
    slug,
    kind: text(form, "kind") || "open",
    exercise_id: optional(form, "exercise_id"),
    load_kg: amount == null ? null : text(form, "load_unit") === "kg" ? amount : Math.round(amount * 0.45359237 * 100) / 100,
  });
  if (error) return fail(error.code === "23505" ? `Another place already uses the short name “${slug}”.` : error);
  revalidatePath("/admin/vision");
  return { ok: `Added. On the box, draw this place on each camera under the short name “${slug}”.` };
}

export async function removeVisionZone(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("vision_zones").delete().eq("id", text(form, "id"));
  if (error) return fail(error);
  revalidatePath("/admin/vision");
  return { ok: "Removed." };
}

/** For a member who asks at the desk: ends their agreement and deletes what the cameras hold about them. */
export async function deleteVisionData(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, gym } = await requireAdmin();
  const user = text(form, "user_id");
  const { error } = await supabase.rpc("delete_vision_data", { p_gym: gym.id, p_user: user });
  if (error) return fail(error);
  revalidatePath(`/admin/members/${user}`);
  revalidatePath("/admin/vision");
  return { ok: "Deleted." };
}
