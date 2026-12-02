import { supabaseServer } from "@/lib/supabase/server";

// The signed-in user's first active membership. Pages and actions use it to decide what the person may see or do.
export async function currentMembership() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("tenant_users").select("tenant_id, branch_id, role, display_name")
    .eq("user_id", user.id).eq("active", true).order("created_at").limit(1).maybeSingle();
  return data ? { ...data, user_id: user.id } : null;
}
