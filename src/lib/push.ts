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
  tenant: { id: string; name: string; slug: string; ovg_tenant_id: string | null; push_enabled: boolean };
  source: Opt; outcome: Opt; branch: { name: string } | null;
};

const SELECT =
  "id, created_at, agent_user_id, capture_method, push_attempts, notes, tenant_id, " +
  "lead:leads!lead_id(id, name, surname, phone_e164, email, notes, visit_count, whatsapp_opt_in, whatsapp_opt_in_at, popia_consent_at, privacy_policy_version, interest_other, interest:tenant_options!interest_option_id(label)), " +
  "tenant:tenants!tenant_id(id, name, slug, ovg_tenant_id, push_enabled), " +
  "source:tenant_options!source_option_id(label), outcome:tenant_options!outcome_option_id(label), branch:branches(name)";

export const pushConfigured = () => !!process.env.OVG_BASE_URL && !!process.env.ASSIST_WEBHOOK_SECRET;

export async function pushVisit(visitId: string): Promise<"sent" | "failed" | "pending" | "skipped"> {
  const db = supabaseAdmin();
  const { data } = await db.from("lead_visits").select(SELECT).eq("id", visitId).maybeSingle();
  const v = data as unknown as (VisitRow & { notes: string | null }) | null;
  if (!v || !v.tenant.push_enabled) return "skipped";
  if (!pushConfigured()) return "pending";

  let rep: string | null = null;
  if (v.agent_user_id) {
    const { data: tu } = await db.from("tenant_users").select("display_name").eq("tenant_id", v.tenant.id).eq("user_id", v.agent_user_id).maybeSingle();
    rep = tu?.display_name ?? null;
  }
  const l = v.lead;
  const interest = l.interest?.label && !["Other", "Unknown"].includes(l.interest.label) ? l.interest.label : l.interest_other ?? l.interest?.label ?? "";
  const body = {
    // The OVG Web tenant is found automatically: once linked we send its id, until then OVG matches our slug / name.
    tenant: v.tenant.ovg_tenant_id ?? "", tenant_slug: v.tenant.slug, tenant_name: v.tenant.name,
    // One stable id per person per dealership: a known person is never introduced to the downstream system twice.
    intake_id: `assist_${v.tenant.id}_${l.phone_e164.replace(/\D/g, "")}`,
    visit_id: v.id, visit_count: l.visit_count, is_repeat: l.visit_count > 1,
    name: l.name, surname: l.surname, phone: l.phone_e164, email: l.email ?? "",
    interest, source: v.source?.label ?? "", outcome: v.outcome?.label ?? "", branch: v.branch?.name ?? "", rep,
    notes: v.notes ?? l.notes ?? "", capture_method: v.capture_method,
    whatsapp_opt_in: l.whatsapp_opt_in, consent_at: l.whatsapp_opt_in_at ?? l.popia_consent_at,
    privacy_policy_version: l.privacy_policy_version, visited_at: v.created_at,
  };

  let status: "sent" | "failed" | "unlinked" = "failed";
  let error: string | null = null;
  let linkedId: string | null = null;
  try {
    const res = await fetch(`${process.env.OVG_BASE_URL!.replace(/\/$/, "")}/api/webhooks/assist-lead`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": process.env.ASSIST_WEBHOOK_SECRET! },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (res.ok) {
      status = "sent";
      let engage: string | null = null;
      try {
        const j = JSON.parse(text) as { tenant?: string; engage?: string };
        linkedId = j.tenant ?? null;
        engage = j.engage ?? null;
      } catch { /* body is informational */ }
      // OVG Web saved the lead but could not hand it to Engage. OVG does not cache that outcome, so sending the same
      // visit again retries the Engage hand-off (it never creates a second lead). Keep it in the retry sweep.
      if (engage === "failed") { status = "failed"; error = "Saved in OVG Web, but the hand-off to Engage failed; will retry"; }
    } else if (res.status === 404 && text.includes("tenant_not_linked")) {
      status = "unlinked";   // no OVG Web tenant for this dealership (yet): not a failure
      error = "No OVG Web tenant matches this dealership's name";
    } else error = `OVG ${res.status}: ${text.slice(0, 160)}`;
  } catch (e) {
    error = `network: ${e instanceof Error ? e.message : "error"}`.slice(0, 200);
  }

  const now = new Date().toISOString();
  await db.from("lead_visits").update({
    push_status: status, push_error: error, push_last_attempt_at: now,
    push_attempts: status === "unlinked" ? v.push_attempts : v.push_attempts + 1, pushed_at: status === "sent" ? now : null,
  }).eq("id", v.id);
  await db.from("leads").update({ push_status: status, push_error: error }).eq("id", l.id);

  // Remember the link OVG Web resolved, and release anything that was waiting for it.
  if (linkedId && linkedId !== v.tenant.ovg_tenant_id) {
    await db.from("tenants").update({ ovg_tenant_id: linkedId }).eq("id", v.tenant.id);
    await db.from("lead_visits").update({ push_status: "pending" }).eq("tenant_id", v.tenant.id).eq("push_status", "unlinked");
    await db.from("leads").update({ push_status: "pending", push_error: null }).eq("tenant_id", v.tenant.id).eq("push_status", "unlinked");
  }
  return status === "unlinked" ? "pending" : status;
}

// Retry sweep: pending or failed visits (fewer than MAX_ATTEMPTS tries), plus unlinked ones not tried for 6 hours
// (the dealership may have been added to OVG Web since), oldest first.
export async function pushPending(limit = 25) {
  if (!pushConfigured()) return { skipped: "not configured", sent: 0, failed: 0 };
  const db = supabaseAdmin();
  const { data } = await db.from("lead_visits").select("id").in("push_status", ["pending", "failed"])
    .lt("push_attempts", MAX_ATTEMPTS).order("created_at").limit(limit);
  const cutoff = new Date(Date.now() - 6 * 3600_000).toISOString();
  const { data: waiting } = await db.from("lead_visits").select("id").eq("push_status", "unlinked")
    .or(`push_last_attempt_at.is.null,push_last_attempt_at.lt.${cutoff}`).order("created_at").limit(limit);
  let sent = 0, failed = 0;
  for (const r of [...(data ?? []), ...(waiting ?? [])]) {
    if ((await pushVisit(r.id)) === "sent") sent++; else failed++;
  }
  return { sent, failed };
}
