import Logo from "@/components/Logo";
import QrForm, { type QrCfg } from "@/components/QrForm";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function RegisterPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await supabaseAdmin().rpc("qr_form_config", { p_token: token });
  if (!data) return <main className="wrap"><div className="card"><h1>Link not active</h1><p className="muted">Please ask a sales executive to help you.</p></div></main>;
  const cfg: QrCfg = { name: data.name, interest_label: data.interest_label, privacy_policy_url: data.privacy_policy_url, privacy_policy_version: data.privacy_policy_version, whatsapp_optin_enabled: data.whatsapp_optin_enabled, interests: data.interests };
  return (
    <main className="wrap">
      <div style={{ margin: "20px 0" }}><Logo href={`/r/${token}`} /></div>
      <QrForm token={token} cfg={cfg} />
    </main>
  );
}
