import assert from "node:assert/strict";
import test from "node:test";

import type { OhlcvBar } from "../../types/market.ts";
import { toCandlestickSeries, toVolumeSeries } from "./chart-series.ts";

const bars: OhlcvBar[] = [
  { date: "2026-01-02T15:35:00.000Z", open: 11, high: 13, low: 10, close: 10.5, volume: 120 },
  { date: "2026-01-02T15:30:00.000Z", open: 10, high: 12, low: 9, close: 11, volume: 100 },
];

test("candlesticks are sorted by UTC time without changing OHLC values", () => {
  const result = toCandlestickSeries(bars);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;

  assert.deepEqual(result.data, [
    { time: 1767367800, open: 10, high: 12, low: 9, close: 11 },
    { time: 1767368100, open: 11, high: 13, low: 10, close: 10.5 },
  ]);
});

test("volume bars are sorted and colored by candle direction", () => {
  const result = toVolumeSeries(bars);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;

  assert.deepEqual(result.data, [
    { time: 1767367800, value: 100, color: "rgba(52, 211, 153, 0.45)" },
    { time: 1767368100, value: 120, color: "rgba(251, 113, 133, 0.45)" },
  ]);
});

test("empty and single-bar inputs return an explicit insufficient state", () => {
  assert.deepEqual(toCandlestickSeries([]), { status: "insufficient", reason: "NOT_ENOUGH_BARS" });
  assert.deepEqual(toVolumeSeries([bars[0]]), { status: "insufficient", reason: "NOT_ENOUGH_BARS" });
});

test("duplicate timestamps and non-finite values are rejected", () => {
  assert.throws(() => toCandlestickSeries([bars[0], { ...bars[1], date: bars[0].date }]), /duplicate/i);
  assert.throws(() => toVolumeSeries([bars[0], { ...bars[1], volume: Number.NaN }]), /finite/i);
});
