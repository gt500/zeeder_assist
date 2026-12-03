"use server";
import { after } from "next/server";
import { pushVisit } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isValidSaCell, normalisePhone } from "@/lib/phone";

export type QrState = { ok?: boolean; name?: string; error?: string } | null;

// Public: a customer registers themselves from the showroom QR code. The tenant comes from the secret token in the link,
// never from the form. Same one-person-one-lead rule as the rep form (a repeat is a visit, not a new lead).
export async function register(_prev: QrState, form: FormData): Promise<QrState> {
  if (String(form.get("website") ?? "") !== "") return { ok: true }; // honeypot: bots fill the hidden field
  const text = (k: string) => String(form.get(k) ?? "").trim().slice(0, 300);
  const token = text("token");
  const phone = text("phone");
  if (!isValidSaCell(phone)) return { error: "Please enter a South African cell number, like 082 123 4567." };
  if (form.get("popia_consent") !== "on") return { error: "Please tick the consent box so we can save your details." };
  if (!text("name") || !text("surname")) return { error: "Please enter your name and surname." };

  const admin = supabaseAdmin();
  const { data: cfg } = await admin.rpc("qr_form_config", { p_token: token });
  if (!cfg || !cfg.qr_source_id) return { error: "This registration link is not active." };

  const { data: saved, error } = await admin.rpc("capture_lead_internal", {
    p_tenant: cfg.tenant_id, p_agent: null, p_method: "qr",
    p_payload: {
      name: text("name"), surname: text("surname"), phone: normalisePhone(phone), email: text("email"),
      interest_option_id: text("interest_option_id") || null, interest_other: text("interest_other"),
      source_option_id: cfg.qr_source_id, popia_consent: true, whatsapp_opt_in: form.get("whatsapp_opt_in") === "on",
    },
  });
  if (error) return { error: "Sorry, we could not save that. Please try again or ask a sales executive." };
  if (saved?.push && saved?.visit_id) after(() => pushVisit(saved.visit_id).catch(() => undefined));
  return { ok: true, name: text("name") };
}
