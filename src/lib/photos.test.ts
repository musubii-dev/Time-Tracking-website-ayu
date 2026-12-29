import { test } from "node:test";
import assert from "node:assert/strict";
import { mercariPhoto } from "./photos";

test("Mercari photo comes from the item id in any text", () => {
  assert.equal(
    mercariPhoto("Sheet: https://jp.mercari.com/item/m85281673876 · bid"),
    "https://static.mercdn.net/item/detail/orig/photos/m85281673876_1.jpg",
  );
  assert.equal(mercariPhoto("https://auctions.yahoo.co.jp/jp/auction/w1248008180"), null);
});
