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
  const oc = titleMatcher("オシアナス OCW-S100");
  assert.ok(!oc("良品 カシオ オシアナス OCW-S100 純正コマ 5コマ ブラックカラー 18ｍｍ用"), "watch links are not the watch");
  assert.ok(!oc("オシアナス OCW-S100 交換用ベルト"));
  assert.ok(oc("カシオ オシアナス OCW-S100 電波ソーラー 余りコマ2コマ付"), "spare links included with the watch is fine");
  assert.ok(oc("稼働品 CASIO OCEANUS オシアナス OCW-S100 チタン"));
  const so = titleMatcher("すーぱーそに子 スペースポリス -ブラック");
  assert.ok(!so("すーぱーそに子 フィギュア スペースポリス ~ブラック&ブルーver.~ 未開封"), "excluded word");
  assert.ok(so("すーぱーそに子 スペースポリスver. フィギュア タイトー"));
  const oce = titleMatcher("OCW-S100 -m55968727547");
  assert.ok(oce("CASIO OCEANUS オシアナス OCW-S100-1AJF 腕時計"), "model with its suffix");
  assert.ok(!oce("【良品】 CASIOカシオ OCEANUS Manta OCW-S1000"), "S100 is not S1000");
  assert.ok(!oce("No674□OCW-S100☆新品カシオ 裏フタパッキン・Oリング"), "case-back gasket");
  assert.ok(!oce("【カシオ製】OCW-S1000,OCW-S1100用アジャストコマ"), "band links");
  assert.ok(!oce("CASIO OCEANUS OCW-S100-1AJF", "https://jp.mercari.com/item/m55968727547"), "excluded by listing id");
  assert.ok(titleMatcher("OCW-S100-1AJF")("カシオ OCW S100 1AJF"), "spaces instead of hyphens");
  const sp = titleMatcher("スノーピーク ST-032FW");
  assert.ok(!sp("スノーピーク 焚火台L フローガ L ST-032FW ペレット用　ロストル"), "grate for the fire pit is not the fire pit");
  assert.ok(sp("スノーピーク フローガ L ST-032FW 新品未使用"));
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
