import assert from "node:assert/strict";
import { test } from "node:test";
import { blankRow, inUse, ledgerCells } from "./ledger";
import { idFromUrl } from "./sheets";

const HEAD = ["moved", "Tracking number", "Purchase Date", "SKU", "products_id", "Category", "Keyword", "Identity", "JP Keyword", "Appendix", "Purchase URL", "Sourcing Type", "Receiver", "EC site", "Memo", "Product Cost", "Comment", "In Charged of", "Purchased by", "Prosessor", "Photo URL", "PURL"];

test("ledger row copies the Sold Log row by header", () => {
  const cells = Object.fromEntries(
    ledgerCells(HEAD, { "Tracking number": 647031241732, SKU: "m32322508047", product_id: "01JP4", Identity: "WI-1000X - unit only", "Purchase URL": "https://jp.mercari.com/item/m32322508047", "Product Cost": 4900, "In Charge of": "Mima", Processor: "Mima" }, "Pmae", "2026-01-02"),
  );
  assert.equal(cells[1], undefined, "Tracking number left alone");
  assert.equal(cells[2], 46024, "today as a date serial when the Sold Log has no purchase date");
  assert.equal(cells[3], "m32322508047");
  assert.equal(cells[4], "01JP4", "products_id ← product_id");
  assert.equal(cells[13], "メルカリ - Merukari", "EC site from the URL");
  assert.equal(cells[15], 4900);
  assert.equal(cells[18], "Pmae", "Purchased by = who saved it");
  assert.equal(cells[19], "Pmae", "Processor = Purchased by");
  assert.equal(cells[0], undefined, "moved left alone");
  assert.equal(cells[17], undefined, "In Charged of is the sheet's formula");
});

test("purchase id from a listing URL", () => {
  assert.equal(idFromUrl("https://jp.mercari.com/item/m32322508047"), "m32322508047");
  assert.equal(idFromUrl("https://auctions.yahoo.co.jp/jp/auction/v1213005169"), "v1213005169");
  assert.equal(idFromUrl("https://paypayfleamarket.yahoo.co.jp/item/z536738350"), "z536738350");
  assert.equal(idFromUrl("https://example.com/x"), "");
});

test("cost preview follows the Sold Log formulas", async () => {
  const { previewCost } = await import("./costPreview");
  // Row from the sheet: Revenue ¥19,600, no cost yet, Est. Prfoit ¥15,235, w/Tax ¥17,209, T.P.C.A. ¥13,132.
  const base = { revenue: 19600, cost: 0, estProfit: 15235, wTax: 17209, tpca: 13132 };
  const p = previewCost(base, 15000);
  assert.equal(p.estProfit, 235);
  assert.equal(p.wTax, 17209 - 13800);
  assert.equal(Math.round(p.pcr! * 100), 77);
  assert.equal(p.overBudget, true);
  assert.equal(previewCost(base, 13132).overBudget, false, "at the budget is fine");
});

test("a new purchase goes after the last row in use, never into a set-up row", () => {
  const head = ["moved", "tracking number", "purchase date", "sku", "products_id", "purchased by", "in charged of"];
  const rows = [
    ["B2019"], head,
    ["FALSE", "", "12/31/2026", "m1", "m1", "Mima", "Mima"],
    ["FALSE", "", "12/31/2026", "", "m82600545531", "P'Mae", "#N/A"], // being filled, no SKU yet
    ["FALSE", "", "12/31/2026", "", "", "P'Mae", "#N/A"], // set up ahead by P'Mae
    ["FALSE", "", "12/31/2026", "", "", "", "#N/A"],
    ["FALSE", "", "12/31/2026", "", "", "", "#N/A"],
  ];
  assert.equal(blankRow(rows, head), 5);
  assert.equal(blankRow(rows.slice(0, 2), head), 2);
  assert.ok(inUse(rows[4], head), "a name in Purchased by claims the row");
  assert.ok(!inUse(rows[5], head) && !inUse(undefined, head));
});

test("Mercari Shops: 6-character SKU and the Shops EC site", () => {
  const url = "https://jp.mercari.com/shops/product/2JatD5cxq5ohGDZsUWkqav";
  assert.equal(idFromUrl(url), "2JatD5");
  const head = ["sku", "purchase url", "ec site"];
  const cells = new Map(ledgerCells(head, { SKU: "2JatD5", "Purchase URL": url, "EC site": "" }, "Ayu", "2026-12-31"));
  assert.equal(cells.get(2), "メルカリショップ - Merukari Shop");
});
