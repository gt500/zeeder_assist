import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMembership } from "@/lib/session";
import { applyFilters, LEAD_SELECT, parseFilters, type LeadRow } from "@/lib/leadsQuery";

export const dynamic = "force-dynamic";
const MAX_ROWS = 5000;

// A cell that starts with = - @ (or + that is not a phone number) is read as a formula by Excel. Prefix it with a quote.
function cell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=\-@\t\r]/.test(s) || (/^\+/.test(s) && !/^\+[\d ]+$/.test(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  const m = await currentMembership();
  if (!m || m.role === "agent") return new Response("Managers only", { status: 403 });
  const f = parseFilters(Object.fromEntries(req.nextUrl.searchParams));
  const supabase = await supabaseServer();

  const [{ data, error }, people] = await Promise.all([
    applyFilters(supabase.from("leads").select(LEAD_SELECT), m.tenant_id, f).order("last_visit_at", { ascending: false }).limit(MAX_ROWS),
    supabase.from("tenant_users").select("user_id, display_name").eq("tenant_id", m.tenant_id),
  ]);
  if (error) return new Response("Could not build the export", { status: 500 });
  const rows = (data ?? []) as LeadRow[];
  const agentName = new Map((people.data ?? []).map((p) => [p.user_id as string, p.display_name as string]));

  await supabase.rpc("log_export", { p_tenant: m.tenant_id, p_rows: rows.length, p_filters: f });

  const head = ["First seen", "Last visit", "Name", "Surname", "Cell", "Email", "Interested in", "Source", "Outcome", "Branch", "Rep", "Visits", "WhatsApp opt-in", "Notes"];
  const lines = [head.map(cell).join(",")];
  for (const l of rows) {
    lines.push([
      l.created_at, l.last_visit_at, l.name, l.surname, l.phone, l.email,
      l.interest?.label && l.interest.label !== "Other" ? l.interest.label : l.interest_other,
      l.lane_tag, l.outcome?.label, l.branch?.name,
      l.agent_user_id ? agentName.get(l.agent_user_id) : "Self-registered",
      l.visit_count, l.whatsapp_opt_in ? "Yes" : "No", l.notes,
    ].map(cell).join(","));
  }
  const day = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="assist-leads-${day}.csv"`, "cache-control": "no-store" },
  });
}
