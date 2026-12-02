import QRCode from "qrcode";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMembership } from "@/lib/session";

export const dynamic = "force-dynamic";

// Managers print or display this at the showroom. The token in the link is the tenant's secret; rotating it breaks old posters.
export default async function QrPage() {
  const supabase = await supabaseServer();
  const m = await currentMembership();
  if (!m || m.role === "agent") return <main className="wrap"><div className="card"><h1>Managers only</h1><p className="muted">Ask your manager for the showroom QR code.</p></div></main>;
  const { data: t } = await supabase.from("tenants").select("name, qr_token, qr_enabled").eq("id", m.tenant_id).single();
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL || `https://${h.get("host")}`;
  const url = `${base}/r/${t!.qr_token}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <main className="wrap">
      <div className="card">
        <h1>Showroom QR</h1>
        <p className="muted">Customers scan this to register themselves. They land in the lead list tagged <strong>QR - Self-registered</strong>.</p>
        <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="small muted" style={{ wordBreak: "break-all" }}>{url}</p>
        {!t!.qr_enabled && <div className="notice warn">Self-registration is switched off for this dealership.</div>}
      </div>
    </main>
  );
}
