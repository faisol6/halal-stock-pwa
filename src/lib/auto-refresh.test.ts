import assert from "node:assert/strict";
import test from "node:test";
import { AUTO_REFRESH, nextDelayMs, pauseReason, watchlistIntervalMs } from "./auto-refresh.ts";

test("polls only while the market is open and the window is visible", () => {
  assert.equal(pauseReason({ visible: true, marketOpen: true }), null);
  assert.equal(pauseReason({ visible: false, marketOpen: true }), "HIDDEN");
  assert.equal(pauseReason({ visible: true, marketOpen: false }), "MARKET_CLOSED");
  assert.equal(pauseReason({ visible: false, marketOpen: false }), "MARKET_CLOSED");
});

test("15 seconds normally, doubling after failures up to 2 minutes", () => {
  assert.equal(nextDelayMs(0), 15_000);
  assert.equal(nextDelayMs(1), 30_000);
  assert.equal(nextDelayMs(2), 60_000);
  assert.equal(nextDelayMs(3), 120_000);
  assert.equal(nextDelayMs(50), AUTO_REFRESH.maxBackoffMs);
  assert.equal(nextDelayMs(-1), 15_000);
});

test("long watchlists refresh every minute instead of every 15 seconds", () => {
  assert.equal(watchlistIntervalMs(6), 15_000);
  assert.equal(watchlistIntervalMs(20), 15_000);
  assert.equal(watchlistIntervalMs(21), 60_000);
});
