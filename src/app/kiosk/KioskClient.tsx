"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import VintageClock from "@/components/VintageClock";
import { kioskAction, type KioskResult } from "./actions";
import styles from "./kiosk.module.css";

type Staff = {
  id: number;
  name: string;
  status: "in" | "break" | "out" | "absent";
  since: string | null;
  absentKind: string | null;
};

const KINDS = ["Sick", "Vacation", "Personal", "Other"];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function KioskClient({
  staff,
  timeZone,
  todayLabel,
}: {
  staff: Staff[];
  timeZone: string;
  todayLabel: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Staff | null>(null);
  const [pin, setPin] = useState("");
  const [mode, setMode] = useState<"main" | "absent">("main");
  const [kind, setKind] = useState("Sick");
  const [state, formAction, pending] = useActionState<KioskResult, FormData>(kioskAction, null);
  // The action state outlives a selection; only show a result produced after the current one began.
  const [stale, setStale] = useState<KioskResult>(null);
  const result = state !== stale ? state : null;

  // After a successful action, show the message briefly, then reset for the next person.
  useEffect(() => {
    if (!result?.ok) return;
    const t = setTimeout(() => {
      setStale(result);
      setSelected(null);
      setPin("");
      setMode("main");
      router.refresh();
    }, 3500);
    return () => clearTimeout(t);
  }, [result, router]);

  // Return to the name list if the screen is left idle.
  useEffect(() => {
    if (!selected) return;
    const t = setTimeout(() => {
      setSelected(null);
      setPin("");
      setMode("main");
    }, 60_000);
    return () => clearTimeout(t);
  }, [selected, pin, mode]);

  function choose(s: Staff) {
    setStale(state);
    setSelected(s);
    setPin("");
    setMode("main");
  }

  function press(d: string) {
    setPin((p) => (p.length < 8 ? p + d : p));
  }

  const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
  const inCount = staff.filter((s) => s.status === "in").length;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}>Time clock</div>
          <h1 className={styles.date}>{todayLabel}</h1>
          <p className={styles.sub}>
            {inCount} of {staff.length} clocked in
          </p>
        </div>
        <VintageClock timeZone={timeZone} />
      </header>

      {!selected && (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Tap your name</h2>
          {staff.length === 0 ? (
            <p className={styles.sub}>No staff yet. An admin can add people on the Staff page.</p>
          ) : (
            <div className={styles.names}>
              {staff.map((s) => (
                <button key={s.id} type="button" className={styles.name} onClick={() => choose(s)}>
                  <span className={styles.avatar}>{initials(s.name)}</span>
                  <span className={styles.nameText}>
                    <strong>{s.name}</strong>
                    <span>
                      {s.status === "in" && s.since && `In since ${timeFmt.format(new Date(s.since))}`}
                      {s.status === "break" && s.since && `On break since ${timeFmt.format(new Date(s.since))}`}
                      {s.status === "out" && "Not clocked in"}
                      {s.status === "absent" && `Absent · ${s.absentKind}`}
                    </span>
                  </span>
                  <span className={`${styles.dot} ${styles[s.status]}`} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {selected && (
        <section className={styles.panel}>
          <form action={formAction} className={styles.pinForm}>
            <input type="hidden" name="employeeId" value={selected.id} />
            <input type="hidden" name="pin" value={pin} />
            <div className={styles.who}>
              <span className={styles.avatarLg}>{initials(selected.name)}</span>
              <div>
                <h2 className={styles.panelTitle}>Hi, {selected.name.split(" ")[0]}</h2>
                <p className={styles.sub}>
                  {selected.status === "in"
                    ? "You're clocked in."
                    : selected.status === "break"
                      ? "You're on a break."
                      : "You're not clocked in."}{" "}
                  Enter your PIN.
                </p>
              </div>
            </div>

            <div className={styles.pinDots} aria-label={`${pin.length} digits entered`}>
              {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
                <span key={i} className={i < pin.length ? styles.filled : undefined} />
              ))}
            </div>

            <div className={styles.keypad}>
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button key={d} type="button" className={styles.key} onClick={() => press(d)}>
                  {d}
                </button>
              ))}
              <button type="button" className={`${styles.key} ${styles.keyAlt}`} onClick={() => setPin("")}>
                Clear
              </button>
              <button type="button" className={styles.key} onClick={() => press("0")}>
                0
              </button>
              <button
                type="button"
                className={`${styles.key} ${styles.keyAlt}`}
                onClick={() => setPin((p) => p.slice(0, -1))}
                aria-label="Delete last digit"
              >
                ⌫
              </button>
            </div>

            {result && (
              <p className={`${styles.message} ${result.ok ? styles.ok : styles.err}`} role="status">
                {result.message}
              </p>
            )}

            {mode === "main" ? (
              <div className={styles.actions}>
                <button
                  className={`${styles.action} ${styles.actionIn}`}
                  name="action"
                  value="in"
                  disabled={pending || pin.length < 4 || result?.ok}
                >
                  Clock in
                </button>
                <button
                  className={`${styles.action} ${styles.actionBreak}`}
                  name="action"
                  value="break"
                  disabled={pending || pin.length < 4 || result?.ok}
                >
                  Break
                </button>
                <button
                  className={`${styles.action} ${styles.actionOut}`}
                  name="action"
                  value="out"
                  disabled={pending || pin.length < 4 || result?.ok}
                >
                  Clock out
                </button>
                <button type="button" className={styles.linkBtn} onClick={() => setMode("absent")}>
                  Absent today?
                </button>
              </div>
            ) : (
              <div className={styles.absent}>
                <input type="hidden" name="kind" value={kind} />
                <div className={styles.kinds} role="radiogroup" aria-label="Reason">
                  {KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={kind === k}
                      className={`${styles.kind} ${kind === k ? styles.kindOn : ""}`}
                      onClick={() => setKind(k)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <input className={styles.note} name="note" placeholder="Note (optional)" maxLength={300} />
                <div className={styles.actions}>
                  <button
                    className={`${styles.action} ${styles.actionAbsent}`}
                    name="action"
                    value="absent"
                    disabled={pending || pin.length < 4 || result?.ok}
                  >
                    Mark absent today
                  </button>
                  <button type="button" className={styles.linkBtn} onClick={() => setMode("main")}>
                    Back
                  </button>
                </div>
              </div>
            )}

            <button type="button" className={styles.back} onClick={() => setSelected(null)}>
              ← Not you? Choose another name
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
