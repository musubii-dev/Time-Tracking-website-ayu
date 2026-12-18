import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOrNight } from "./config";

test("day is 06:00-17:59 Tokyo time", () => {
  assert.equal(dayOrNight(new Date("2026-12-18T21:00:00Z")), "Day"); // 06:00 JST
  assert.equal(dayOrNight(new Date("2026-12-18T08:59:00Z")), "Day"); // 17:59 JST
  assert.equal(dayOrNight(new Date("2026-12-18T09:00:00Z")), "Night"); // 18:00 JST
  assert.equal(dayOrNight(new Date("2026-12-18T20:59:00Z")), "Night"); // 05:59 JST
});
