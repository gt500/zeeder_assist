import { supabaseServer } from "@/lib/supabase/server";
import CaptureForm, { type Option } from "@/components/CaptureForm";

export const dynamic = "force-dynamic";

export default async function CapturePage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = await supabase.from("tenant_users").select("tenant_id, branch_id, display_name").eq("user_id", user!.id).eq("active", true).limit(1).maybeSingle();
  if (!membership) return <main className="wrap"><div className="card"><h1>No access yet</h1><p className="muted">Ask your manager to add you to a dealership.</p></div></main>;

  const [{ data: tenant }, { data: options }] = await Promise.all([
    supabase.from("tenants").select("id, name, interest_label, show_trade_in, whatsapp_optin_enabled, privacy_policy_url, privacy_policy_version").eq("id", membership.tenant_id).single(),
    supabase.from("tenant_options").select("id, kind, label, requires_specify, lane_tag, sort").eq("tenant_id", membership.tenant_id).eq("active", true).order("sort").order("label"),
  ]);
  const pick = (kind: string, manualOnly = false): Option[] =>
    (options ?? []).filter((o) => o.kind === kind && !(manualOnly && o.lane_tag === "QR - Self-registered")).map((o) => ({ id: o.id, label: o.label, requires_specify: o.requires_specify }));

  return (
    <main className="wrap">
      <p className="muted small">Signed in as {membership.display_name}</p>
      <CaptureForm
        tenant={{ ...tenant!, branch_id: membership.branch_id }}
        sources={pick("source", true)} outcomes={pick("outcome")} interests={pick("interest")}
      />
    </main>
  );
}
