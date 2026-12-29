"use client";

import { useState } from "react";
import type { JpPicks } from "@/lib/jpPicks";
import { assign, decide } from "./actions";

export type CardData = {
  key: string;
  photo: string | null;
  picks: JpPicks | null;
  orderId: string;
  item: string;
  jpKeyword: string;
  url: string | null;
  orderUrl: string | null;
  costLabel: string;
  badge?: { label: string; tone: string };
  sheetNote: string;
  sheetOwner: string;
  assigneeValue: string; // "__sheet", "" (General) or a name
  decision: "buy" | "bid" | "waiting" | "cancel" | null;
  fromSheet: boolean;
  note: string;
  updatedLabel: string;
};

const yen = (n: number) => `${n < 0 ? "-" : ""}¥${Math.abs(n).toLocaleString("en-US")}`;

function Pick({ p, label }: { p: NonNullable<JpPicks["best"]>; label?: string }) {
  const problem = /UNTESTED|JUNK|DOES NOT|FAULTY|MISSING|NOT PLAY|ISSUE/i.test(p.operation);
  return (
    <div className="pick-line">
      {label && <strong>{label}</strong>}
      <a href={p.url} target="_blank" rel="noreferrer">
        {p.platform.replace("! Auctions", "")} · {yen(p.price)} ↗
      </a>
      <span className="muted">
        {p.condition} · {p.type}
      </span>
      {p.operation && <span className={problem ? "pick-bad" : "muted"}>{p.operation}</span>}
      <span className={p.profitAfter < 0 ? "pick-bad" : "pick-good"}>Profit after tax {yen(p.profitAfter)}</span>
    </div>
  );
}

const STATUS = [
  { value: "buy", label: "Buy" },
  { value: "bid", label: "Bidding" },
  { value: "waiting", label: "Wait for buyer" },
  { value: "cancel", label: "Cancel" },
] as const;
const LABEL: Record<string, string> = Object.fromEntries(STATUS.map((o) => [o.value, o.label]));
const TONE: Record<string, string> = { buy: "good", bid: "info", waiting: "warn", cancel: "bad" };

/** One sold item to source, with its In charge and the Buy / Bid / Wait / Cancel decision. */
export default function SourceCard({ card, people }: { card: CardData; people: string[] }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const q = encodeURIComponent(card.jpKeyword || card.item);

  return (
    <li className={`board-card ${card.decision ? `src-${card.decision}` : ""}`}>
      <div className="src-main">
      <div className="board-top">
        {card.badge && <span className={`badge ${card.badge.tone}`}>{card.badge.label}</span>}
        <form action={assign}>
          <input type="hidden" name="key" value={card.key} />
          <select
            className="board-assign"
            name="assignee"
            defaultValue={card.assigneeValue}
            aria-label={`In charge of ${card.item}`}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            <option value="__sheet">{card.sheetOwner || "General"} (sheet)</option>
            <option value="">General</option>
            {people.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </form>
      </div>
      <div className="board-body">
      {card.photo && (
        // eslint-disable-next-line @next/next/no-img-element -- remote photos from eBay / Mercari / Yahoo, any size
        <img className="board-photo" src={card.photo} alt="" loading="lazy" referrerPolicy="no-referrer" />
      )}
      <div className="board-text">
      <div className="board-item">
        {card.url ? (
          <a href={card.url} target="_blank" rel="noreferrer">
            {card.item}
          </a>
        ) : (
          card.item
        )}
      </div>
      {card.jpKeyword && card.jpKeyword !== card.item && <div className="jp-kw">{card.jpKeyword}</div>}
      </div>
      </div>
      <div className="board-links">
        {card.orderUrl ? (
          <a href={card.orderUrl} target="_blank" rel="noreferrer">
            eBay order {card.orderId} ↗
          </a>
        ) : (
          <span className="muted">Order {card.orderId}</span>
        )}
        <span>
          <a href={`https://jp.mercari.com/search?keyword=${q}&status=on_sale`} target="_blank" rel="noreferrer">
            Mercari
          </a>{" "}
          ·{" "}
          <a href={`https://auctions.yahoo.co.jp/search/search?p=${q}`} target="_blank" rel="noreferrer">
            Yahoo
          </a>
        </span>
        {card.costLabel && <span className="muted">{card.costLabel}</span>}
      </div>
      {card.sheetNote && <div className="board-note">Sheet: {card.sheetNote}</div>}
      {card.note && !noteOpen && <div className="board-note">📝 {card.note}</div>}
      {card.updatedLabel && <div className="board-note muted">{card.updatedLabel}</div>}
      </div>
      {card.picks ? (
        <div className="pick" title={`From the JP sourcing check of ${card.picks.checked}. ${card.picks.status}`}>
          {card.picks.verdict && (
            <span className={`badge ${/no match|low/i.test(card.picks.verdict) ? "bad" : /check|runner/i.test(card.picks.verdict) ? "warn" : "good"}`}>
              {card.picks.verdict}
            </span>
          )}
          {card.picks.best ? <Pick p={card.picks.best} label="Best pick" /> : <div className="pick-line">No pick in budget.</div>}
          {card.picks.why && <div className="pick-why">{card.picks.why}</div>}
          {(card.picks.others.length > 0 || card.picks.verdict) && (
            <details>
              <summary>
                {card.picks.verdict ? "Runner-up" : `${card.picks.others.length} more option${card.picks.others.length > 1 ? "s" : ""}`} · checked {card.picks.checked}
              </summary>
              {card.picks.others.map((p) => (
                <Pick key={p.url} p={p} />
              ))}
              <a className="muted" href={card.picks.tabUrl} target="_blank" rel="noreferrer">
                Open the check in the sheet ↗
              </a>
            </details>
          )}
        </div>
      ) : (
        <div className="pick pick-none muted">No JP check yet</div>
      )}

      <div className="src-act">
      <div className="src-status">
        <form action={decide}>
          <input type="hidden" name="key" value={card.key} />
          <input type="hidden" name="note" value={card.note} />
          <select
            name="decision"
            className={`src-select ${card.decision ? `tone-${TONE[card.decision]}` : ""}`}
            aria-label={`Status of ${card.item}`}
            value={card.fromSheet ? `sheet:${card.decision}` : (card.decision ?? "")}
            onChange={(e) => {
              // "sheet:x" is the sheet's own value; choosing it again just keeps following the sheet.
              if (!e.currentTarget.value.startsWith("sheet:")) e.currentTarget.form?.requestSubmit();
            }}
          >
            <option value="">To decide</option>
            {card.fromSheet && card.decision && <option value={`sheet:${card.decision}`}>{LABEL[card.decision]} (sheet)</option>}
            {STATUS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </form>
        <button
          type="button"
          className={`src-note-btn ${card.note ? "on" : ""}`}
          onClick={() => setNoteOpen((v) => !v)}
          aria-label={card.note ? "Edit note" : "Add note"}
          title={card.note ? "Edit note" : "Add note"}
        >
          📝
        </button>
      </div>
      {noteOpen && (
        <form action={decide} className="src-note-form" onSubmit={() => setNoteOpen(false)}>
          <input type="hidden" name="key" value={card.key} />
          <input type="hidden" name="decision" value={card.fromSheet ? "" : (card.decision ?? "")} />
          <input
            className="input"
            name="note"
            defaultValue={card.note}
            maxLength={500}
            placeholder="e.g. asked buyer about colour, 12/14"
            autoFocus
          />
          <button className="btn sm">Save</button>
        </form>
      )}
      </div>
    </li>
  );
}
