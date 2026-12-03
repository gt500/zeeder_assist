import { supabaseServer } from "@/lib/supabase/server";
import { currentMembership } from "@/lib/session";
import { dayEndExclusive, dayStart } from "@/lib/leadsQuery";

export const dynamic = "force-dynamic";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIMIT = 10000;
const SOLD = "Sale closed";

type Visit = {
  lead_id: string; agent_user_id: string | null; lane_tag: string;
  branch: { name: string } | null; outcome: { label: string } | null;
};
type Group = { key: string; visits: number; sold: number };

function group(visits: Visit[], keyOf: (v: Visit) => string): Group[] {
  const map = new Map<string, Group>();
  for (const v of visits) {
    const key = keyOf(v);
    const g = map.get(key) ?? { key, visits: 0, sold: 0 };
    g.visits += 1;
    if (v.outcome?.label === SOLD) g.sold += 1;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.visits - a.visits);
}
// Default report window: the last 30 days, counted in South African dates.
function defaultRange() {
  const sast = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
  const now = Date.now();
  return { today: sast(now), monthAgo: sast(now - 29 * 86400000) };
}
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "-");

function Table({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <div className="tablewrap">
        <table className="leads">
          <thead><tr><th>{title.replace("By ", "")}</th><th>Visits</th><th>Sold</th><th>Share sold</th></tr></thead>
          <tbody>
            {rows.map((g) => <tr key={g.key}><td>{g.key}</td><td>{g.visits}</td><td>{g.sold}</td><td>{pct(g.sold, g.visits)}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={4} className="muted">No visits in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const m = await currentMembership();
  if (!m || m.role === "agent") return <main className="wrap"><div className="card"><h1>Managers only</h1><p className="muted">Reports are for managers and admins.</p></div></main>;

  const { today, monthAgo } = defaultRange();
  const from = sp.from && DATE.test(sp.from) ? sp.from : monthAgo;
  const to = sp.to && DATE.test(sp.to) ? sp.to : today;

  const supabase = await supabaseServer();
  const [{ data, error }, people] = await Promise.all([
    supabase.from("lead_visits")
      .select("lead_id, agent_user_id, lane_tag, branch:branches(name), outcome:tenant_options!outcome_option_id(label)")
      .eq("tenant_id", m.tenant_id).gte("created_at", dayStart(from)).lt("created_at", dayEndExclusive(to)).limit(LIMIT),
    supabase.from("tenant_users").select("user_id, display_name").eq("tenant_id", m.tenant_id),
  ]);
  const visits = (data ?? []) as unknown as Visit[];
  const agentName = new Map((people.data ?? []).map((p) => [p.user_id as string, p.display_name as string]));
  const people_ = new Set(visits.map((v) => v.lead_id)).size;
  const sold = visits.filter((v) => v.outcome?.label === SOLD).length;

  return (
    <main className="wrap wide">
      <div className="card">
        <h1>Reports</h1>
        <form method="get" className="filters">
          <input type="date" name="from" defaultValue={from} aria-label="From" />
          <input type="date" name="to" defaultValue={to} aria-label="To" />
          <button className="btn" type="submit">Update</button>
        </form>
        {error && <div className="notice err">Could not load the report. Please try again.</div>}
        {visits.length >= LIMIT && <div className="notice warn">Showing the first {LIMIT} visits. Narrow the dates for exact figures.</div>}
        <div className="stats">
          <div><strong>{visits.length}</strong><span>Visits</span></div>
          <div><strong>{people_}</strong><span>People</span></div>
          <div><strong>{sold}</strong><span>Sold</span></div>
          <div><strong>{pct(sold, visits.length)}</strong><span>Share sold</span></div>
        </div>
        <p className="muted small">Every capture counts as a visit, including repeat visits by the same person. &quot;Sold&quot; means the outcome recorded at capture was &quot;{SOLD}&quot;.</p>
      </div>
      <Table title="By source" rows={group(visits, (v) => v.lane_tag)} />
      <Table title="By rep" rows={group(visits, (v) => (v.agent_user_id ? agentName.get(v.agent_user_id) ?? "Former staff" : "Self-registered (QR)"))} />
      <Table title="By branch" rows={group(visits, (v) => v.branch?.name ?? "No branch")} />
    </main>
  );
}
