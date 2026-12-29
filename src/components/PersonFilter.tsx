"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePeopleFilter } from "@/app/(admin)/filter-actions";

export type PersonOption = { value: string; label?: string; count: number };

/** Spreadsheet-style filter: a button that opens a searchable checkbox list. The choice is saved to the signed-in user. */
export default function PersonFilter({ options, selected }: { options: PersonOption[]; selected: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Set<string>>(new Set(selected));
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  // Only the people shown on this page count; a saved name with no items here is ignored.
  const active = selected.filter((s) => options.some((o) => o.value === s));
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const summary =
    active.length === 0 ? "Everyone" : active.length <= 2 ? active.map(label).join(", ") : `${active.length} people`;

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

  const shown = options.filter((o) => (o.label ?? o.value).toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (v: string) =>
    setDraft((d) => {
      const next = new Set(d);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });
  const apply = (people: string[]) =>
    start(async () => {
      await savePeopleFilter(people);
      setOpen(false);
      router.refresh();
    });

  return (
    <div className="pfilter" ref={box}>
      <button
        type="button"
        className={`pfilter-btn ${active.length ? "on" : ""}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setDraft(new Set(active));
          setQuery("");
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 5h18l-7 8v6l-4-2v-4z" />
        </svg>
        <span className="pfilter-key">In charge</span>
        <span className="pfilter-val">{summary}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {active.length > 0 && (
        <button type="button" className="pfilter-clear" onClick={() => apply([])} disabled={pending} aria-label="Show everyone">
          ✕
        </button>
      )}

      {open && (
        <div className="pfilter-pop" id={listId} role="dialog" aria-label="Filter by person">
          <input
            className="input"
            type="search"
            placeholder="Search names"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div className="pfilter-links">
            <button type="button" onClick={() => setDraft(new Set(options.map((o) => o.value)))}>
              Select all
            </button>
            <button type="button" onClick={() => setDraft(new Set())}>
              Clear
            </button>
          </div>
          <ul className="pfilter-list">
            {shown.map((o) => (
              <li key={o.value}>
                <label>
                  <input type="checkbox" checked={draft.has(o.value)} onChange={() => toggle(o.value)} />
                  <span>{o.label ?? o.value}</span>
                  <span className="tab-count">{o.count}</span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="muted">No match</li>}
          </ul>
          <div className="pfilter-foot">
            <span className="hint">{draft.size === 0 ? "None ticked = everyone" : `${draft.size} ticked`}</span>
            <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={pending}
              onClick={() => apply(draft.size === options.length ? [] : [...draft])}
            >
              {pending ? "Saving…" : "OK"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
