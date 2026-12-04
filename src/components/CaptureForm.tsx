"use client";
import { useActionState, useState } from "react";
import { capture, checkKnown, type Known } from "@/app/(app)/capture/actions";

export type Option = { id: string; label: string; requires_specify: boolean };
export type TenantCfg = {
  id: string; name: string; interest_label: string; show_trade_in: boolean; whatsapp_optin_enabled: boolean;
  privacy_policy_url: string | null; privacy_policy_version: string; branch_id: string | null;
};

export default function CaptureForm({ tenant, sources, outcomes, interests }: { tenant: TenantCfg; sources: Option[]; outcomes: Option[]; interests: Option[] }) {
  const [state, action, pending] = useActionState(capture, null);
  const [source, setSource] = useState("");
  const [outcome, setOutcome] = useState("");
  const [interest, setInterest] = useState("");
  const [known, setKnown] = useState<Known>(null);
  // No real choices configured (only Unknown/Other): the rep types what the client wants instead.
  const freeText = !interests.some((o) => o.label !== "Unknown" && o.label !== "Other");
  const otherId = interests.find((o) => o.label === "Other")?.id ?? "";
  const needs = (list: Option[], id: string) => list.find((o) => o.id === id)?.requires_specify ?? false;

  if (state?.ok) {
    return (
      <div className="card" role="status">
        <div className="success-mark">✓</div>
        <h1>{state.repeat ? "Visit added" : "Lead saved"}</h1>
        <p className="muted">{state.name}{state.repeat ? " was already a lead. Their details are updated and this visit is logged." : " is in the list and tagged as a manual lead."}</p>
        <a className="btn" style={{ display: "block", textAlign: "center", lineHeight: "56px", textDecoration: "none" }} href="/capture">Capture another</a>
      </div>
    );
  }

  return (
    <form action={action} className="card" autoComplete="off">
      <h1>Capture a lead</h1>
      <p className="muted small">Under a minute. Fields marked <span style={{ color: "var(--gold)" }}>*</span> are required.</p>
      <input type="hidden" name="tenant_id" value={tenant.id} />
      <input type="hidden" name="branch_id" value={tenant.branch_id ?? ""} />

      <div className="grid2">
        <div><label htmlFor="name">First name <span className="req">*</span></label>
          <input id="name" name="name" type="text" required autoComplete="off" /></div>
        <div><label htmlFor="surname">Surname <span className="req">*</span></label>
          <input id="surname" name="surname" type="text" required autoComplete="off" /></div>
        <div><label htmlFor="phone">Cell number <span className="req">*</span></label>
          <input id="phone" name="phone" type="tel" inputMode="tel" placeholder="082 123 4567 or +1 555 123 4567" required
            onBlur={async (e) => setKnown(await checkKnown(tenant.id, e.target.value))} /></div>
        <div><label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" inputMode="email" autoComplete="off" /></div>
        {known && (
          <div className="notice warn full" role="status">
            <strong>{known.name} {known.surname}</strong> is already a lead ({known.visits} visit{known.visits === 1 ? "" : "s"}{known.agent ? `, with ${known.agent}` : ""}).
            Saving adds this visit to the same lead, so nothing restarts.
          </div>
        )}
      </div>

      {freeText ? (
        <>
          <input type="hidden" name="interest_option_id" value={otherId} />
          <label htmlFor="interest_other">{tenant.interest_label} <span className="req">*</span></label>
          <input id="interest_other" name="interest_other" type="text" required placeholder="Type the model or product" />
        </>
      ) : (
        <>
          <label htmlFor="interest_option_id">{tenant.interest_label} <span className="req">*</span></label>
          <select id="interest_option_id" name="interest_option_id" required value={interest} onChange={(e) => setInterest(e.target.value)}>
            <option value="" disabled>Select</option>
            {interests.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {needs(interests, interest) && (<><label htmlFor="interest_other">Please specify <span className="req">*</span></label><input id="interest_other" name="interest_other" type="text" required /></>)}
        </>
      )}

      {tenant.show_trade_in && (<><label htmlFor="trade_in_details">Trade-in details</label>
        <textarea id="trade_in_details" name="trade_in_details" placeholder="Year, make, model, mileage, condition" /></>)}

      <label>How did they come in? <span className="req">*</span></label>
      <div className="choices">
        {sources.map((o) => (
          <div className="choice" key={o.id}>
            <input type="radio" name="source_option_id" value={o.id} required onChange={() => setSource(o.id)} />
            <span>{o.label}</span>
          </div>
        ))}
      </div>
      {needs(sources, source) && (<><label htmlFor="source_other">Please specify <span className="req">*</span></label><input id="source_other" name="source_other" type="text" required /></>)}

      <label htmlFor="outcome_option_id">Outcome <span className="req">*</span></label>
      <select id="outcome_option_id" name="outcome_option_id" required value={outcome} onChange={(e) => setOutcome(e.target.value)}>
        <option value="" disabled>Select</option>
        {outcomes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {needs(outcomes, outcome) && (<><label htmlFor="outcome_other">Please specify <span className="req">*</span></label><input id="outcome_other" name="outcome_other" type="text" required /></>)}

      <label htmlFor="notes">Notes</label>
      <textarea id="notes" name="notes" />

      <label className="tick">
        <input type="checkbox" name="popia_consent" required />
        <span>The client agrees that {tenant.name} may store their details and contact them about their enquiry.{" "}
          {tenant.privacy_policy_url ? <a href={tenant.privacy_policy_url} target="_blank" rel="noreferrer">Privacy policy</a> : "Privacy policy on request"} ({tenant.privacy_policy_version}). <span className="req" style={{ color: "var(--gold)" }}>*</span></span>
      </label>
      {tenant.whatsapp_optin_enabled && (
        <label className="tick">
          <input type="checkbox" name="whatsapp_opt_in" />
          <span>The client is happy to be contacted on WhatsApp.</span>
        </label>
      )}

      {state?.error && <div className="notice err" role="alert">{state.error}</div>}
      <button className="btn" disabled={pending}>{pending ? "Saving" : "Save lead"}</button>
    </form>
  );
}
