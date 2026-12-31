import "server-only";
import { requestScope } from "./background";
import { JWT } from "google-auth-library";
import { dateKey } from "./config";

/** One sourcing purchase: an item bought from a Japanese shop for an eBay order. */
export type Order = {
  orderId: string; // eBay order number
  date: string | null; // purchase date, YYYY-MM-DD
  soldDate: string | null; // eBay sold date, YYYY-MM-DD
  supplier: string; // EC site (Mercari, Yahoo Auction, Amazon…)
  item: string;
  category: string;
  quantity: number;
  unitPrice: number;
  total: number; // product cost (JPY)
  status: string;
  url: string | null; // purchase URL
  orderUrl: string | null; // eBay order page
  owner: string; // in charge of
  sourceBy: string | null; // buy-by deadline, YYYY-MM-DD
  shipBy: string | null; // ship-by deadline, YYYY-MM-DD
  ebayItemId: string;
  jpKeyword: string;
  sku: string; // purchase id from the SKU cell (m123…, z123…); empty when the cell holds a note
  sheetNote: string; // note typed in the SKU or Purchase Date cell, e.g. "ask to cancel"
  comment: string;
  sourcingType: string; // "Dropship", "Label Only", "Stocked"…
  revenue: number; // JPY
  profit: number; // JPY, from the sheet
  profitTax: number; // JPY, profit with the tax refund ("w/Tax")
  estShip: number; // JPY, "Est. Ship fee"
  estProfit: number; // JPY, "Est. Prfoit" (uses the Est. Ship fee)
  tpca: number; // JPY, T.P.C.A.: the most to pay
};

/** Stable id for one row: an order can hold several items. */
export function orderKey(o: Pick<Order, "orderId" | "ebayItemId">): string {
  return `${o.orderId}|${o.ebayItemId}`;
}

export type OrdersResult = {
  orders: Order[];
  source: "sheet" | "demo";
  error?: string;
  fetchedAt: Date;
};

/** Statuses, in workflow order. */
export const STATUSES = ["To buy", "Label only", "Purchased", "Stocked", "Labeled", "Shipped", "Returned", "Refunded", "Out of stock"];

/** Label for rows with no "In Charge of" name. */
export const UNASSIGNED = "Unassigned";

/** Bought, not refunded, with a product cost: its sheet profit is real (unbought rows show a fake margin). */
export function hasRealProfit(o: Order): boolean {
  return isSpent(o) && o.total > 0 && o.status !== "Refunded" && Boolean(o.soldDate);
}

/** Bought and paid for: counts towards spend. */
export function isSpent(o: Order): boolean {
  return o.status !== "To buy" && o.status !== "Label only" && o.status !== "Out of stock";
}

const CACHE_MS = 60_000;
let cache: { at: number; result: OrdersResult } | null = null;

// Columns we read, by header name (compared lower-case, punctuation removed).
// Only these columns are fetched, so buyer names and addresses never leave the sheet.
const FIELDS = {
  orderId: ["order number", "order id", "order no"],
  sourceBy: ["source by"],
  shipBy: ["ship by"],
  ebayItemId: ["ebay item id"],
  comment: ["comment"],
  purchaseDate: ["purchase date"],
  sku: ["sku"],
  soldDate: ["sold date"],
  supplier: ["ec site", "supplier", "vendor"],
  item: ["identity", "item", "item name"],
  jpItem: ["jp keyword"],
  category: ["category"],
  cost: ["product cost", "total", "amount"],
  url: ["purchase url"],
  orderUrl: ["order url"],
  owner: ["in charge of"],
  sourced: ["sourced"],
  stocked: ["stocked"],
  labeled: ["labeled"],
  shipped: ["shipped"],
  returned: ["returned"],
  refunded: ["refunded"],
  outOfStock: ["out of stock"],
  status: ["status"],
  sourcingType: ["sourcing type"],
  revenue: ["revenue"], // "Revenue (￥)" comes before "Revenue ($)"
  profit: ["profit"],
  profitTax: ["w tax"],
  estShip: ["est ship fee"],
  estProfit: ["est prfoit", "est profit"], // the sheet spells it "Est. Prfoit"
  tpca: ["t p c a"], // T.P.C.A.: Revenue × the target cost rate (AQ2, 67%)
} as const;
type Field = keyof typeof FIELDS;

