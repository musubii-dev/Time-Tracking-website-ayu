import "server-only";
import { JWT } from "google-auth-library";
import { dateKey } from "./config";
import { credentials } from "./sheets";

// Antique Ledger, "purchasd" tab: one row per bought item. Found by tab id, so a rename doesn't break it.
const LEDGER_ID = process.env.LEDGER_SHEET_ID || "1n5kEFHYC5Zsgio1b6H7n4gqLgucQun-o6FgdIkmSHRQ";
const LEDGER_TAB_ID = Number(process.env.LEDGER_TAB_ID || 654489094);

type Cell = string | number | boolean;

/** Ledger header (row 2, English) → Sold Log header to copy from. Headers not listed copy the same name. */
const FROM_SOLD_LOG: Record<string, string> = {
  "in charged of": "in charge of",
  prosessor: "processor",
  products_id: "product_id",
};
// Never written: filled by the ledger's own formulas or by hand ("moved" and "Tracking number" stay as they are).
const SKIP = new Set(["moved", "tracking number", "in charged of", "photo url", "purl", "taken date", "price", "photo status", "invoice seller", "memo"]);

const key = (h: unknown) => String(h ?? "").trim().toLowerCase();

/** Google Sheets date serial for a YYYY-MM-DD date. */
const serial = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86_400_000 + 25569;

const EC_SITE: [RegExp, string][] = [
  [/jp\.mercari\.com/i, "メルカリ - Merukari"],
  [/paypayfleamarket/i, "Paypay - Paypay"],
  [/auctions?\.yahoo\.co\.jp/i, "ヤフオク - Yahoo Auction"],
];

/** Column index → value for one ledger row, from the Sold Log row (by header name). Pure, so it is tested. */
export function ledgerCells(head: string[], soldLog: Record<string, Cell>, buyer: string, today: string): [number, Cell][] {
  const sl = Object.fromEntries(Object.entries(soldLog).map(([k, v]) => [key(k), v]));
  const out: [number, Cell][] = [];
  head.map(key).forEach((h, i) => {
    if (!h || SKIP.has(h)) return;
    let v: Cell | undefined = h === "purchased by" ? buyer : sl[FROM_SOLD_LOG[h] ?? h];
    if (h === "purchase date" && !v) v = serial(today);
    if (h === "prosessor") v = buyer; // Processor = Purchased by
    if (h === "ec site" && !v) v = EC_SITE.find(([re]) => re.test(String(sl["purchase url"] ?? "")))?.[1];
    if (v !== undefined && v !== "") out.push([i, v]);
  });
  return out;
}

/**
 * Adds (or updates) the bought item's row in the ledger, copied from its Sold Log row.
 * Row match: same SKU; otherwise the first empty row. Values go in RAW; "In Charged of" gets the tab's XLOOKUP formula.
 */
export async function reportToLedger(soldLog: Record<string, Cell>, buyer: string): Promise<{ row: number; added: boolean }> {
  const creds = credentials();
  if (!creds) throw new Error("Google is not connected.");
  const jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${LEDGER_ID}`;
  const meta = await jwt.request<{ sheets: { properties: { sheetId: number; title: string } }[] }>({
    url: `${base}?fields=sheets.properties(sheetId,title)`,
  });
  const title = meta.data.sheets.find((s) => s.properties.sheetId === LEDGER_TAB_ID)?.properties.title;
  if (!title) throw new Error("Ledger tab not found.");
  const q = `'${title.replace(/'/g, "''")}'`;
  const res = await jwt.request<{ values?: string[][] }>({ url: `${base}/values/${encodeURIComponent(`${q}!A1:Z`)}` });
  const rows = res.data.values ?? [];
  const head = (rows[1] ?? []).map(key); // row 1 Japanese, row 2 English
  const col = (h: string) => head.indexOf(h);
  const skuCol = col("sku");
  if (skuCol < 0) throw new Error('The ledger has no "SKU" column.');

  const sku = String(soldLog["SKU"] ?? "").trim();
  // Same SKU already reported: update that row. Else the first row with no SKU and no tracking number.
  let row = sku ? rows.findIndex((r, i) => i >= 2 && String(r[skuCol] ?? "").trim() === sku) : -1;
  const added = row < 0;
  if (added) {
    const tr = col("tracking number");
    row = rows.findIndex((r, i) => i >= 2 && !String(r[skuCol] ?? "").trim() && (tr < 0 || !String(r[tr] ?? "").trim()));
    if (row < 0) row = rows.length;
  }
  const n = row + 1;

  const data = ledgerCells(head, soldLog, buyer, dateKey()).map(([i, v]) => ({
    range: `${q}!${String.fromCharCode(65 + i)}${n}`,
    values: [[v]],
  }));
  await jwt.request({ url: `${base}/values:batchUpdate`, method: "POST", data: { valueInputOption: "RAW", data } });

  const ic = col("in charged of"), pc = col("products_id");
  if (ic >= 0 && pc >= 0) {
    const L = (i: number) => String.fromCharCode(65 + i);
    await jwt.request({
      url: `${base}/values/${encodeURIComponent(`${q}!${L(ic)}${n}`)}?valueInputOption=USER_ENTERED`,
      method: "PUT",
      data: { values: [[`=XLOOKUP(${L(pc)}${n},'Value Checker/F'!A:A,'Value Checker/F'!D:D)`]] },
    });
  }
  return { row: n, added };
}
