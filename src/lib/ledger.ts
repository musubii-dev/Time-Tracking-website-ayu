import "server-only";
import { JWT } from "google-auth-library";
import { dateKey } from "./config";
import { credentials, ecSiteFromUrl } from "./sheets";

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

/** Column index → value for one ledger row, from the Sold Log row (by header name). Pure, so it is tested. */
export function ledgerCells(head: string[], soldLog: Record<string, Cell>, buyer: string, today: string): [number, Cell][] {
  const sl = Object.fromEntries(Object.entries(soldLog).map(([k, v]) => [key(k), v]));
  const out: [number, Cell][] = [];
  head.map(key).forEach((h, i) => {
    if (!h || SKIP.has(h)) return;
    let v: Cell | undefined = h === "purchased by" ? buyer : sl[FROM_SOLD_LOG[h] ?? h];
    if (h === "purchase date" && !v) v = serial(today);
    if (h === "prosessor") v = buyer; // Processor = Purchased by
    if (h === "ec site" && !v) v = ecSiteFromUrl(String(sl["purchase url"] ?? "")) || v;
    if (v !== undefined && v !== "") out.push([i, v]);
  });
  return out;
}

/**
 * Adds (or updates) the bought item's row in the ledger, copied from its Sold Log row.
 * Row match: same SKU; otherwise the first empty row. Values go in RAW; "In Charged of" gets the tab's XLOOKUP formula.
 */
// Cells people fill when they log a purchase. A row with any of them, or a name in "Purchased by"
// (rows staff set up ahead with their name), is in use. Formula cells (#N/A) don't count.
const IN_USE = ["sku", "products_id", "category", "keyword", "identity", "jp keyword", "purchase url", "ec site", "memo", "product cost", "comment", "purchased by", "prosessor"];

/** 0-based index of the first row after the last row in use: never a row someone already filled or set up. */
export function blankRow(rows: Cell[][], head: string[]): number {
  for (let i = rows.length - 1; i >= 2; i--) if (inUse(rows[i], head)) return i + 1;
  return 2;
}

export function inUse(row: Cell[] | undefined, head: string[]): boolean {
  return IN_USE.some((h) => {
    const c = head.indexOf(h);
    return c >= 0 && String(row?.[c] ?? "").trim() !== "";
  });
}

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
  // Same SKU already reported: update that row. Else the first blank row after the last one in use.
  let row = sku ? rows.findIndex((r, i) => i >= 2 && String(r[skuCol] ?? "").trim() === sku) : -1;
  const added = row < 0;
  if (added) row = blankRow(rows, head);
  let n = row + 1;
  // Someone may be typing in the sheet right now: read the chosen row again just before writing,
  // and move further down while it has been filled or claimed since the first read.
  for (let tries = 0; added; tries++) {
    const now = await jwt.request<{ values?: string[][] }>({ url: `${base}/values/${encodeURIComponent(`${q}!A${n}:Z${n}`)}` });
    if (!inUse(now.data.values?.[0], head)) break;
    if (tries >= 5) throw new Error("The ledger is busy (rows keep filling up). Try Save again in a minute.");
    n++;
  }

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