function norm(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clean(v: unknown): string {
  const s = String(v ?? "").trim();
  return s.startsWith("#") && /^#(N\/A|VALUE!|REF!|DIV\/0!|ERROR!|NAME\?)$/.test(s) ? "" : s;
}

function toNumber(v: string): number {
  if (!v) return 0;
  const negative = /-\s*[¥$]?\s*\d|\(.*\)/.test(v); // "-¥519", "¥-693", "(519)"
  const n = Number(v.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? (negative ? -n : n) : 0;
}

function toBool(v: string): boolean {
  return /^(true|yes|y|1|✓|✔)$/i.test(v.trim());
}

export function toDateKey(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; // M/D/YYYY
  return null;
}

/** "メルカリ - Merukari" → "Merukari"; keeps names without a dash as they are. */
function siteName(v: string): string {
  const parts = v.split(/\s+-\s+/);
  return (parts.length > 1 ? parts[parts.length - 1] : v).trim();
}

/** True when a SKU cell holds a typed note ("waiting buyer answer") rather than a shop item id. */
export function isNoteText(v: string): boolean {
  const t = v.trim();
  if (/^(cancel\w*|wait\w*|bid\w*|answer|reply|respon\w*)$/i.test(t)) return true;
  // Several words with at least one plain word: "ask to cancel" is a note, "z645048784 + m53372919298" is two ids.
  const words = t.split(/\s+/);
  return words.length > 1 && words.some((w) => /^[a-z]{2,}$/i.test(w));
}

function deriveStatus(get: (f: Field) => string): string {
  const explicit = get("status");
  if (explicit) return explicit;
  if (toBool(get("refunded"))) return "Refunded";
  if (toBool(get("returned"))) return "Returned";
  if (toBool(get("outOfStock"))) return "Out of stock";
  if (toBool(get("shipped"))) return "Shipped";
  if (toBool(get("labeled"))) return "Labeled";
  if (toBool(get("stocked"))) return "Stocked";
  if (toBool(get("sourced"))) return "Purchased";
  // Label-only orders need no buying: only a shipping label.
  return norm(get("sourcingType")) === "label only" ? "Label only" : "To buy";
}

/** Finds the header row (the first of the top rows naming an order-number column) and maps fields to columns. */
export function findColumns(topRows: unknown[][]): { headerRow: number; cols: Partial<Record<Field, number>> } | null {
  for (let r = 0; r < topRows.length; r++) {
    const header = topRows[r].map(norm);
    if (!header.some((h) => (FIELDS.orderId as readonly string[]).includes(h))) continue;
    const cols: Partial<Record<Field, number>> = {};
    for (const f of Object.keys(FIELDS) as Field[]) {
      const i = header.findIndex((h) => (FIELDS[f] as readonly string[]).includes(h));
      if (i >= 0) cols[f] = i;
    }
    return { headerRow: r, cols };
  }
  return null;
}

/** Turns data rows into orders. `row[k]` is the value of the k-th fetched field in `fields`. */
export function toOrders(rows: string[][], fields: Field[]): Order[] {
  const idx = Object.fromEntries(fields.map((f, i) => [f, i])) as Partial<Record<Field, number>>;
  const out: Order[] = [];
  for (const row of rows) {
    const get = (f: Field) => (idx[f] === undefined ? "" : clean(row[idx[f]!]));
    const orderId = get("orderId");
    if (!orderId) continue;
    const cost = toNumber(get("cost"));
    const purchaseRaw = get("purchaseDate");
    out.push({
      orderId,
      date: toDateKey(get("purchaseDate")) ?? toDateKey(get("soldDate")),
      soldDate: toDateKey(get("soldDate")),
      supplier: siteName(get("supplier")) || "—",
      item: get("item") || get("jpItem") || "—",
      category: get("category") || "Uncategorized",
      quantity: 1,
      unitPrice: cost,
      total: cost,
      status: deriveStatus(get),
      url: /^https?:\/\//.test(get("url")) ? get("url") : null,
      orderUrl: /^https?:\/\//.test(get("orderUrl")) ? get("orderUrl") : null,
      owner: get("owner"),
      sourceBy: toDateKey(get("sourceBy")),
      shipBy: toDateKey(get("shipBy")),
      ebayItemId: get("ebayItemId"),
      jpKeyword: get("jpItem"),
      sku: isNoteText(get("sku")) ? "" : get("sku"),
      sheetNote: [purchaseRaw && !toDateKey(purchaseRaw) ? purchaseRaw : "", isNoteText(get("sku")) ? get("sku") : ""]
        .filter(Boolean)
        .join(" · "),
      comment: get("comment"),
      sourcingType: get("sourcingType"),
      revenue: toNumber(get("revenue")),
      profit: toNumber(get("profit")),
      profitTax: toNumber(get("profitTax")),
      estShip: toNumber(get("estShip")),
      estProfit: toNumber(get("estProfit")),
      tpca: toNumber(get("tpca")),
    });
  }
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.orderId.localeCompare(a.orderId));
}

function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function credentials(): { client_email: string; private_key: string } | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const json = JSON.parse(text);
  return { client_email: json.client_email, private_key: json.private_key };
}

