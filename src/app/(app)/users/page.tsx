import { currentMembership } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { AddUserForm, ResetButton } from "@/components/UserForms";
import { setActive } from "./actions";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const me = await currentMembership();
  if (!me || me.role !== "admin") return <main className="wrap"><div className="card"><h1>Admins only</h1><p className="muted">Ask your admin to add or change logins.</p></div></main>;
  const supabase = await supabaseServer();
  const [{ data: users }, { data: branches }] = await Promise.all([
    supabase.from("tenant_users").select("user_id, display_name, role, active, branch_id").eq("tenant_id", me.tenant_id).order("display_name"),
    supabase.from("branches").select("id, name").eq("tenant_id", me.tenant_id).eq("active", true).order("name"),
  ]);
  const branchName = new Map((branches ?? []).map((b) => [b.id, b.name]));
  return (
    <main className="wrap">
      <AddUserForm branches={branches ?? []} />
      <div className="card">
        <h2>Users</h2>
        {(users ?? []).map((u) => (
          <div key={u.user_id} className="userrow">
            <div><strong>{u.display_name}</strong> <span className="badge">{u.role}</span>{!u.active && <span className="badge">inactive</span>}
              <div className="muted small">{u.branch_id ? branchName.get(u.branch_id) : "No branch"}</div></div>
            <div>
              <ResetButton userId={u.user_id} />
              {u.user_id !== me.user_id && (
                <form action={setActive} style={{ display: "inline" }}>
                  <input type="hidden" name="user_id" value={u.user_id} />
                  <input type="hidden" name="active" value={u.active ? "false" : "true"} />
                  <button className="linkbtn">{u.active ? "Deactivate" : "Reactivate"}</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
