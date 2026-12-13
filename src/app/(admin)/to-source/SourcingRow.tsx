"use client";

import { useState } from "react";
import { assign, decide } from "./actions";

export type RowData = {
  key: string;
  orderId: string;
  ebayItemId: string;
  item: string;
  jpKeyword: string;
  category: string;
  url: string | null;
  orderUrl: string | null;
  cost: number;
  costLabel: string;
  soldLabel: string;
  deadlineLabel: string;
  deadlineTone: "bad" | "warn" | "";
  sheetNote: string;
  comment: string;
  sheetOwner: string;
  assigneeValue: string; // "__sheet", "" (General) or a name
  decision: "buy" | "bid" | "waiting" | "cancel" | null;
  fromSheet: boolean;
  note: string;
  updatedLabel: string;
};

const BUTTONS = [
  { value: "buy", label: "Buy", tone: "good" },
  { value: "bid", label: "Bidding", tone: "info" },
  { value: "waiting", label: "Wait for buyer", tone: "warn" },
  { value: "cancel", label: "Cancel", tone: "bad" },
] as const;

export default function SourcingRow({ row, people }: { row: RowData; people: string[] }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const q = encodeURIComponent(row.jpKeyword || row.item);

  return (
    <article className={`src-row ${row.decision ? `src-${row.decision}` : ""}`}>
      <div className="src-when">
        {row.deadlineLabel && <span className={`badge ${row.deadlineTone}`}>{row.deadlineLabel}</span>}
        <span className="muted">{row.soldLabel}</span>
      </div>

      <div className="src-main">
        <div className="src-title">
          {row.url ? (
            <a href={row.url} target="_blank" rel="noreferrer">
              {row.item}
            </a>
          ) : (
            row.item
          )}
        </div>
        {row.jpKeyword && (
          <div className="src-jp">
            <span className="muted">JP keyword:</span> {row.jpKeyword}
          </div>
        )}
        <div className="src-meta">
          {row.orderUrl ? (
            <a href={row.orderUrl} target="_blank" rel="noreferrer">
              Order {row.orderId}
            </a>
          ) : (
            <span>{row.orderId}</span>
          )}
          {row.ebayItemId && (
            <a href={`https://www.ebay.com/itm/${encodeURIComponent(row.ebayItemId)}`} target="_blank" rel="noreferrer">
              eBay
            </a>
          )}
          {row.url && (
            <a href={row.url} target="_blank" rel="noreferrer">
              Purchase link
            </a>
          )}
          <a href={`https://jp.mercari.com/search?keyword=${q}&status=on_sale`} target="_blank" rel="noreferrer">
            Mercari
          </a>
          <a href={`https://auctions.yahoo.co.jp/search/search?p=${q}`} target="_blank" rel="noreferrer">
            Yahoo
          </a>
          <span className="muted">{row.category}</span>
        </div>
        {(row.sheetNote || row.comment) && (
          <div className="src-notes">
            {row.sheetNote && <span className="badge warn">Sheet: {row.sheetNote}</span>}
            {row.comment && <span className="muted">💬 {row.comment}</span>}
          </div>
        )}
        {row.note && !noteOpen && (
          <div className="src-note">
            📝 {row.note} <span className="muted">· {row.updatedLabel}</span>
          </div>
        )}
      </div>

      <div className="src-cost">{row.costLabel}</div>

      <form action={assign} className="src-assign">
        <input type="hidden" name="key" value={row.key} />
        <select
          className="input"
          name="assignee"
          defaultValue={row.assigneeValue}
          aria-label={`In charge of ${row.item}`}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          <option value="__sheet">{row.sheetOwner ? `${row.sheetOwner} (sheet)` : "General (sheet)"}</option>
          <option value="">General</option>
          {people.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </form>

      <div className="src-actions">
        <div className="src-buttons">
          {BUTTONS.map((b) => {
            const active = row.decision === b.value && !row.fromSheet;
            const fromSheet = row.decision === b.value && row.fromSheet;
            return (
              <form action={decide} key={b.value}>
                <input type="hidden" name="key" value={row.key} />
                <input type="hidden" name="decision" value={active ? "" : b.value} />
                <input type="hidden" name="note" value={row.note} />
                <button
                  className={`src-btn ${b.tone} ${active ? "on" : ""} ${fromSheet ? "sheet" : ""}`}
                  aria-pressed={active}
                  title={active ? "Click again to clear" : fromSheet ? "Set by the sheet note; click to confirm" : undefined}
                >
                  {b.label}
                </button>
              </form>
            );
          })}
          <button type="button" className="src-btn" onClick={() => setNoteOpen((v) => !v)}>
            {row.note ? "Edit note" : "Note"}
          </button>
        </div>
        {noteOpen && (
          <form action={decide} className="src-note-form" onSubmit={() => setNoteOpen(false)}>
            <input type="hidden" name="key" value={row.key} />
            <input type="hidden" name="decision" value={row.fromSheet ? "" : (row.decision ?? "")} />
            <input
              className="input"
              name="note"
              defaultValue={row.note}
              maxLength={500}
              placeholder="e.g. asked buyer about colour, 12/14"
              autoFocus
            />
            <button className="btn sm">Save</button>
          </form>
        )}
        {!row.note && row.updatedLabel && <div className="src-updated muted">{row.updatedLabel}</div>}
      </div>
    </article>
  );
}
