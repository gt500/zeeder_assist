import { currentMembership } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import AddOptionForm from "@/components/AddOptionForm";
import { setOptionActive } from "./actions";

export const dynamic = "force-dynamic";

const LISTS = [
  { kind: "interest", title: "Models and products", hint: "What the customer is interested in", placeholder: "e.g. X55" },
  { kind: "source", title: "How they came in", hint: "Walk-in, event and so on", placeholder: "e.g. Referral" },
  { kind: "outcome", title: "Outcomes", hint: "What happened on the visit", placeholder: "e.g. Finance application" },
];

export default async function OptionsPage() {
  const me = await currentMembership();
  if (!me || me.role !== "admin") return <main className="wrap"><div className="card"><h1>Admins only</h1><p className="muted">Ask your admin to change these lists.</p></div></main>;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("tenant_options").select("id, kind, label, active, lane_tag, sort").eq("tenant_id", me.tenant_id).order("sort").order("label");
  return (
    <main className="wrap">
      <p className="muted small">Changes apply straight away on the capture form and the QR page.</p>
      {LISTS.map((l) => (
        <div className="card" key={l.kind}>
          <h2>{l.title}</h2>
          <p className="muted small">{l.hint}</p>
          {(data ?? []).filter((o) => o.kind === l.kind).map((o) => (
            <div key={o.id} className={`optrow${o.active ? "" : " off"}`}>
              <span>{o.label}{!o.active && " (hidden)"}</span>
              {o.lane_tag !== "QR - Self-registered" && (
                <form action={setOptionActive}>
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="active" value={o.active ? "false" : "true"} />
                  <button className="linkbtn">{o.active ? "Hide" : "Show"}</button>
                </form>
              )}
            </div>
          ))}
          <AddOptionForm kind={l.kind} placeholder={l.placeholder} />
        </div>
      ))}
    </main>
  );
}
