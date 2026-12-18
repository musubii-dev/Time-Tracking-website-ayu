import assert from "node:assert/strict";
import { test } from "node:test";
import { dueStages, parseBidEnd, findThread, orderThreads } from "./alerts";

const HOUR = 3_600_000;
const start = new Date("2026-12-18T00:00:00Z").getTime();
const cancel = [
  { id: "new", at: start },
  { id: "18h", at: start + 18 * HOUR },
  { id: "24h", at: start + 24 * HOUR },
];

test("cancel stages fire at 0h, 18h and 24h, once each", () => {
  assert.deepEqual(dueStages(cancel, [], new Date(start)), ["new"]);
  assert.deepEqual(dueStages(cancel, ["new"], new Date(start + 18 * HOUR - 60_000)), []);
  assert.deepEqual(dueStages(cancel, ["new"], new Date(start + 18 * HOUR)), ["18h"]);
  assert.deepEqual(dueStages(cancel, ["new", "18h"], new Date(start + 24 * HOUR - 1)), []);
  assert.deepEqual(dueStages(cancel, ["new", "18h"], new Date(start + 24 * HOUR)), ["24h"]);
  // First seen late: every passed stage is due; the caller sends only the latest.
  assert.deepEqual(dueStages(cancel, [], new Date(start + 30 * HOUR)), ["new", "18h", "24h"]);
});

test("bid end is read in Japan time", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(parseBidEnd("bid end 12/20 21:00", now)?.toISOString(), "2026-12-20T12:00:00.000Z");
  assert.equal(parseBidEnd("Bid ends 1/2 9:30", now)?.toISOString(), "2027-01-02T00:30:00.000Z");
  assert.equal(parseBidEnd("bid on Yahoo", now), null);
  assert.equal(parseBidEnd("bid end 13/40 25:00", now), null);
});

test("finds the order's thread, open or archived", async () => {
  process.env.DISCORD_CHANNEL_ID = "1";
  process.env.DISCORD_THREAD_CHANNEL_IDS = "9";
  const replies: Record<string, unknown> = {
    "/channels/1": { guild_id: "7" },
    "/guilds/7/threads/active": { threads: [{ id: "a", name: "08-11111-22222 Ayu" }] },
    "/channels/9/threads/archived/public?limit=100": { threads: [{ id: "b", name: "Order 12-33333-44444" }] },
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) =>
    Response.json(replies[url.replace("https://discord.com/api/v10", "")])) as typeof fetch;
  try {
    const threads = await orderThreads();
    assert.equal(findThread(threads, "08-11111-22222"), "a");
    assert.equal(findThread(threads, "12-33333-44444"), "b");
    assert.equal(findThread(threads, "99-00000-00000"), undefined);
  } finally {
    globalThis.fetch = realFetch;
  }
});
