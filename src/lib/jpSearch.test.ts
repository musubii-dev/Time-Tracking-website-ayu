import { test } from "node:test";
import assert from "node:assert/strict";
import { operationFromTitle, rankFound, squash, titleMatcher, type Found } from "./jpSearch";
import { money } from "./jpRun";

test("titles match the keyword across width, case and hyphens; accessories are left out", () => {
  const m = titleMatcher("TCM-500");
  assert.equal(squash("ＴＣＭ－５００"), "tcm500");
  assert.ok(m("SONY カセットレコーダー tcm500 本体"));
  assert.ok(!m("TCM-500 取扱説明書"));
  assert.ok(!m("TCM-400 カセット"));
  const ss = titleMatcher("ストロベリー・スウィッチブレイド CD");
  assert.ok(!ss("V.A. / HITS '80s [CD] 1998年 a-ha/ストロベリー・スウィッチブレイド/他"), "compilation left out");
  assert.ok(ss("ストロベリー・スウィッチブレイド ふたりのイエスタデイ 帯付 CD"));
  assert.ok(titleMatcher("V.A. HITS 80s CD")("V.A. / HITS '80s [CD]"), "unless asked for");
});

test("working status from the title", () => {
  assert.match(operationFromTitle("動作品 TCM-500"), /^Working/);
  assert.match(operationFromTitle("通電確認済 TCM-500"), /UNTESTED/);
  assert.match(operationFromTitle("ジャンク TCM-500"), /^JUNK/);
});

const f = (over: Partial<Found>): Found => ({
  platform: "Mercari", url: "u", title: "t", price: 1000, shipping: 0, condition: "Good", type: "Fixed price", operation: "Not stated", ...over,
});

test("ranking: working beats cheaper power-on-only Poor; junk last; buy-now before bid; New only for new orders", () => {
  const working = f({ url: "w", price: 4100, condition: "Fair", operation: "Working (title)" });
  const poor = f({ url: "p", price: 1480, condition: "Poor", operation: "Powers on only; rest UNTESTED (title)" });
  const junk = f({ url: "j", price: 500, operation: "JUNK / UNTESTED (title)" });
  assert.deepEqual(rankFound([junk, poor, working], { newOnly: false }).map((x) => x.url), ["w", "p", "j"]);
  const bid = f({ url: "b", price: 900, type: "Bid only – ends 1/2 20:00, 0 bids" });
  assert.deepEqual(rankFound([bid, f({ url: "n" })], { newOnly: false }).map((x) => x.url), ["n", "b"]);
  assert.deepEqual(rankFound([f({ url: "g" }), f({ url: "new", condition: "New" })], { newOnly: true }).map((x) => x.url), ["new"]);
});

test("money follows the Sold Log: each yen of cost lowers w/Tax by 0.92; max buy keeps w/Tax at the shipping fee", () => {
  const m = money({ profit: 17943, profitTax: 18265, total: 0, estShip: 1797 }); // Canon A3100 row
  assert.equal(m.wTax(12500), 6765);
  assert.equal(m.profit(12500), 5443);
  assert.ok(m.wTax(m.maxBuy) >= 1797 && m.wTax(m.maxBuy + 2) < 1797);
});
