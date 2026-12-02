"use client";
import { useActionState, useRef } from "react";
import { addOption, type OptState } from "@/app/(app)/options/actions";

export default function AddOptionForm({ kind, placeholder }: { kind: string; placeholder: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: OptState, f: FormData) => {
    const r = await addOption(p, f);
    if (r?.ok) ref.current?.reset();
    return r;
  }, null);
  return (
    <form ref={ref} action={action} autoComplete="off">
      <input type="hidden" name="kind" value={kind} />
      <div className="optrow" style={{ borderTop: 0 }}>
        <input name="label" placeholder={placeholder} aria-label={placeholder} maxLength={80} required />
        <button className="btn" style={{ width: "auto", padding: "0 20px" }} disabled={pending}>{pending ? "Adding" : "Add"}</button>
      </div>
      {kind !== "interest" && <label className="tick"><input type="checkbox" name="requires_specify" /><span>Ask the rep to say more when this is chosen</span></label>}
      {state?.error && <div className="notice err" role="alert">{state.error}</div>}
    </form>
  );
}
