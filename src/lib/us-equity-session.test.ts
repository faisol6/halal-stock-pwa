import assert from "node:assert/strict";
import test from "node:test";

import { isUsEquityMarketOpen, usEquityHolidays } from "./us-equity-session.ts";

test("recognizes regular US equity session hours", () => {
  assert.equal(isUsEquityMarketOpen(new Date("2026-09-28T14:00:00Z")), true);
  assert.equal(isUsEquityMarketOpen(new Date("2026-09-28T21:00:00Z")), false);
});

test("closes for observed holidays and Good Friday", () => {
  assert.ok(usEquityHolidays(2026).has("2026-07-03"));
  assert.equal(isUsEquityMarketOpen(new Date("2026-07-03T15:00:00Z")), false);
  assert.equal(isUsEquityMarketOpen(new Date("2026-04-03T15:00:00Z")), false);
});

test("honors the post-Thanksgiving early close", () => {
  assert.equal(isUsEquityMarketOpen(new Date("2026-11-27T17:00:00Z")), true);
  assert.equal(isUsEquityMarketOpen(new Date("2026-11-27T19:00:00Z")), false);
});
