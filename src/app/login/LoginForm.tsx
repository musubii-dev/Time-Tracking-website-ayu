"use client";

import { useActionState } from "react";
import { login } from "./actions";

export default function LoginForm({ next }: { next: string }) {
  const [error, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="card login-card">
      <div className="brand" style={{ padding: 0 }}>
        <span className="brand-mark">◆</span> Purchase Dashboard
      </div>
      <p className="subtitle" style={{ margin: 0 }}>
        Sign in as admin to see purchases and timesheets.
      </p>
      <input type="hidden" name="next" value={next} />
      <label className="field">
        Admin password
        <input className="input" type="password" name="password" autoComplete="current-password" required autoFocus />
      </label>
      {error && <div className="notice error" style={{ margin: 0 }}>{error}</div>}
      <button className="btn" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