async function fetchSheet(): Promise<Order[]> {
  const creds = credentials();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!creds || !sheetId) throw new Error("not-configured");
  const tab = process.env.GOOGLE_SHEET_TAB || "orders";
  const quoted = `'${tab.replace(/'/g, "''")}'`;
  const jwt = new JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}`;

  // 1) Read the top rows to find the header row and the columns we need.
  const top = await jwt.request<{ values?: string[][] }>({
    url: `${base}/values/${encodeURIComponent(`${quoted}!A1:ZZ6`)}`,
  });
  const found = findColumns(top.data.values ?? []);
  if (!found || found.cols.orderId === undefined) {
    throw new Error(`No "Order Number" header found in the first rows of the "${tab}" tab.`);
  }

  // 2) Fetch only those columns, from the row below the header.
  const fields = Object.keys(found.cols) as Field[];
  const first = found.headerRow + 2;
  const params = new URLSearchParams();
  for (const f of fields) {
    const c = colLetter(found.cols[f]!);
    params.append("ranges", `${quoted}!${c}${first}:${c}`);
  }
  params.set("majorDimension", "COLUMNS");
  const res = await jwt.request<{ valueRanges?: { values?: string[][] }[] }>({
    url: `${base}/values:batchGet?${params}`,
  });
  const columns = (res.data.valueRanges ?? []).map((vr) => vr.values?.[0] ?? []);
  const height = Math.max(0, ...columns.map((c) => c.length));
  const rows = Array.from({ length: height }, (_, r) => columns.map((c) => c[r] ?? ""));
  return toOrders(rows, fields);
}

/** EC site dropdown value for a listing URL, as the Sold Log and the ledger write it. */
const EC_SITE: [RegExp, string][] = [
  [/mercari\.com\/shops/i, "メルカリショップ - Merukari Shop"],
  [/jp\.mercari\.com/i, "メルカリ - Merukari"],
  [/paypayfleamarket/i, "Paypay - Paypay"],
  [/auctions?\.yahoo\.co\.jp/i, "ヤフオク - Yahoo Auction"],
];
export const ecSiteFromUrl = (url: string) => EC_SITE.find(([re]) => re.test(url))?.[1] ?? "";

/** Purchase id from a listing URL: Mercari m…, Mercari Shops product id, Yahoo auction id, PayPay z…, Amazon ASIN. */
export function idFromUrl(url: string): string {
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

/**
 * Writes the Purchase URL and SKU (purchase id) of one order into the Sold Log.
 * Finds the row by Order Number + eBay Item Id. Values are written RAW, so nothing typed becomes a formula.
 */
export async function writePurchase(
  o: Pick<Order, "orderId" | "ebayItemId">,
  url: string,
  sku: string,
  cost: number | null = null, // Product Cost; null leaves the cell as it is
): Promise<Record<string, string | number | boolean>> {
  const creds = credentials();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!creds || !sheetId) throw new Error("The Sold Log is not connected.");
  const tab = process.env.GOOGLE_SHEET_TAB || "orders";
  const quoted = `'${tab.replace(/'/g, "''")}'`;
  const jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}`;
  const top = await jwt.request<{ values?: string[][] }>({ url: `${base}/values/${encodeURIComponent(`${quoted}!A1:ZZ6`)}` });
  const found = findColumns(top.data.values ?? []);
  const { orderId: oc, ebayItemId: ic, url: uc, sku: sc, sourced: dc, cost: pc, purchaseDate: fc, supplier: ec } = found?.cols ?? {};
  if (!found || oc === undefined || ic === undefined || uc === undefined || sc === undefined) {
    throw new Error('The Sold Log needs "Order Number", "eBay Item Id", "Purchase URL" and "SKU" columns.');
  }
  const first = found.headerRow + 2;
  const params = new URLSearchParams({ majorDimension: "COLUMNS" });
  params.append("ranges", `${quoted}!${colLetter(oc)}${first}:${colLetter(oc)}`);
  params.append("ranges", `${quoted}!${colLetter(ic)}${first}:${colLetter(ic)}`);
  if (fc !== undefined) params.append("ranges", `${quoted}!${colLetter(fc)}${first}:${colLetter(fc)}`);
  if (ec !== undefined) params.append("ranges", `${quoted}!${colLetter(ec)}${first}:${colLetter(ec)}`);
  const res = await jwt.request<{ valueRanges?: { values?: string[][] }[] }>({ url: `${base}/values:batchGet?${params}` });
  const ranges = (res.data.valueRanges ?? []).map((vr) => vr.values?.[0] ?? []);
  const [ids = [], items = []] = ranges;
  const dates = fc !== undefined ? (ranges[2] ?? []) : [];
  const sites = ec !== undefined ? (ranges[fc !== undefined ? 3 : 2] ?? []) : [];
  const rows = ids.flatMap((v, i) => (clean(v) === o.orderId && clean(items[i]) === o.ebayItemId ? [first + i] : []));
  if (rows.length !== 1) throw new Error(rows.length ? "This order is on several rows; edit it in the sheet." : "Order not found in the Sold Log.");
  const row = rows[0];
  // Bought now: fill Purchase Date with today (JST) when empty. Tracking number is never written.
  const today = dateKey();
  const needsDate = url && fc !== undefined && !clean(dates[row - first]);
  // EC site dropdown, when empty and the URL names a known site.
  const site = url && ec !== undefined && !clean(sites[row - first]) ? ecSiteFromUrl(url) : "";
  await jwt.request({
    url: `${base}/values:batchUpdate`,
    method: "POST",
    data: {
      valueInputOption: "RAW",
      data: [
        { range: `${quoted}!${colLetter(uc)}${row}`, values: [[url]] },
        { range: `${quoted}!${colLetter(sc)}${row}`, values: [[sku]] },
        // Bought: tick "Sourced". A cleared URL leaves the tick as it is.
        ...(url && dc !== undefined ? [{ range: `${quoted}!${colLetter(dc)}${row}`, values: [[true]] }] : []),
        ...(cost !== null && pc !== undefined ? [{ range: `${quoted}!${colLetter(pc)}${row}`, values: [[cost]] }] : []),
        ...(site ? [{ range: `${quoted}!${colLetter(ec!)}${row}`, values: [[site]] }] : []),
      ],
    },
  });
  if (needsDate) {
    // Typed like a person would (M/D/YYYY), so the cell keeps the column's date format.
    const [y, m, d] = today.split("-").map(Number);
    await jwt.request({
      url: `${base}/values/${encodeURIComponent(`${quoted}!${colLetter(fc!)}${row}`)}?valueInputOption=USER_ENTERED`,
      method: "PUT",
      data: { values: [[`${m}/${d}/${y}`]] },
    });
  }
  cache = null;
  // The whole row after the write, by header name, with plain numbers and date serials (for the ledger copy).
  const [head, line] = await Promise.all(
    [found.headerRow + 1, row].map(async (r) => {
      const res = await jwt.request<{ values?: (string | number | boolean)[][] }>({
        url: `${base}/values/${encodeURIComponent(`${quoted}!A${r}:ZZ${r}`)}?valueRenderOption=UNFORMATTED_VALUE`,
      });
      return res.data.values?.[0] ?? [];
    }),
  );
  return Object.fromEntries(head.map((h, i) => [String(h).trim(), line[i] ?? ""]));
}

export async function getOrders(force = false): Promise<OrdersResult> {
  await requestScope();
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.result;
  let result: OrdersResult;
  try {
    result = { orders: await fetchSheet(), source: "sheet", fetchedAt: new Date() };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    result = {
      orders: demoOrders(),
      source: "demo",
      error: message === "not-configured" ? undefined : message,
      fetchedAt: new Date(),
    };
  }
  cache = { at: Date.now(), result };
  return result;
}

export function clearOrdersCache() {
  cache = null;
}

/** Sample data shown until the Google Sheet is connected. */
function demoOrders(): Order[] {
  const sites = ["Merukari", "Yahoo Auction", "Paypay", "Amazon", "Rakuma"];
  const items: [string, string, number][] = [
    ["PSP-3000 Pearl White - unit only", "Video Games & Consoles", 11000],
    ["3DS LL Pink - unit only", "Video Games & Consoles", 18500],
    ["BOSS ME-20 - unit only", "Musical Instruments & Gear", 6500],
    ["YAMAHA YFL-211S - w/case", "Musical Instruments & Gear", 16500],
    ["Switch Lite Turquoise - w/box", "Video Games & Consoles", 14800],
    ["Canon AE-1 Program - body only", "Cameras & Photo", 21000],
    ["Seiko 5 Automatic - watch only", "Jewelry & Watches", 9800],
    ["Pokemon card binder set", "Toys & Hobbies", 7200],
  ];
  const owners = ["Mima", "P'Mae", "Ayu"];
  const statuses = ["Shipped", "Shipped", "Shipped", "Labeled", "Stocked", "Purchased", "Refunded"];
  const orders: Order[] = [];
  const today = new Date();
  let seed = 11;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 80; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - Math.floor(rand() * 170));
    const sold = new Date(d);
    sold.setDate(sold.getDate() - 1 - Math.floor(rand() * 5));
    const [item, category, price] = items[Math.floor(rand() * items.length)];
    const ageDays = (today.getTime() - d.getTime()) / 86400000;
    const status = ageDays < 9 ? "To buy" : ageDays < 14 ? "Purchased" : statuses[Math.floor(rand() * statuses.length)];
    orders.push({
      orderId: `${10 + Math.floor(rand() * 15)}-1${String(3900 + i)}-${String(10000 + Math.floor(rand() * 89999))}`,
      date: d.toISOString().slice(0, 10),
      soldDate: sold.toISOString().slice(0, 10),
      supplier: sites[Math.floor(rand() * sites.length)],
      item,
      category,
      quantity: 1,
      unitPrice: price,
      total: price,
      status,
      url: null,
      orderUrl: null,
      owner: status === "To buy" && rand() < 0.3 ? "" : owners[Math.floor(rand() * owners.length)],
      sourceBy: (() => {
        const by = new Date(sold);
        by.setDate(by.getDate() + 4);
        return by.toISOString().slice(0, 10);
      })(),
      shipBy: status === "Stocked" || status === "Labeled" || status === "Purchased" ? sold.toISOString().slice(0, 10) : null,
      ebayItemId: String(386000000000 + Math.floor(rand() * 999999999)),
      jpKeyword: item.split(" - ")[0],
      sku: "",
      sheetNote:
        status === "To buy" && i % 3 === 0
          ? ["ask to cancel - hard to source", "waiting buyer answer", "bid on Yahoo"][Math.floor((i % 9) / 3)]
          : "",
      comment: "",
      sourcingType: "Dropship",
      revenue: Math.round(price * 1.4),
      profit: Math.round(price * 0.25),
      profitTax: Math.round(price * 0.32),
      estShip: 1797,
      estProfit: 0,
      tpca: 0,
    });
  }
  return orders.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}
