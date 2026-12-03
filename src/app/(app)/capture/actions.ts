"use server";
import { after } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { pushVisit } from "@/lib/push";
import { isValidSaCell, normalisePhone } from "@/lib/phone";

export type Known = { name: string; surname: string; visits: number; first_seen: string; agent: string | null; own: boolean } | null;

// Is this cell number already a lead in the tenant? The identifier is (tenant, cell number): one person, one lead.
export async function checkKnown(tenantId: string, phone: string): Promise<Known> {
  if (!isValidSaCell(phone)) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("find_duplicates", { p_tenant: tenantId, p_phone: normalisePhone(phone) });
  const row = Array.isArray(data) ? data[0] : null;
  return row ? { name: row.name, surname: row.surname, visits: row.visit_count, first_seen: row.first_seen, agent: row.agent_name, own: row.own_lead } : null;
}

export type CaptureState = { ok?: boolean; repeat?: boolean; name?: string; error?: string } | null;

export async function capture(_prev: CaptureState, form: FormData): Promise<CaptureState> {
  const tenantId = String(form.get("tenant_id") ?? "");
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const phone = text("phone");
  if (!isValidSaCell(phone)) return { error: "Enter a South African cell number, like 082 123 4567." };
  if (form.get("popia_consent") !== "on") return { error: "The client must agree to the POPIA consent." };

  const payload = {
    name: text("name"), surname: text("surname"), phone: normalisePhone(phone), email: text("email"),
    interest_option_id: text("interest_option_id") || null, interest_other: text("interest_other"),
    trade_in_details: text("trade_in_details"),
    source_option_id: text("source_option_id"), source_other: text("source_other"),
    outcome_option_id: text("outcome_option_id"), outcome_other: text("outcome_other"),
    notes: text("notes"), branch_id: text("branch_id") || null,
    popia_consent: true, whatsapp_opt_in: form.get("whatsapp_opt_in") === "on",
  };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("capture_lead", { p_tenant: tenantId, p_payload: payload });
  if (error) return { error: error.message.replace(/^.*?: /, "") };
  // Hand the visit on to Zeeder Leads in the background; a failure is retried by the sweep, never shown to the rep.
  if (data?.push && data?.visit_id) after(() => pushVisit(data.visit_id).catch(() => undefined));
  return { ok: true, repeat: !!data?.is_repeat, name: payload.name };
}
