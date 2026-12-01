"use client";
import { useActionState } from "react";
import Logo from "@/components/Logo";
import { signIn } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <main className="wrap">
      <div style={{ margin: "32px 0 24px" }}><Logo href="/login" /></div>
      <form action={action} className="card">
        <h1>Sign in</h1>
        <p className="muted small">Your manager gave you a login.</p>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" inputMode="email" required />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {state?.error && <div className="notice err" role="alert">{state.error}</div>}
        <button className="btn" disabled={pending}>{pending ? "Signing in" : "Sign in"}</button>
        <a className="authlink" href="/login/forgot">Forgot password?</a>
      </form>
    </main>
  );
}
