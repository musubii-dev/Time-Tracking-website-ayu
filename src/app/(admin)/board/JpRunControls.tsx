"use client";

import { useActionState, useState } from "react";
import { refreshJp, runJp } from "./actions";

const COUNTS = [1, 3, 5, 10, 20];

/** Run the JP check for items without a pick (or re-check all shown), and re-read results others ran. */
export default function JpRunControls({ keys, allKeys }: { keys: string[]; allKeys: string[] }) {
  const [state, run, running] = useActionState(runJp, "");
  const [refreshState, refresh, refreshing] = useActionState(refreshJp, "");
  const [count, setCount] = useState(5);
  const [recheck, setRecheck] = useState(keys.length === 0);
  const todo = (recheck ? allKeys : keys).slice(0, count);

  return (
    <div className="jp-run">
      <form action={run} className="jp-run-form">
        <input type="hidden" name="keys" value={JSON.stringify(todo)} />
        <select className="jp-run-select" value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="How many items to check">
          {COUNTS.map((n) => (
            <option key={n} value={n}>
              {n} item{n > 1 ? "s" : ""}
            </option>
          ))}
        </select>
        <select
          className="jp-run-select"
          value={recheck ? "all" : "new"}
          onChange={(e) => setRecheck(e.target.value === "all")}
          aria-label="Which items"
        >
          <option value="new">without a pick ({keys.length})</option>
          <option value="all">re-check shown ({allKeys.length})</option>
        </select>
        <button className="btn sm" disabled={running || todo.length === 0}>
          {running ? `Checking ${todo.length}…` : "Run JP check"}
        </button>
      </form>
      <form action={refresh}>
        <button className="btn sm ghost" disabled={refreshing} title="Re-read the sheet: picks others ran, new orders">
          {refreshing ? "…" : "↻ Refresh"}
        </button>
      </form>
      {(running || state || refreshState) && (
        <span className="jp-run-msg" role="status">
          {running ? `Searching Mercari + Yahoo, about 10 s per item…` : state || refreshState}
        </span>
      )}
    </div>
  );
}
