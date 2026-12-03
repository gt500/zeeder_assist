// Shared by the leads page and the CSV export so both apply exactly the same filters.
export type LeadFilters = { q: string; source: string; outcome: string; branch: string; from: string; to: string };

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const id = (k: string) => (UUID.test(one(sp[k])) ? one(sp[k]) : "");
  const date = (k: string) => (DATE.test(one(sp[k])) ? one(sp[k]) : "");
  // Strip characters that have a meaning inside a PostgREST filter expression.
  const q = one(sp.q).replace(/[,()%*\\]/g, " ").trim().slice(0, 60);
  return { q, source: id("source"), outcome: id("outcome"), branch: id("branch"), from: date("from"), to: date("to") };
}

export const LEAD_SELECT =
  "id, name, surname, phone, email, created_at, capture_method, lane_tag, visit_count, last_visit_at, whatsapp_opt_in, push_status, agent_user_id, interest_other, notes, " +
  "interest:tenant_options!interest_option_id(label), source:tenant_options!source_option_id(label), outcome:tenant_options!outcome_option_id(label), branch:branches(name)";

export type LeadRow = {
  id: string; name: string; surname: string; phone: string; email: string | null; created_at: string; capture_method: string;
  lane_tag: string; visit_count: number; last_visit_at: string; whatsapp_opt_in: boolean; push_status: string;
  agent_user_id: string | null; interest_other: string | null; notes: string | null;
  interest: { label: string } | null; source: { label: string } | null; outcome: { label: string } | null; branch: { name: string } | null;
};

// South Africa is UTC+2 all year, so a "day" in the filters is a SAST day.
export const dayStart = (d: string) => `${d}T00:00:00+02:00`;
export const dayEndExclusive = (d: string) => {
  const next = new Date(`${d}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return `${next.toISOString().slice(0, 10)}T00:00:00+02:00`;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export function applyFilters(query: any, tenantId: string, f: LeadFilters) {
  query = query.eq("tenant_id", tenantId);
  if (f.source) query = query.eq("source_option_id", f.source);
  if (f.outcome) query = query.eq("outcome_option_id", f.outcome);
  if (f.branch) query = query.eq("branch_id", f.branch);
  if (f.from) query = query.gte("last_visit_at", dayStart(f.from));
  if (f.to) query = query.lt("last_visit_at", dayEndExclusive(f.to));
  if (f.q) query = query.or(`name.ilike.%${f.q}%,surname.ilike.%${f.q}%,phone.ilike.%${f.q}%,email.ilike.%${f.q}%`);
  return query;
}
