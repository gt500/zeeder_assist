"use client";
import { useActionState, useState } from "react";
import { register } from "@/app/r/[token]/actions";
import type { Option } from "./CaptureForm";

export type QrCfg = { name: string; interest_label: string; privacy_policy_url: string | null; privacy_policy_version: string; whatsapp_optin_enabled: boolean; interests: Option[] };

export default function QrForm({ token, cfg }: { token: string; cfg: QrCfg }) {
  const [state, action, pending] = useActionState(register, null);
  const [interest, setInterest] = useState("");
  const freeText = !cfg.interests.some((o) => o.label !== "Unknown" && o.label !== "Other");
  const otherId = cfg.interests.find((o) => o.label === "Other")?.id ?? "";
  const needsOther = cfg.interests.find((o) => o.id === interest)?.requires_specify ?? false;

  if (state?.ok) {
    return (
      <div className="card" role="status">
        <div className="success-mark">✓</div>
        <h1>Thank you{state.name ? `, ${state.name}` : ""}</h1>
        <p className="muted">A sales executive at {cfg.name} will be with you shortly.</p>
      </div>
    );
  }
  return (
    <form action={action} className="card">
      <span className="badge">Welcome to {cfg.name}</span>
      <h1 style={{ marginTop: 12 }}>Register your visit</h1>
      <p className="muted small">Takes 20 seconds.</p>
      <input type="hidden" name="token" value={token} />
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="grid2">
        <div><label htmlFor="name">First name</label><input id="name" name="name" type="text" required autoComplete="given-name" /></div>
        <div><label htmlFor="surname">Surname</label><input id="surname" name="surname" type="text" required autoComplete="family-name" /></div>
        <div><label htmlFor="phone">Cell number</label><input id="phone" name="phone" type="tel" inputMode="tel" placeholder="082 123 4567 or +1 555 123 4567" required autoComplete="tel" /></div>
        <div><label htmlFor="email">Email (optional)</label><input id="email" name="email" type="email" inputMode="email" autoComplete="email" /></div>
        {freeText ? (
          <div className="full">
            <input type="hidden" name="interest_option_id" value={otherId} />
            <label htmlFor="interest_other">{cfg.interest_label}</label>
            <input id="interest_other" name="interest_other" type="text" placeholder="Type the model or product" />
          </div>
        ) : (
          <>
            <div className="full">
              <label htmlFor="interest_option_id">{cfg.interest_label}</label>
              <select id="interest_option_id" name="interest_option_id" value={interest} onChange={(e) => setInterest(e.target.value)}>
                <option value="">Not sure yet</option>
                {cfg.interests.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
            {needsOther && <div className="full"><label htmlFor="interest_other">Please specify</label><input id="interest_other" name="interest_other" type="text" /></div>}
          </>
        )}
      </div>
      <label className="tick">
        <input type="checkbox" name="popia_consent" required />
        <span>I agree that {cfg.name} may store my details and contact me about my enquiry.{" "}
          {cfg.privacy_policy_url ? <a href={cfg.privacy_policy_url} target="_blank" rel="noreferrer">Privacy policy</a> : "Privacy policy on request"} ({cfg.privacy_policy_version}).</span>
      </label>
      {cfg.whatsapp_optin_enabled && (
        <label className="tick"><input type="checkbox" name="whatsapp_opt_in" /><span>Yes, WhatsApp me about my enquiry.</span></label>
      )}
      {state?.error && <div className="notice err" role="alert">{state.error}</div>}
      <button className="btn" disabled={pending}>{pending ? "Saving" : "Register"}</button>
    </form>
  );
}
