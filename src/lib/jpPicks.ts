import "server-only";
import { JWT } from "google-auth-library";
import { credentials } from "./sheets";

/** One listing found by /jp-sourcing-check, from a line of a "JP Availability" tab. */
export type JpListing = {
  platform: string;
  url: string;
  price: number;
  condition: string;
  type: string;
  operation: string;
  rank: number; // the skill's best-5 order within its platform row
};

export type JpPick = JpListing & { profitAfter: number };
export type JpPicks = { best: JpPick; others: JpPick[]; status: string; checked: string; tabUrl: string };

const PROBLEM = /UNTESTED|JUNK|DOES NOT|FAULTY|MISSING|NOT PLAY|ISSUE/i;
const CONDITION = ["New", "Sealed", "Like new", "Good", "Fair", "Worn", "Poor"];
const CACHE_MS = 5 * 60_000;
let cache: { at: number; data: { byItem: Map<string, JpListing[]>; status: Map<string, string>; checked: string; tabUrl: string } } | null =
  null;

const TAB = /^(?:JP Availability|JP Impv Sourcing) (\d{4}-\d{2}-\d{2})(?: \((\d+)\))?$/;

/** Newest result tab of /jp-sourcing-check ("JP Availability …") or /jp-impv-sourcing ("JP Impv Sourcing …"); "(n)" = later run that day. */
export function newestTab(titles: string[]): string | null {
  const key = (t: string) => {
    const m = t.match(TAB);
    return m ? `${m[1]}#${(m[2] ?? "1").padStart(3, "0")}` : null;
  };
  return titles.filter((t) => key(t)).sort((a, b) => key(b)!.localeCompare(key(a)!))[0] ?? null;
}

/** Splits the skill's paired multi-line cells into one listing per line. */
export function parseRows(rows: string[][]): { byItem: Map<string, JpListing[]>; status: Map<string, string> } {
  const byItem = new Map<string, JpListing[]>();
  const status = new Map<string, string>();
  const [header, ...data] = rows;
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase().startsWith(name));
  const c = {
    platform: col("platform"),
    ref: col("ebay reference"),
    status: col("availability status"),
    links: col("links"),
    prices: col("prices"),
    conditions: col("conditions"),
    types: col("types"),
    operations: col("operations"),
  };
  for (const r of data) {
    const id = (r[c.ref] ?? "").match(/itm\/(\d{9,15})/)?.[1];
    if (!id) continue;
    const lines = (i: number) => (r[i] ?? "").split("\n").map((s) => s.trim());
    const urls = lines(c.links).filter(Boolean);
    const prices = lines(c.prices);
    const conds = lines(c.conditions);
    const types = lines(c.types);
    const ops = lines(c.operations);
    const list = byItem.get(id) ?? [];
    urls.forEach((url, n) =>
      list.push({
        platform: r[c.platform] ?? "",
        url,
        price: Number((prices[n] ?? "").replace(/[^\d]/g, "")) || 0,
        condition: conds[n] ?? "",
        type: types[n] ?? "",
        operation: ops[n] ?? "",
        rank: n,
      }),
    );
    byItem.set(id, list);
    status.set(id, [status.get(id), `${r[c.platform]}: ${r[c.status] ?? ""}`].filter(Boolean).join(" · "));
  }
  return { byItem, status };
}

/**
 * Profit if bought at this price: the order's w/Tax profit (before any purchase) minus the price,
 * plus the consumption tax refunded on the purchase (10% tax inside a tax-included price = price / 11).
 */
export function profitAfter(profitTax: number, price: number): number {
  return Math.round(profitTax - price + price / 11);
}

/** Best pick across Mercari and Yahoo, judged like the skill: no stated problem, better condition, buy now, then most profit. */
export function rankPicks(list: JpListing[], profitTax: number): JpPick[] {
  const cond = (s: string) => {
    const i = CONDITION.findIndex((c) => s.toLowerCase().startsWith(c.toLowerCase()));
    return i < 0 ? CONDITION.length : i;
  };
  return list
    .filter((l) => l.price > 0)
    .map((l) => ({ ...l, profitAfter: profitAfter(profitTax, l.price) }))
    .sort(
      (a, b) =>
        Number(PROBLEM.test(a.operation)) - Number(PROBLEM.test(b.operation)) ||
        Number(a.profitAfter < 0) - Number(b.profitAfter < 0) ||
        cond(a.condition) - cond(b.condition) ||
        Number(/bid|auction/i.test(a.type)) - Number(/bid|auction/i.test(b.type)) ||
        b.profitAfter - a.profitAfter ||
        a.rank - b.rank,
    );
}

async function load() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const id = process.env.JP_SOURCING_SHEET_ID;
  const creds = credentials();
  if (!id || !creds) return null;
  const jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  const meta = await jwt.request<{ sheets: { properties: { sheetId: number; title: string } }[] }>({
    url: `${base}?fields=sheets.properties(sheetId,title)`,
  });
  const tabs = meta.data.sheets.map((s) => s.properties);
  const tab = newestTab(tabs.map((t) => t.title));
  if (!tab) return null;
  const res = await jwt.request<{ values?: string[][] }>({
    url: `${base}/values/${encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1:O`)}`,
  });
  const data = {
    ...parseRows(res.data.values ?? [[]]),
    checked: tab.replace(/^JP (Availability|Impv Sourcing) /, ""),
    tabUrl: `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${tabs.find((t) => t.title === tab)!.sheetId}`,
  };
  cache = { at: Date.now(), data };
  return data;
}

/** Best JP pick per eBay item id, from the newest /jp-sourcing-check tab. Empty if the sheet isn't set up or can't be read. */
export async function jpPicks(items: { ebayItemId: string; profitTax: number }[]): Promise<Map<string, JpPicks>> {
  const out = new Map<string, JpPicks>();
  let data;
  try {
    data = await load();
  } catch (e) {
    console.error("[jp picks]", e instanceof Error ? e.message : e);
    return out;
  }
  if (!data) return out;
  for (const i of items) {
    const ranked = rankPicks(data.byItem.get(i.ebayItemId) ?? [], i.profitTax);
    if (ranked.length) {
      out.set(i.ebayItemId, {
        best: ranked[0],
        others: ranked.slice(1),
        status: data.status.get(i.ebayItemId) ?? "",
        checked: data.checked,
        tabUrl: data.tabUrl,
      });
    }
  }
  return out;
}
