import Logo from "@/components/Logo";
import TenantSwitcher from "@/components/TenantSwitcher";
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
  return (
    <>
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
