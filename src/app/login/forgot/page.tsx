"use client";
import { useActionState } from "react";
import Logo from "@/components/Logo";
import { requestReset } from "./actions";

export default function ForgotPage() {
  const [state, action, pending] = useActionState(requestReset, null);
  return (
    <main className="wrap">
      <div style={{ margin: "32px 0 24px" }}><Logo href="/login" /></div>
      <form action={action} className="card">
        <h1>Forgot password</h1>
        <p className="muted small">Enter your email. If it has a login, we send a link to choose a new password.</p>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" inputMode="email" required />
        {state?.error && <div className="notice err" role="alert">{state.error}</div>}
        {state?.sent && <div className="notice ok" role="status">If that email has a login, a reset link is on its way.</div>}
        <button className="btn" disabled={pending}>{pending ? "Sending" : "Send reset link"}</button>
        <a className="authlink" href="/login">Back to sign in</a>
      </form>
    </main>
  );
}
