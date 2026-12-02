"use client";
import { useActionState } from "react";
import { setPassword } from "./actions";

export default function ResetPage() {
  const [state, action, pending] = useActionState(setPassword, null);
  return (
    <main className="wrap">
      <form action={action} className="card" autoComplete="off">
        <h1>Choose a new password</h1>
        <label htmlFor="password">New password</label>
        <input id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
        <label htmlFor="confirm">Repeat it</label>
        <input id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required />
        {state?.error && <div className="notice err" role="alert">{state.error}</div>}
        <button className="btn" disabled={pending}>{pending ? "Saving" : "Save password"}</button>
      </form>
    </main>
  );
}
