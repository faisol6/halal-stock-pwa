import assert from "node:assert/strict";
import test from "node:test";

import { chooseDisplayPrice } from "./price-source-arbiter.ts";

const now = new Date("2026-09-28T14:00:30Z");
const iex = {
  ticker: "AAPL",
  price: 201,
  size: 2,
  eventTime: "2026-09-28T14:00:20Z",
  receivedAt: "2026-09-28T14:00:21Z",
  feed: "IEX" as const,
  kind: "trade" as const,
};
const yahoo = {
  ticker: "AAPL",
  price: 200,
  eventTime: "2026-09-28T14:00:10Z",
  volume: 10_000,
};

test("chooses the newest valid value and retains the other source", () => {
  const result = chooseDisplayPrice({ iex, yahoo, now });
  assert.equal(result.chosen?.label, "REALTIME · IEX");
  assert.equal(result.chosen?.volume, null);
  assert.equal(result.alternate?.label, "DELAYED · MARKET-WIDE");
  assert.equal(result.alternate?.volume, 10_000);
});

test("rejects stale and far-future IEX without hiding valid Yahoo", () => {
  const stale = { ...iex, eventTime: "2026-09-28T13:59:00Z" };
  assert.equal(chooseDisplayPrice({ iex: stale, yahoo, now }).chosen?.label, "DELAYED · MARKET-WIDE");
  const future = { ...iex, eventTime: "2026-09-28T14:02:00Z" };
  assert.equal(chooseDisplayPrice({ iex: future, yahoo, now }).chosen?.label, "DELAYED · MARKET-WIDE");
});

test("does not invent a display value when every source is invalid", () => {
  const result = chooseDisplayPrice({ iex: null, yahoo: { ...yahoo, price: 0 }, now });
  assert.equal(result.chosen, null);
  assert.equal(result.alternate, null);
});
