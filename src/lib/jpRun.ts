import "server-only";
import { JWT } from "google-auth-library";
import { credentials, type Order } from "./sheets";
import { clearJpCache } from "./jpPicks";
import { rankFound, searchJapan, totalCost, type Found } from "./jpSearch";

/** Max items one click may check, so a run finishes in about a minute. */
export const MAX_RUN = 20;
const yen = (n: number) => `¥${Math.round(n).toLocaleString()}`;

/** Sold Log rule: w/Tax = Profit + 8% of the product cost (fees' 8% already in w/Tax), so cost lowers it by 0.92 a yen. */
export function money(o: Pick<Order, "profit" | "profitTax" | "total" | "estShip">) {
  const profit = (cost: number) => Math.round(o.profit - (cost - o.total));
  const wTax = (cost: number) => Math.round(o.profitTax - 0.92 * (cost - o.total));
  const maxBuy = Math.floor((o.profitTax + 0.92 * o.total - o.estShip) / 0.92);
  return { profit, wTax, maxBuy };
}

export type CheckResult = {
  order: Order;
  keyword: string;
  verdict: "BUY" | "CHECK" | "LOW PROFIT" | "NO MATCH";
  best: Found | null;
  runnerUp: Found | null;
  check: string;
  notes: string;
};

/** Checks one order: search, keep in-budget matches, pick the best whose w/Tax covers the Est. Ship fee. */
export async function checkOrder(o: Order, keywordOverride?: string): Promise<CheckResult> {
  const { wTax, maxBuy } = money(o);
  const keyword = (keywordOverride || o.jpKeyword || o.item).trim();
  const newOnly = /-\s*new\b|新品|未開封/i.test(o.item);
  const notes: string[] = [];
  let { found, errors } = await searchJapan(keyword, Math.max(maxBuy, 0));
  // Drop the last search word, keep the "-word" exclusions.
  const all = keyword.split(/\s+/);
  const words = all.filter((w) => !w.startsWith("-"));
  const shorter = [...words.slice(0, -1), ...all.filter((w) => w.startsWith("-"))].join(" ");
  // Retry without the last word only while a model number is left; "スノーピーク" alone matches stickers.
  if (found.length === 0 && words.length > 1 && /\d/.test(shorter)) {
    ({ found, errors } = await searchJapan(shorter, Math.max(maxBuy, 0)));
    if (found.length) notes.push(`Searched "${shorter}" (full keyword found nothing)`);
  }
  if (errors.length) notes.push(`Not checked: ${errors.join(", ")}`);
  const ranked = rankFound(found, { newOnly });
  const ok = ranked.filter((f) => wTax(totalCost(f)) >= o.estShip);
  const best = ok[0] ?? ranked[0] ?? null;
  const runnerUp = (ok[0] ? [...ok.slice(1), ...ranked.filter((f) => !ok.includes(f))] : ranked.slice(1))[0] ?? null;
  notes.push(`${ranked.length} in-budget match${ranked.length === 1 ? "" : "es"} (max buy ${yen(maxBuy)})`, "Working status read from titles only");
  if (newOnly) notes.push("New only");
  if (!best) return { order: o, keyword, verdict: "NO MATCH", best, runnerUp, check: `No listing within ${yen(maxBuy)}`, notes: notes.join(" · ") };
  const w = wTax(totalCost(best));
  const shipNote = best.shipping === null ? " (domestic shipping not shown, counted ¥1,000)" : "";
  if (w < o.estShip) return { order: o, keyword, verdict: "LOW PROFIT", best, runnerUp, check: `TOO LOW: w/Tax ${yen(w)} < est. ship ${yen(o.estShip)}${shipNote}`, notes: notes.join(" · ") };
  // A price far under the other matches is usually a part or accessory the title filter missed.
  const prices = ranked.map((f) => f.price).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)];
  const tooCheap = prices.length >= 3 && best.price < median * 0.35;
  const badCondition = best.operation.startsWith("JUNK") || best.condition === "Worn" || best.condition === "Poor";
  const risky = badCondition || tooCheap;
  return {
    order: o,
    keyword,
    verdict: risky ? "CHECK" : "BUY",
    best,
    runnerUp,
    check: `OK: w/Tax ${yen(w)} ≥ est. ship ${yen(o.estShip)}${shipNote}${badCondition ? " · check condition first" : ""}${tooCheap ? ` · PRICE FAR BELOW OTHER MATCHES (median ${yen(median)}): check it is the whole item, not a part` : ""}`,
    notes: notes.join(" · "),
  };
}

