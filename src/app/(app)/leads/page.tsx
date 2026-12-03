import { supabaseServer } from "@/lib/supabase/server";
import { currentMembership } from "@/lib/session";
import { applyFilters, LEAD_SELECT, parseFilters, type LeadRow } from "@/lib/leadsQuery";

export const dynamic = "force-dynamic";
const PAGE = 50;
const fmt = (iso: string) => new Date(iso).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" });

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const m = await currentMembership();
  if (!m) return <main className="wrap"><div className="card"><h1>No access</h1></div></main>;
  const isManager = m.role !== "agent";
  const f = parseFilters(sp);
  const page = Math.max(1, parseInt(String(Array.isArray(sp.page) ? sp.page[0] : sp.page ?? "1"), 10) || 1);
  const supabase = await supabaseServer();

  const [opts, branches, people] = await Promise.all([
    supabase.from("tenant_options").select("id, kind, label").eq("tenant_id", m.tenant_id).in("kind", ["source", "outcome"]).order("sort"),
    supabase.from("branches").select("id, name").eq("tenant_id", m.tenant_id).order("name"),
    supabase.from("tenant_users").select("user_id, display_name").eq("tenant_id", m.tenant_id),
  ]);
  const sources = (opts.data ?? []).filter((o) => o.kind === "source");
  const outcomes = (opts.data ?? []).filter((o) => o.kind === "outcome");
  const agentName = new Map((people.data ?? []).map((p) => [p.user_id as string, p.display_name as string]));

  const { data, count, error } = await applyFilters(
    supabase.from("leads").select(LEAD_SELECT, { count: "exact" }), m.tenant_id, f,
  ).order("last_visit_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const rows = (data ?? []) as LeadRow[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <main className="wrap wide">
      <div className="card">
        <h1>{isManager ? "Leads" : "My leads"}</h1>
        <form method="get" className="filters">
          <input type="text" name="q" defaultValue={f.q} placeholder="Name, cell or email" aria-label="Search" />
          <select name="source" defaultValue={f.source} aria-label="Source">
            <option value="">All sources</option>
            {sources.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <select name="outcome" defaultValue={f.outcome} aria-label="Outcome">
            <option value="">All outcomes</option>
            {outcomes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {(branches.data ?? []).length > 1 && (
            <select name="branch" defaultValue={f.branch} aria-label="Branch">
              <option value="">All branches</option>
              {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <input type="date" name="from" defaultValue={f.from} aria-label="From" />
          <input type="date" name="to" defaultValue={f.to} aria-label="To" />
          <button className="btn" type="submit">Filter</button>
          <a className="btn ghost" href="/leads">Clear</a>
          {isManager && <a className="btn ghost" href={`/leads/export?${qs({})}`}>Download CSV</a>}
        </form>
        {error && <div className="notice err">Could not load leads. Please try again.</div>}
        <p className="muted small">{total} {total === 1 ? "lead" : "leads"}. Repeat visits update the same person rather than adding a new row.</p>
        <div className="tablewrap">
          <table className="leads">
            <thead><tr><th>Last visit</th><th>Name</th><th>Cell</th><th>Interested in</th><th>Source</th><th>Outcome</th><th>Branch</th><th>Rep</th><th>Visits</th><th>WhatsApp</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{fmt(l.last_visit_at)}</td>
                  <td>{l.name} {l.surname}</td>
                  <td>{l.phone}</td>
                  <td>{l.interest?.label && l.interest.label !== "Other" ? l.interest.label : l.interest_other ?? "-"}</td>
                  <td>{l.lane_tag}</td>
                  <td>{l.outcome?.label ?? "-"}</td>
                  <td>{l.branch?.name ?? "-"}</td>
                  <td>{l.agent_user_id ? agentName.get(l.agent_user_id) ?? "-" : "Self-registered"}</td>
                  <td>{l.visit_count}</td>
                  <td>{l.whatsapp_opt_in ? "Yes" : "No"}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={10} className="muted">No leads match.</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <p className="pager">
            {page > 1 && <a href={`/leads?${qs({ page: String(page - 1) })}`}>Previous</a>}
            <span className="muted">Page {page} of {pages}</span>
            {page < pages && <a href={`/leads?${qs({ page: String(page + 1) })}`}>Next</a>}
          </p>
        )}
      </div>
    </main>
  );
}
