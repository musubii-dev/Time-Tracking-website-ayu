"use client";

import { useActionState } from "react";
import { staffClock } from "@/app/(admin)/clock-actions";

export type MyClock = { openSince: string | null; since: string | null; today: string };

/** Staff member's own clock in the sidebar: status, hours today, and the buttons. */
export default function ClockBox({ clock }: { clock: MyClock }) {
  const [state, action, pending] = useActionState(staffClock, null);
  const isIn = clock.openSince !== null;
  return (
    <form action={action} className={`clockbox ${isIn ? "is-in" : ""}`}>
      <div className="clockbox-status">
        <span className="dot" />
        {isIn ? `Clocked in since ${clock.since}` : "Not clocked in"}
      </div>
      <div className="clockbox-today">Today {clock.today}</div>
      {isIn ? (
        <div className="clockbox-btns">
          <button className="btn ghost" name="action" value="break" disabled={pending}>
            Break
          </button>
          <button className="btn" name="action" value="out" disabled={pending}>
            Clock out
          </button>
        </div>
      ) : (
        <button className="btn" name="action" value="in" disabled={pending} style={{ width: "100%" }}>
          Clock in
        </button>
      )}
      {state && <p className={`clockbox-msg ${state.ok ? "" : "bad"}`} role="status">{state.message}</p>}
    </form>
  );
}
