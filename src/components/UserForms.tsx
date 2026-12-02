"use client";
import { useActionState } from "react";
import { addUser, resetPassword, type UserState } from "@/app/(app)/users/actions";

function Credentials({ s }: { s: UserState }) {
  if (!s) return null;
  if (s.error) return <div className="notice err" role="alert">{s.error}</div>;
  return (
    <div className="notice ok" role="status">
      Share these once. The person can change the password with Forgot password.
      <div style={{ marginTop: 8 }}><strong>{s.email}</strong><br /><code>{s.password}</code></div>
    </div>
  );
}

export function AddUserForm({ branches }: { branches: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(addUser, null);
  return (
    <form action={action} className="card" autoComplete="off">
      <h2>Add a user</h2>
      <div className="grid2">
        <div><label htmlFor="display_name">Name</label><input id="display_name" name="display_name" required /></div>
        <div><label htmlFor="email">Email (their username)</label><input id="email" name="email" type="email" required /></div>
        <div><label htmlFor="role">Role</label>
          <select id="role" name="role" defaultValue="agent"><option value="agent">Agent (own leads)</option><option value="manager">Manager (all leads, QR)</option><option value="admin">Admin (plus users)</option></select></div>
        <div><label htmlFor="branch_id">Branch</label>
          <select id="branch_id" name="branch_id" defaultValue=""><option value="">None</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="full"><label htmlFor="password">Password (leave blank to generate one)</label><input id="password" name="password" type="text" minLength={8} autoComplete="off" /></div>
      </div>
      <Credentials s={state} />
      <button className="btn" disabled={pending}>{pending ? "Adding" : "Add user"}</button>
    </form>
  );
}

export function ResetButton({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(resetPassword, null);
  return (
    <form action={action} style={{ display: "inline" }}>
      <input type="hidden" name="user_id" value={userId} />
      <button className="linkbtn" disabled={pending}>{pending ? "Resetting" : "Reset password"}</button>
      <Credentials s={state} />
    </form>
  );
}
