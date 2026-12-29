"use client";

import { useEffect, useId, useRef, useState } from "react";

/** A button like the In charge filter that opens the notifications panel; hidden until clicked. */
export default function NotificationsMenu({
  count,
  urgent,
  startOpen,
  children,
}: {
  count: number;
  urgent: number;
  startOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") setOpen(false);
        return;
      }
      const t = e.target as HTMLElement;
      // The Type dropdown inside the panel renders its own list; clicks there stay inside the box.
      if (!box.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="pfilter notif-menu" ref={box}>
      <button
        type="button"
        className={`pfilter-btn ${urgent ? "on" : ""}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" />
        </svg>
        <span className="pfilter-key">Notifications</span>
        <span className={`tab-count ${urgent ? "notif-urgent" : ""}`}>{count}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="pfilter-pop notif-pop" id={panelId} role="dialog" aria-label="Notifications">
          {children}
        </div>
      )}
    </div>
  );
}
