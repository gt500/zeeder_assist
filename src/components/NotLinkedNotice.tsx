"use client";
import { useState, useSyncExternalStore } from "react";

// Shown to a dealership's admins and managers while their captured leads are waiting because the dealership does not
// exist in Zeeder Leads (OVG Web) yet. Dismissal lasts for the browser session.
export default function NotLinkedNotice({ tenantId, tenantName, waiting }: { tenantId: string; tenantName: string; waiting: number }) {
  const key = `notlinked:${tenantId}`;
  const [closed, setClosed] = useState(false);
  // Server render and first paint stay hidden; the browser then shows it unless already dismissed this session.
  const dismissed = useSyncExternalStore(
    () => () => {},
    () => { try { return sessionStorage.getItem(key) === "1"; } catch { return false; } },
    () => true,
  );
  if (dismissed || closed) return null;
  const close = () => { try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } setClosed(true); };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="nl-title"
         style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }}>
      <div style={{ background: "#fff", color: "#111", maxWidth: 440, borderRadius: 12, padding: 24, boxShadow: "0 10px 40px rgba(0,0,0,.3)" }}>
        <h2 id="nl-title" style={{ margin: "0 0 8px", fontSize: 18 }}>Create {tenantName} in Zeeder Leads first</h2>
        <p style={{ margin: "0 0 12px", lineHeight: 1.5 }}>
          {tenantName} is not set up as a client in Zeeder Leads yet, so captured leads cannot be passed on.
          {waiting > 0 && <> {waiting} {waiting === 1 ? "lead is" : "leads are"} waiting.</>}
        </p>
        <p style={{ margin: "0 0 16px", lineHeight: 1.5 }}>
          Nothing is lost: leads are saved here and are sent on automatically as soon as a client with the same name exists in Zeeder Leads.
        </p>
        <button type="button" onClick={close} style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "#111", color: "#fff", cursor: "pointer" }}>Got it</button>
      </div>
    </div>
  );
}
