"use client";

import { startTransition, useActionState, useState } from "react";
import { login } from "./actions";
import Logo from "@/components/Logo";

export default function LoginForm({ next, staff }: { next: string; staff: { id: number; name: string }[] }) {
  const [error, action, pending] = useActionState(login, null);
  const [mode, setMode] = useState<"staff" | "admin">("staff");
  const [employeeId, setEmployeeId] = useState("");
  return (
    <form
      className="card login-card"
      // Submitted by hand, not via action={}: React resets an action form, which would clear the chosen name after a wrong PIN.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <div className="brand" style={{ padding: 0 }}>
        <Logo /> Purchase Hub
      </div>
      <nav className="view-tabs" aria-label="Sign in as">
        <button type="button" aria-current={mode === "staff" ? "page" : undefined} onClick={() => setMode("staff")}>
          Staff
        </button>
        <button type="button" aria-current={mode === "admin" ? "page" : undefined} onClick={() => setMode("admin")}>
          Admin
        </button>
      </nav>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="mode" value={mode} />
      {mode === "staff" ? (
        <>
          <p className="subtitle" style={{ margin: 0 }}>
            Use your name and the PIN you use on the time clock. Your filters are saved to you.
          </p>
          <label className="field">
            Name
            <select
              className="input"
              name="employeeId"
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="" disabled>
                Choose…
              </option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            PIN
            <input
              className="input"
              type="password"
              name="pin"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              autoComplete="current-password"
              required
            />
          </label>
        </>
      ) : (
        <>
          <p className="subtitle" style={{ margin: 0 }}>
            The admin password also opens Staff, Timesheets and Absences.
          </p>
          <label className="field">
            Admin password
            <input className="input" type="password" name="password" autoComplete="current-password" required />
          </label>
        </>
      )}
      {error && (
        <div className="notice error" style={{ margin: 0 }} role="alert">
          {error}
        </div>
      )}
      <button className="btn" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
