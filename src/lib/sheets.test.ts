import { test } from "node:test";
import assert from "node:assert/strict";
import { toOrders } from "./sheets";

test("label-only rows need shipping, not sourcing", () => {
  const fields = ["orderId", "sourcingType", "sourced", "labeled", "shipped"] as const;
  const status = (row: string[]) => toOrders([row], [...fields])[0].status;
  assert.equal(status(["1", "Label Only", "", "FALSE", "FALSE"]), "Label only");
  assert.equal(status(["1", "Label Only", "", "TRUE", "FALSE"]), "Labeled");
  assert.equal(status(["1", "Label Only", "", "TRUE", "TRUE"]), "Shipped");
  assert.equal(status(["1", "Dropship", "FALSE", "FALSE", "FALSE"]), "To buy");
});

test("reads profit columns, including both styles of negative yen", () => {
  const fields = ["orderId", "revenue", "profit", "profitTax"] as const;
  const [o] = toOrders([["1", "¥16,517", "¥-1,809", "-¥519"]], [...fields]);
  assert.deepEqual([o.revenue, o.profit, o.profitTax], [16517, -1809, -519]);
});
