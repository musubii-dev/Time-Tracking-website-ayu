"use client";

import { useActionState, useState } from "react";
import { previewCost, type CostBase } from "@/lib/costPreview";
import { savePurchase } from "./actions";

/** Mirrors idFromUrl in lib/sheets.ts (that file is server-only). */
function idFromUrl(url: string): string {
  const u = url.trim();
  const m =
    u.match(/jp\.mercari\.com\/item\/(m\d+)/i) ??
    u.match(/mercari\.com\/shops\/product\/([A-Za-z0-9]{1,6})/i) ?? // Shops: the ledger uses the first 6 characters
    u.match(/paypayfleamarket\.yahoo\.co\.jp\/item\/(z\d+)/i) ??
    u.match(/auctions?\.yahoo\.co\.jp\/(?:jp\/)?auction\/([a-z]?\d+)/i) ??
    u.match(/amazon\.co\.jp\/(?:.*\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/i) ??
    u.match(/fril\.jp\/([0-9a-f]{20,})/i);
  return m?.[1] ?? "";
}

/** Where the item was bought: the listing URL and its id, saved into the Sold Log (Purchase URL, SKU). */
const yen = (n: number) => `${n < 0 ? "-" : ""}¥${Math.abs(n).toLocaleString("en-US")}`;

export default function BoughtForm({
  orderKey,
  url,
  sku,
  item,
  money,
}: {
  orderKey: string;
  url: string;
  sku: string;
  item: string;
  money: CostBase;
}) {
  const [state, action, pending] = useActionState(savePurchase, null);
  const [u, setU] = useState(url);
  const [id, setId] = useState(sku);
  const cost0 = money.cost ? String(money.cost) : "";
  const [cost, setCost] = useState(cost0);
  const changed = u !== url || id !== sku || cost !== cost0;
  const typed = Number(cost.replace(/[¥,\s]/g, ""));
  const p = cost.trim() && Number.isFinite(typed) ? previewCost(money, typed) : null;
  return (
    <form action={action} className="bought">
      <input type="hidden" name="key" value={orderKey} />
      <label>
        <span>Bought URL</span>
        <input
          className="input"
          name="url"
          type="url"
          value={u}
          placeholder="paste the listing URL"
          aria-label={`Bought URL for ${item}`}
          onChange={(e) => {
            const next = e.currentTarget.value;
            // Fill the id from the URL while the id box is empty or still holds the id of the old URL.
            if (!id || id === idFromUrl(u)) setId(idFromUrl(next));
            setU(next);
          }}
        />
      </label>
      <label>
        <span>ID (SKU)</span>
        <input className="input" name="sku" value={id} maxLength={100} placeholder="fills from the URL" aria-label={`Purchase ID for ${item}`} onChange={(e) => setId(e.currentTarget.value)} />
      </label>
      <label>
        <span>Product Cost</span>
        <input
          className="input"
          name="cost"
          inputMode="numeric"
          value={cost}
          placeholder={money.tpca ? `budget ${yen(money.tpca)}` : "¥"}
          aria-label={`Product Cost for ${item}`}
          onChange={(e) => setCost(e.currentTarget.value)}
        />
      </label>
      <dl className="money">
        {money.tpca > 0 && (
          <div className={p?.overBudget ? "bad" : ""}>
            <dt title="T.P.C.A.: Revenue × 67%">Budget</dt>
            <dd>{yen(Math.round(money.tpca))}</dd>
          </div>
        )}
        {p && (
          <>
            {p.pcr !== null && (
              <div className={p.overBudget ? "bad" : "good"}>
                <dt>P.C.R.</dt>
                <dd>{Math.round(p.pcr * 100)}%</dd>
              </div>
            )}
            <div className={p.estProfit < 0 ? "bad" : "good"}>
              <dt>Est. Profit</dt>
              <dd>{yen(p.estProfit)}</dd>
            </div>
            <div className={p.wTax < 0 ? "bad" : "good"}>
              <dt>w/Tax</dt>
              <dd>{yen(p.wTax)}</dd>
            </div>
          </>
        )}
      </dl>
      {p && (p.overBudget || p.estProfit < 0) && (
        <p className="bought-msg bad">{p.estProfit < 0 ? "Losing money at this price." : "Over the budget (T.P.C.A.)."}</p>
      )}
      <div className="bought-foot">
        {u && /^https?:\/\//.test(u) && (
          <a href={u} target="_blank" rel="noreferrer">
            Open ↗
          </a>
        )}
        <button className="btn sm" disabled={pending || !changed}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {state && <p className={`bought-msg ${state.ok ? "" : "bad"}`} role="status">{state.message}</p>}
    </form>
  );
}
