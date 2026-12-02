"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { currentMembership } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type UserState = { ok?: boolean; error?: string; email?: string; password?: string } | null;

const ROLES = ["agent", "manager", "admin"];
const tempPassword = () => randomBytes(9).toString("base64url");

// Every action re-checks on the server that the caller is an admin of the tenant. The service-role client bypasses RLS,
// so this check is the only gate, and the tenant always comes from the caller's membership, never from the form.
async function requireAdmin() {
  const m = await currentMembership();
  return m && m.role === "admin" ? m : null;
}

export async function addUser(_prev: UserState, form: FormData): Promise<UserState> {
  const me = await requireAdmin();
  if (!me) return { error: "Only admins can add users." };
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const email = text("email").toLowerCase();
  const name = text("display_name");
  const role = text("role");
  const branch = text("branch_id") || null;
  const password = text("password") || tempPassword();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address." };
  if (!name) return { error: "Enter the person's name." };
  if (!ROLES.includes(role)) return { error: "Pick a role." };
  if (password.length < 8) return { error: "The password must be at least 8 characters." };

  const admin = supabaseAdmin();
  if (branch) {
    const { data: b } = await admin.from("branches").select("id").eq("id", branch).eq("tenant_id", me.tenant_id).maybeSingle();
    if (!b) return { error: "Unknown branch." };
  }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) return { error: /already|registered|exists/i.test(error?.message ?? "") ? "That email already has a login." : "Could not create the login." };
  const { error: e2 } = await admin.from("tenant_users").insert({ user_id: data.user.id, tenant_id: me.tenant_id, branch_id: branch, role, display_name: name });
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); return { error: "Could not add the user to the dealership." }; }
  revalidatePath("/users");
  return { ok: true, email, password };
}

export async function resetPassword(_prev: UserState, form: FormData): Promise<UserState> {
  const me = await requireAdmin();
  if (!me) return { error: "Only admins can reset passwords." };
  const userId = String(form.get("user_id") ?? "");
  const admin = supabaseAdmin();
  const { data: m } = await admin.from("tenant_users").select("user_id").eq("user_id", userId).eq("tenant_id", me.tenant_id).maybeSingle();
  if (!m) return { error: "Unknown user." };
  const password = tempPassword();
  const { data: u, error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) return { error: "Could not reset the password." };
  return { ok: true, email: u.user.email, password };
}

export async function setActive(form: FormData) {
  const me = await requireAdmin();
  if (!me) return;
  const userId = String(form.get("user_id") ?? "");
  if (userId === me.user_id) return; // an admin cannot lock themselves out
  const active = form.get("active") === "true";
  await supabaseAdmin().from("tenant_users").update({ active }).eq("user_id", userId).eq("tenant_id", me.tenant_id);
  revalidatePath("/users");
}
