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
export type JpPicks = {
  best: JpPick | null; // null = the check found nothing worth buying
  others: JpPick[];
  status: string;
  checked: string;
  tabUrl: string;
  verdict?: string; // /jp-impv-sourcing verdict, e.g. BUY, CHECK, NO MATCH
  why?: string;
};

/** One row of a /jp-impv-sourcing "JP Best Pick" tab. */
export type BestRow = {
  verdict: string;
  best: JpListing | null;
  profitTax: number | null; // the sheet's own "Profit w/ Tax", when it could work it out
  runnerUp: JpListing | null;
  why: string;
};

const PROBLEM = /UNTESTED|JUNK|DOES NOT|FAULTY|MISSING|NOT PLAY|ISSUE/i;
const CONDITION = ["New", "Sealed", "Like new", "Good", "Fair", "Worn", "Poor"];
const CACHE_MS = 5 * 60_000;
type Loaded = { checked: string; tabUrl: string } & (
  | { kind: "listings"; byItem: Map<string, JpListing[]>; status: Map<string, string> }
  | { kind: "best"; rows: Map<string, BestRow> }
);
let cache: { at: number; data: Loaded } | null = null;

const TAB = /^JP (?:Availability|Impv Sourcing|Best Pick) (\d{4}-\d{2}-\d{2})(?: \((\d+)\))?$/;

/** Newest result tab ("JP Availability", "JP Impv Sourcing" or "JP Best Pick" + date); "(n)" = later run that day. */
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

const yenNumber = (v: string | undefined): number | null => {
  const t = (v ?? "").trim();
  if (!/\d/.test(t) || /[a-z]/i.test(t.replace(/JPY/i, ""))) return null;
  const n = Number(t.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** Parses a /jp-impv-sourcing "JP Best Pick" tab: one row per item with its single best listing. */
export function parseBestPickRows(rows: string[][]): Map<string, BestRow> {
  const out = new Map<string, BestRow>();
  const [header, ...data] = rows;
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const at = (r: string[], name: string) => (col(name) < 0 ? "" : (r[col(name)] ?? "").trim());
  for (const r of data) {
    const id = at(r, "ebay reference").match(/itm\/(\d{9,15})/)?.[1];
    if (!id) continue;
    const link = at(r, "best link");
    const price = yenNumber(at(r, "total cost (jpy)")) ?? yenNumber(at(r, "price (jpy)")) ?? 0;
    const runner = at(r, "runner-up");
    const runnerUrl = runner.match(/https?:\/\/\S+/)?.[0];
    out.set(id, {
      verdict: at(r, "verdict"),
      best: link
        ? {
            platform: at(r, "platform"),
            url: link,
            price,
            condition: at(r, "condition"),
            type: at(r, "type"),
            operation: at(r, "operation"),
            rank: 0,
          }
        : null,
      profitTax: yenNumber(at(r, "profit w/ tax (jpy)")),
      runnerUp: runnerUrl
        ? {
            platform: runner.split("·")[0].trim(),
            url: runnerUrl,
            price: yenNumber(runner.match(/¥[\d,]+/)?.[0]) ?? 0,
            condition: runner.split("·")[2]?.trim() ?? "",
            type: runner.split("·")[1]?.replace(/¥[\d,]+/, "").trim() ?? "",
            operation: runner.split("·")[3]?.trim() ?? "",
            rank: 1,
          }
        : null,
      why: [at(r, "profit check").replace(/^No pick$/, ""), at(r, "why this one"), at(r, "notes")].filter(Boolean).join(" · "),
    });
  }
  return out;
}

/**
 * Profit w/Tax if bought at this price, the way the Sold Log works it out: w/Tax = Profit + 8% of the
 * product cost (+ 8% of fees, already in the order's w/Tax). So each yen of cost lowers w/Tax by 0.92.
 */
export function profitAfter(profitTax: number, price: number): number {
  return Math.round(profitTax - price * 0.92);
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

/** Forget the cached tab so the next read sees new results. */
export function clearJpCache() {
  cache = null;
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
    url: `${base}/values/${encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1:AZ`)}`,
  });
  const rows = res.data.values ?? [[]];
  const where = {
    checked: tab.replace(/^JP (Availability|Impv Sourcing|Best Pick) /, ""),
    tabUrl: `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${tabs.find((t) => t.title === tab)!.sheetId}`,
  };
  const data: Loaded = (rows[0] ?? []).some((h) => h.trim().toLowerCase() === "best link")
    ? { kind: "best", rows: parseBestPickRows(rows), ...where }
    : { kind: "listings", ...parseRows(rows), ...where };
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
  const { checked, tabUrl } = data;
  if (data.kind === "best") {
    for (const i of items) {
      const row = data.rows.get(i.ebayItemId);
      if (!row) continue;
      const pick = (l: JpListing | null, sheetProfit: number | null): JpPick | null =>
        l && { ...l, profitAfter: sheetProfit ?? profitAfter(i.profitTax, l.price) };
      out.set(i.ebayItemId, {
        best: pick(row.best, row.profitTax),
        others: row.runnerUp ? [pick(row.runnerUp, null)!] : [],
        status: "",
        checked,
        tabUrl,
        verdict: row.verdict,
        why: row.why,
      });
    }
    return out;
  }
  for (const i of items) {
    const ranked = rankPicks(data.byItem.get(i.ebayItemId) ?? [], i.profitTax);
    if (ranked.length) {
      out.set(i.ebayItemId, {
        best: ranked[0],
        others: ranked.slice(1),
        status: data.status.get(i.ebayItemId) ?? "",
        checked,
        tabUrl,
      });
    }
  }
  return out;
}
