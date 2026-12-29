import { test } from "node:test";
import assert from "node:assert/strict";
import { newestTab, parseRows, profitAfter, rankPicks } from "./jpPicks";

const header = ["Platform", "JP Keyword", "eBay Reference", "Original Sourcing Price (JPY)", "x", "y", "z", "Availability Status", "Qualifying Listings", "Links", "Prices (JPY)", "Conditions", "Types", "Operations", "Notes"];

test("newest JP Availability tab wins, and (2) beats the plain run that day", () => {
  assert.equal(
    newestTab(["Item Input", "JP Availability 2026-11-24", "JP Availability 2026-11-24 (2)", "JP Availability 2026-10-01 (3)"]),
    "JP Availability 2026-11-24 (2)",
  );
  assert.equal(newestTab(["Item Input"]), null);
  assert.equal(newestTab(["JP Availability 2026-11-24 (2)", "JP Impv Sourcing 2026-12-30"]), "JP Impv Sourcing 2026-12-30");
});

test("multi-line cells become one listing per line, grouped by eBay item id", () => {
  const { byItem, status } = parseRows([
    header,
    ["Mercari", "kw", "https://www.ebay.com/itm/388123912513", "", "", "", "", "LIMITED", "1", "https://jp.mercari.com/item/m1", "¥18,000", "Good", "Fixed price", "Not stated", ""],
    ["Yahoo! Auctions", "kw", "https://www.ebay.com/itm/388123912513", "", "", "", "", "LIMITED", "2", "https://a/z1\nhttps://a/v2", "¥11,800\n¥2,080", "Worn\nPoor", "Fixed price\nBid only – ends 11/28 22:02, 2 bids", "Powers on only; rest UNTESTED\nWorking; ISSUE: cracked", ""],
  ]);
  const list = byItem.get("388123912513")!;
  assert.equal(list.length, 3);
  assert.deepEqual([list[1].price, list[2].condition, list[2].rank], [11800, "Poor", 1]);
  assert.equal(status.get("388123912513"), "Mercari: LIMITED · Yahoo! Auctions: LIMITED");
});

test("profit after buying adds back the 10% tax refund on the price", () => {
  assert.equal(profitAfter(15046, 11000), 15046 - 11000 + 1000);
});

test("a clean listing beats cheaper ones with stated problems; over-budget goes last", () => {
  const l = (price: number, operation: string, condition = "Good", type = "Fixed price") =>
    ({ platform: "Mercari", url: `u${price}`, price, condition, type, operation, rank: 0 });
  const ranked = rankPicks([l(2000, "ISSUE: cracked"), l(30000, "Working"), l(9000, "Not stated", "Fair"), l(9500, "Working")], 15000);
  assert.deepEqual(ranked.map((r) => r.price), [9500, 9000, 30000, 2000]);
});
