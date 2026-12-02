"use server";
import { revalidatePath } from "next/cache";
import { currentMembership } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";

export type OptState = { ok?: boolean; error?: string } | null;
const KINDS = ["interest", "source", "outcome"];

// These run as the signed-in admin, so Postgres row-level security (options_write_admin) is the real gate;
// the role check here only gives a friendly message and keeps the tenant tied to the person's current dealership.
export async function addOption(_prev: OptState, form: FormData): Promise<OptState> {
  const me = await currentMembership();
  if (!me || me.role !== "admin") return { error: "Only admins can change lists." };
  const kind = String(form.get("kind") ?? "");
  const label = String(form.get("label") ?? "").trim().slice(0, 80);
  if (!KINDS.includes(kind)) return { error: "Unknown list." };
  if (!label) return { error: "Type a name." };
  const supabase = await supabaseServer();
  const { data: last } = await supabase.from("tenant_options").select("sort").eq("tenant_id", me.tenant_id).eq("kind", kind).lt("sort", 90).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("tenant_options").insert({
    tenant_id: me.tenant_id, kind, label,
    requires_specify: form.get("requires_specify") === "on",
    lane_tag: kind === "source" ? `Manual - ${label}` : null,
    sort: (last?.sort ?? 0) + 1,
  });
  if (error) return { error: /duplicate|unique/i.test(error.message) ? "That name is already in the list." : "Could not add it." };
  revalidatePath("/options");
  return { ok: true };
}

export async function setOptionActive(form: FormData) {
  const me = await currentMembership();
  if (!me || me.role !== "admin") return;
  const id = String(form.get("id") ?? "");
  const supabase = await supabaseServer();
  // The QR source is what the customer registration page saves under, so it cannot be switched off here.
  await supabase.from("tenant_options").update({ active: form.get("active") === "true" })
    .eq("id", id).eq("tenant_id", me.tenant_id).neq("lane_tag", "QR - Self-registered");
  revalidatePath("/options");
}
