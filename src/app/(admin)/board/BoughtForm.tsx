"use client";

import { useActionState, useState } from "react";
import { savePurchase } from "./actions";

/** Mirrors idFromUrl in lib/sheets.ts (that file is server-only). */
function idFromUrl(url: string): string {
  const u = url.trim();
  const m =
    u.match(/jp\.mercari\.com\/item\/(m\d+)/i) ??
    u.match(/mercari\.com\/shops\/product\/([A-Za-z0-9]+)/i) ??
    u.match(/paypayfleamarket\.yahoo\.co\.jp\/item\/(z\d+)/i) ??
    u.match(/auctions?\.yahoo\.co\.jp\/(?:jp\/)?auction\/([a-z]?\d+)/i) ??
    u.match(/amazon\.co\.jp\/(?:.*\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/i) ??
    u.match(/fril\.jp\/([0-9a-f]{20,})/i);
  return m?.[1] ?? "";
}

/** Where the item was bought: the listing URL and its id, saved into the Sold Log (Purchase URL, SKU). */
export default function BoughtForm({ orderKey, url, sku, item }: { orderKey: string; url: string; sku: string; item: string }) {
  const [state, action, pending] = useActionState(savePurchase, null);
  const [u, setU] = useState(url);
  const [id, setId] = useState(sku);
  const changed = u !== url || id !== sku;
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
