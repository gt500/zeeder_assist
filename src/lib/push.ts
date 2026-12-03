import { supabaseAdmin } from "@/lib/supabase/admin";

// Hands a captured visit on to Zeeder Leads (OVG Web), which stores it and, when the person ticked the WhatsApp
// opt-in, passes it to Zeeder Engage. Server only.
//   OVG_BASE_URL            e.g. https://ovgweb.onrender.com  (no trailing slash)
//   ASSIST_WEBHOOK_SECRET   shared secret, sent as X-Webhook-Secret
// While either is unset visits stay "pending" (nothing is lost); they go out once the variables are set.
const MAX_ATTEMPTS = 8;
const TIMEOUT_MS = 8000;

type Opt = { label: string } | null;
type VisitRow = {
  id: string; created_at: string; agent_user_id: string | null; capture_method: string; push_attempts: number;
  lead: {
    id: string; name: string; surname: string; phone_e164: string; email: string | null; notes: string | null; visit_count: number;
    whatsapp_opt_in: boolean; whatsapp_opt_in_at: string | null; popia_consent_at: string; privacy_policy_version: string;
    interest_other: string | null; interest: Opt;
  };
  tenant: { id: string; ovg_tenant_id: string | null; push_enabled: boolean };
  source: Opt; outcome: Opt; branch: { name: string } | null;
};

const SELECT =
  "id, created_at, agent_user_id, capture_method, push_attempts, notes, tenant_id, " +
  "lead:leads!lead_id(id, name, surname, phone_e164, email, notes, visit_count, whatsapp_opt_in, whatsapp_opt_in_at, popia_consent_at, privacy_policy_version, interest_other, interest:tenant_options!interest_option_id(label)), " +
  "tenant:tenants!tenant_id(id, ovg_tenant_id, push_enabled), " +
  "source:tenant_options!source_option_id(label), outcome:tenant_options!outcome_option_id(label), branch:branches(name)";

export const pushConfigured = () => !!process.env.OVG_BASE_URL && !!process.env.ASSIST_WEBHOOK_SECRET;

export async function pushVisit(visitId: string): Promise<"sent" | "failed" | "pending" | "skipped"> {
  const db = supabaseAdmin();
  const { data } = await db.from("lead_visits").select(SELECT).eq("id", visitId).maybeSingle();
  const v = data as unknown as (VisitRow & { notes: string | null }) | null;
  if (!v || !v.tenant.push_enabled || !v.tenant.ovg_tenant_id) return "skipped";
  if (!pushConfigured()) return "pending";

  let rep: string | null = null;
  if (v.agent_user_id) {
    const { data: tu } = await db.from("tenant_users").select("display_name").eq("tenant_id", v.tenant.id).eq("user_id", v.agent_user_id).maybeSingle();
    rep = tu?.display_name ?? null;
  }
  const l = v.lead;
  const interest = l.interest?.label && !["Other", "Unknown"].includes(l.interest.label) ? l.interest.label : l.interest_other ?? l.interest?.label ?? "";
  const body = {
    tenant: v.tenant.ovg_tenant_id,
    // One stable id per person per dealership: a known person is never introduced to the downstream system twice.
    intake_id: `assist_${v.tenant.id}_${l.phone_e164.replace(/\D/g, "")}`,
    visit_id: v.id, visit_count: l.visit_count, is_repeat: l.visit_count > 1,
    name: l.name, surname: l.surname, phone: l.phone_e164, email: l.email ?? "",
    interest, source: v.source?.label ?? "", outcome: v.outcome?.label ?? "", branch: v.branch?.name ?? "", rep,
    notes: v.notes ?? l.notes ?? "", capture_method: v.capture_method,
    whatsapp_opt_in: l.whatsapp_opt_in, consent_at: l.whatsapp_opt_in_at ?? l.popia_consent_at,
    privacy_policy_version: l.privacy_policy_version, visited_at: v.created_at,
  };

  let status: "sent" | "failed" = "failed";
  let error: string | null = null;
  try {
    const res = await fetch(`${process.env.OVG_BASE_URL!.replace(/\/$/, "")}/api/webhooks/assist-lead`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": process.env.ASSIST_WEBHOOK_SECRET! },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) status = "sent";
    else error = `OVG ${res.status}: ${(await res.text()).slice(0, 160)}`;
  } catch (e) {
    error = `network: ${e instanceof Error ? e.message : "error"}`.slice(0, 200);
  }

  await db.from("lead_visits").update({
    push_status: status, push_error: error, push_attempts: v.push_attempts + 1, pushed_at: status === "sent" ? new Date().toISOString() : null,
  }).eq("id", v.id);
  await db.from("leads").update({ push_status: status, push_error: error }).eq("id", l.id);
  return status;
}

// Retry sweep: anything still pending or failed (fewer than MAX_ATTEMPTS tries), oldest first.
export async function pushPending(limit = 25) {
  if (!pushConfigured()) return { skipped: "not configured", sent: 0, failed: 0 };
  const db = supabaseAdmin();
  const { data } = await db.from("lead_visits").select("id").in("push_status", ["pending", "failed"])
    .lt("push_attempts", MAX_ATTEMPTS).order("created_at").limit(limit);
  let sent = 0, failed = 0;
  for (const r of data ?? []) {
    if ((await pushVisit(r.id)) === "sent") sent++; else failed++;
  }
  return { sent, failed };
}