const HEADERS = [
  "JP Keyword", "eBay Reference", "Verdict", "Best Link", "Platform", "Type", "Condition", "Operation", "Price (JPY)",
  "Domestic Shipping (JPY)", "Total Cost (JPY)", "eBay Item Price (USD)", "Order Earnings (USD)", "USD/JPY", "Ship-to",
  "Weight (g)", "Intl Shipping (JPY)", "Profit (JPY)", "Profit w/ Tax (JPY)", "Margin", "Max Buy Price (JPY)",
  "Original Sourcing Price (JPY)", "+¥4,000 Used?", "Why This One", "Runner-up", "Notes", "Sourcing Price (JPY)", "Profit Check", "Checked At",
];

/** The cells this run owns, by header. Others (eBay price, weight…) are left as they are. */
function cells(r: CheckResult): Record<string, string | number> {
  const { profit, wTax, maxBuy } = money(r.order);
  const b = r.best;
  const cost = b ? totalCost(b) : null;
  const ru = r.runnerUp;
  return {
    "JP Keyword": r.keyword,
    "eBay Reference": `https://www.ebay.com/itm/${r.order.ebayItemId}`,
    Verdict: r.verdict,
    "Best Link": b?.url ?? "",
    Platform: b?.platform ?? "",
    Type: b?.type ?? "",
    Condition: b?.condition ?? "",
    Operation: b?.operation ?? "",
    "Price (JPY)": b?.price ?? "",
    "Domestic Shipping (JPY)": b ? (b.shipping ?? "not shown") : "",
    "Total Cost (JPY)": b && b.shipping !== null ? b.price + b.shipping : "",
    "Intl Shipping (JPY)": r.order.estShip,
    "Profit (JPY)": cost === null ? "" : profit(cost),
    "Profit w/ Tax (JPY)": cost === null ? "" : wTax(cost),
    "Max Buy Price (JPY)": maxBuy,
    "Original Sourcing Price (JPY)": r.order.total || "",
    "+¥4,000 Used?": "No",
    "Why This One": b ? `${b.title}`.slice(0, 200) : "",
    "Runner-up": ru
      ? `${ru.platform} · ¥${ru.price.toLocaleString()}${ru.shipping === null ? " + shipping" : ru.shipping ? ` + ¥${ru.shipping.toLocaleString()} shipping` : ""} · ${ru.condition} · ${ru.operation} · ${ru.url}`
      : "",
    Notes: r.notes,
    "Sourcing Price (JPY)": cost ?? "",
    "Profit Check": r.check,
    "Checked At": `${new Date().toLocaleString("en-CA", { timeZone: "Asia/Tokyo", hour12: false }).slice(0, 17)} JST · website`,
  };
}

function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const TAB = /^JP Best Pick (\d{4}-\d{2}-\d{2})(?: \((\d+)\))?$/;

