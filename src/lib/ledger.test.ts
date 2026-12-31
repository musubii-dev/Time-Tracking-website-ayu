import assert from "node:assert/strict";
import { test } from "node:test";
import { ledgerCells } from "./ledger";
import { idFromUrl } from "./sheets";

const HEAD = ["moved", "Tracking number", "Purchase Date", "SKU", "products_id", "Category", "Keyword", "Identity", "JP Keyword", "Appendix", "Purchase URL", "Sourcing Type", "Receiver", "EC site", "Memo", "Product Cost", "Comment", "In Charged of", "Purchased by", "Prosessor", "Photo URL", "PURL"];

test("ledger row copies the Sold Log row by header", () => {
  const cells = Object.fromEntries(
    ledgerCells(HEAD, { "Tracking number": 647031241732, SKU: "m32322508047", product_id: "01JP4", Identity: "WI-1000X - unit only", "Purchase URL": "https://jp.mercari.com/item/m32322508047", "Product Cost": 4900, "In Charge of": "Mima", Processor: "" }, "Pmae", "2026-01-02"),
  );
  assert.equal(cells[1], 647031241732);
  assert.equal(cells[2], 46024, "today as a date serial when the Sold Log has no purchase date");
  assert.equal(cells[3], "m32322508047");
  assert.equal(cells[4], "01JP4", "products_id ← product_id");
  assert.equal(cells[13], "メルカリ - Merukari", "EC site from the URL");
  assert.equal(cells[15], 4900);
  assert.equal(cells[18], "Pmae", "Purchased by = who saved it");
  assert.equal(cells[19], "Pmae", "Processor falls back to the buyer");
  assert.equal(cells[0], undefined, "moved left alone");
  assert.equal(cells[17], undefined, "In Charged of is the sheet's formula");
});

test("purchase id from a listing URL", () => {
  assert.equal(idFromUrl("https://jp.mercari.com/item/m32322508047"), "m32322508047");
  assert.equal(idFromUrl("https://auctions.yahoo.co.jp/jp/auction/v1213005169"), "v1213005169");
  assert.equal(idFromUrl("https://paypayfleamarket.yahoo.co.jp/item/z536738350"), "z536738350");
  assert.equal(idFromUrl("https://example.com/x"), "");
});
