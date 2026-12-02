import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";

export const TENANT_COOKIE = "zeeder_tenant";

export type Membership = { tenant_id: string; branch_id: string | null; role: string; display_name: string; user_id: string };

// Every active membership of the signed-in user, oldest first.
export async function myMemberships(): Promise<Membership[]> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase.from("tenant_users").select("tenant_id, branch_id, role, display_name")
    .eq("user_id", user.id).eq("active", true).order("created_at");
  return (data ?? []).map((m) => ({ ...m, user_id: user.id }));
}

// The membership the person is working in: the one chosen in the switcher if it is still theirs, otherwise their first.
// The cookie is only a preference. It can never grant access, because it is matched against the person's own memberships.
export async function currentMembership(): Promise<Membership | null> {
  const all = await myMemberships();
  if (all.length === 0) return null;
  const chosen = (await cookies()).get(TENANT_COOKIE)?.value;
  return all.find((m) => m.tenant_id === chosen) ?? all[0];
}
