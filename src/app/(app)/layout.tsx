import Logo from "@/components/Logo";
import TenantSwitcher from "@/components/TenantSwitcher";
import NotLinkedNotice from "@/components/NotLinkedNotice";
import { signOut } from "../login/actions";
import { currentMembership, myMemberships } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [me, all] = await Promise.all([currentMembership(), myMemberships()]);
  let tenants: { id: string; name: string }[] = [];
  if (all.length > 1) {
    const supabase = await supabaseServer();
    const { data } = await supabase.from("tenants").select("id, name").in("id", all.map((m) => m.tenant_id)).order("name");
    tenants = data ?? [];
  }
  // Admins and managers are told when their dealership is not yet a client in Zeeder Leads and leads are waiting.
  let waiting = 0;
  let tenantName = "";
  if (me && me.role !== "agent") {
    const supabase = await supabaseServer();
    const { data: t } = await supabase.from("tenants").select("name, ovg_tenant_id").eq("id", me.tenant_id).maybeSingle();
    if (t && !t.ovg_tenant_id) {
      const { count } = await supabase.from("lead_visits").select("id", { count: "exact", head: true })
        .eq("tenant_id", me.tenant_id).eq("push_status", "unlinked");
      waiting = count ?? 0;
      if (waiting > 0) tenantName = t.name;
    }
  }
  return (
    <>
      {waiting > 0 && me && <NotLinkedNotice tenantId={me.tenant_id} tenantName={tenantName} waiting={waiting} />}
      <header className="topbar">
        <Logo />
        <nav>
          {me && tenants.length > 1 && <TenantSwitcher tenants={tenants} current={me.tenant_id} />}
          <a href="/capture">Capture</a>
          <a href="/leads">Leads</a>
          {me && me.role !== "agent" && <a href="/reports">Reports</a>}
          <a href="/qr">QR</a>
          {me?.role === "admin" && <a href="/users">Users</a>}
          {me?.role === "admin" && <a href="/options">Lists</a>}
          <form action={signOut}><button type="submit">Sign out</button></form>
        </nav>
      </header>
      {children}
    </>
  );
}