/** Writes results into the newest "JP Best Pick" tab (one row per eBay item, updated in place), creating it if needed. */
export async function writeResults(results: CheckResult[]): Promise<{ tab: string }> {
  const id = process.env.JP_SOURCING_SHEET_ID;
  const creds = credentials();
  if (!id || !creds) throw new Error("JP sourcing sheet is not set up");
  const jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  type Props = { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } };
  const meta = await jwt.request<{ sheets: { properties: Props }[] }>({ url: `${base}?fields=sheets.properties(sheetId,title,gridProperties)` });
  const tabs = meta.data.sheets.map((s) => s.properties).filter((p) => TAB.test(p.title));
  const key = (t: string) => { const m = t.match(TAB)!; return `${m[1]}-${(m[2] ?? "1").padStart(3, "0")}`; };
  let tab = tabs.sort((a, b) => key(b.title).localeCompare(key(a.title)))[0];
  if (!tab) {
    const title = `JP Best Pick ${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" })}`;
    const r = await jwt.request<{ replies: { addSheet: { properties: Props } }[] }>({
      url: `${base}:batchUpdate`, method: "POST",
      data: { requests: [{ addSheet: { properties: { title, gridProperties: { rowCount: 100, columnCount: HEADERS.length, frozenRowCount: 1 } } } }] },
    });
    tab = r.data.replies[0].addSheet.properties;
  }
  const q = `'${tab.title.replace(/'/g, "''")}'`;
  const res = await jwt.request<{ values?: string[][] }>({ url: `${base}/values/${encodeURIComponent(`${q}!A1:AZ`)}` });
  const rows = res.data.values ?? [];
  const header = [...(rows[0] ?? [])];
  for (const h of HEADERS) if (!header.includes(h)) header.push(h);
  const needCols = header.length, needRows = rows.length + results.length + 1;
  const grow = [];
  if (tab.gridProperties.columnCount < needCols) grow.push({ appendDimension: { sheetId: tab.sheetId, dimension: "COLUMNS", length: needCols - tab.gridProperties.columnCount } });
  if (tab.gridProperties.rowCount < needRows) grow.push({ appendDimension: { sheetId: tab.sheetId, dimension: "ROWS", length: needRows - tab.gridProperties.rowCount } });
  if (grow.length) await jwt.request({ url: `${base}:batchUpdate`, method: "POST", data: { requests: grow } });

  const refCol = header.indexOf("eBay Reference");
  const data: { range: string; values: (string | number)[][] }[] = [{ range: `${q}!A1`, values: [header] }];
  let next = Math.max(rows.length, 1);
  for (const r of results) {
    let at = rows.findIndex((row, i) => i > 0 && (row[refCol] ?? "").includes(`itm/${r.order.ebayItemId}`));
    const row = at > 0 ? [...rows[at]] : [];
    if (at <= 0) at = next++;
    const c = cells(r);
    for (const [h, v] of Object.entries(c)) (row as (string | number)[])[header.indexOf(h)] = v;
    data.push({ range: `${q}!A${at + 1}:${colLetter(header.length - 1)}${at + 1}`, values: [Array.from({ length: header.length }, (_, i) => row[i] ?? "")] });
  }
  await jwt.request({ url: `${base}/values:batchUpdate`, method: "POST", data: { valueInputOption: "RAW", data } });
  clearJpCache();
  return { tab: tab.title };
}

/**
 * JP Keyword typed in the JP Best Pick tab, per eBay item id. Staff can sharpen a keyword there
 * (e.g. add the album name) and the next run uses it instead of the Sold Log keyword.
 */
export async function keywordOverrides(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const id = process.env.JP_SOURCING_SHEET_ID;
  const creds = credentials();
  if (!id || !creds) return out;
  const jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  const meta = await jwt.request<{ sheets: { properties: { title: string } }[] }>({ url: `${base}?fields=sheets.properties(title)` });
  const key = (t: string) => { const m = t.match(TAB)!; return `${m[1]}-${(m[2] ?? "1").padStart(3, "0")}`; };
  const tab = meta.data.sheets.map((s) => s.properties.title).filter((t) => TAB.test(t)).sort((a, b) => key(b).localeCompare(key(a)))[0];
  if (!tab) return out;
  const res = await jwt.request<{ values?: string[][] }>({ url: `${base}/values/${encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1:B`)}` });
  for (const [kw, ref] of (res.data.values ?? []).slice(1)) {
    const item = ref?.match(/itm\/(\d{9,15})/)?.[1];
    if (item && kw?.trim()) out.set(item, kw.trim());
  }
  return out;
}

// One run per item at a time, so two people clicking together don't search the same item twice.
const running = new Set<string>();

/** Checks up to MAX_RUN orders (two at a time) and writes them to the sheet. */
export async function runJpChecks(orders: Order[]): Promise<{ results: CheckResult[]; skipped: number; failed: string[]; tab?: string }> {
  const todo = orders.filter((o) => o.ebayItemId && !running.has(o.ebayItemId)).slice(0, MAX_RUN);
  todo.forEach((o) => running.add(o.ebayItemId));
  const results: CheckResult[] = [];
  const failed: string[] = [];
  try {
    const overrides = await keywordOverrides().catch(() => new Map<string, string>());
    for (let i = 0; i < todo.length; i += 2) {
      const batch = await Promise.allSettled(todo.slice(i, i + 2).map((o) => checkOrder(o, overrides.get(o.ebayItemId))));
      batch.forEach((b, j) => (b.status === "fulfilled" ? results.push(b.value) : failed.push(todo[i + j].item)));
    }
    const tab = results.length ? (await writeResults(results)).tab : undefined;
    return { results, skipped: orders.length - todo.length, failed, tab };
  } finally {
    todo.forEach((o) => running.delete(o.ebayItemId));
  }
}
