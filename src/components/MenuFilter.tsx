"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

export type MenuOption = { label: string; href: string; count: number; current: boolean };

/** A one-choice dropdown that looks like the In charge filter; each option is a link. */
export default function MenuFilter({ name, options }: { name: string; options: MenuOption[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((o) => o.current) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="pfilter" ref={box}>
      <button
        type="button"
        className={`pfilter-btn ${current !== options[0] ? "on" : ""}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 5h18l-7 8v6l-4-2v-4z" />
        </svg>
        <span className="pfilter-key">{name}</span>
        <span className="pfilter-val">
          {current.label} <span className="muted">{current.count}</span>
        </span>
        <span aria-hidden="true">▾</span>
      </button>
      {current !== options[0] && (
        <Link className="pfilter-clear" href={options[0].href} aria-label={`Show ${options[0].label}`}>
          ✕
        </Link>
      )}
      {open && (
        <ul className="pfilter-pop pfilter-list menu-list" id={listId} aria-label={name}>
          {options.map((o) => (
            <li key={o.label}>
              <Link href={o.href} aria-current={o.current ? "true" : undefined} onClick={() => setOpen(false)}>
                <span>{o.label}</span>
                <span className="tab-count">{o.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
