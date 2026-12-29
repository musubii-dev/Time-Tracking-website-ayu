import { test } from "node:test";
import assert from "node:assert/strict";
import { newestTab, parseBestPickRows, parseRows, profitAfter, rankPicks } from "./jpPicks";

const header = ["Platform", "JP Keyword", "eBay Reference", "Original Sourcing Price (JPY)", "x", "y", "z", "Availability Status", "Qualifying Listings", "Links", "Prices (JPY)", "Conditions", "Types", "Operations", "Notes"];

test("newest JP Availability tab wins, and (2) beats the plain run that day", () => {
  assert.equal(
    newestTab(["Item Input", "JP Availability 2026-11-24", "JP Availability 2026-11-24 (2)", "JP Availability 2026-10-01 (3)"]),
    "JP Availability 2026-11-24 (2)",
  );
  assert.equal(newestTab(["Item Input"]), null);
  assert.equal(newestTab(["JP Availability 2026-11-24 (2)", "JP Impv Sourcing 2026-12-30"]), "JP Impv Sourcing 2026-12-30");
  assert.equal(newestTab(["JP Availability 2026-11-24 (2)", "JP Best Pick 2026-12-30", "Settings"]), "JP Best Pick 2026-12-30");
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
  assert.equal(profitAfter(18265, 12500), 6765); // Canon A3100 row: Sold Log w/Tax at ¥12,500 cost
});

test("a clean listing beats cheaper ones with stated problems; over-budget goes last", () => {
  const l = (price: number, operation: string, condition = "Good", type = "Fixed price") =>
    ({ platform: "Mercari", url: `u${price}`, price, condition, type, operation, rank: 0 });
  const ranked = rankPicks([l(2000, "ISSUE: cracked"), l(30000, "Working"), l(9000, "Not stated", "Fair"), l(9500, "Working")], 15000);
  assert.deepEqual(ranked.map((r) => r.price), [9500, 9000, 30000, 2000]);
});

test("JP Best Pick rows: best link, sheet placeholders ignored, runner-up parsed, NO MATCH kept", () => {
  const h = ["JP Keyword", "eBay Reference", "Verdict", "Best Link", "Platform", "Type", "Condition", "Operation", "Price (JPY)", "Domestic Shipping (JPY)", "Total Cost (JPY)", "Profit w/ Tax (JPY)", "Why This One", "Runner-up", "Notes"];
  const rows = parseBestPickRows([
    h,
    ["kw", "https://www.ebay.com/itm/800954199712", "CHECK", "https://jp.mercari.com/item/m70421586870", "Mercari", "Fixed price", "Good", "Working", "¥36,800", "¥0", "¥36,800", "SET TAX", "Cheapest clean set", "Yahoo! Auctions · ¥28,600 BIN + ¥2,180 shipping · Fair · working · https://auctions.yahoo.co.jp/jp/auction/s1257741086", "Ask about box"],
    ["kw", "https://www.ebay.com/itm/800902081504", "NO MATCH", "", "", "", "", "", "", "", "", "", "No complete copy", "", ""],
  ]);
  const a = rows.get("800954199712")!;
  assert.deepEqual([a.verdict, a.best?.price, a.profitTax, a.runnerUp?.price, a.runnerUp?.condition], ["CHECK", 36800, null, 28600, "Fair"]);
  assert.equal(a.why, "Cheapest clean set · Ask about box");
  const b = rows.get("800902081504")!;
  assert.deepEqual([b.verdict, b.best, b.runnerUp], ["NO MATCH", null, null]);
});
