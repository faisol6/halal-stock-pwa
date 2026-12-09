import assert from "node:assert/strict";
import test from "node:test";
import { findMomentumBars, summarizeMomentum } from "./momentum-bars.ts";
import type { OhlcvBar } from "../types/market.ts";

const bar = (i: number, open: number, close: number, volume = 1000): OhlcvBar => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), open, high: Math.max(open, close) + 0.5, low: Math.min(open, close) - 0.5, close, volume });

test("a body far bigger than the usual range is a momentum bar, normal bars are not", () => {
  const bars = Array.from({ length: 30 }, (_, i) => bar(i, 100, i % 2 ? 100.5 : 99.5));
  bars.push(bar(30, 100, 106, 5000));
  bars.push(bar(31, 106, 105.6));
  const found = findMomentumBars(bars);
  assert.equal(found.length, 1);
  assert.equal(found[0].direction, "UP");
  assert.ok(found[0].atrMultiple >= 1.5);
  assert.equal(found[0].volumeMultiple, 5);
  const summary = summarizeMomentum(bars);
  assert.equal(summary.barsAgo, 1);
  assert.equal(summary.upCount, 1);
});

test("a big down bar is marked as DOWN, and too little history gives nothing", () => {
  const bars = Array.from({ length: 20 }, (_, i) => bar(i, 50, 50.2));
  bars.push(bar(20, 50, 45));
  assert.equal(findMomentumBars(bars).at(-1)?.direction, "DOWN");
  assert.deepEqual(findMomentumBars(bars.slice(0, 10)), []);
});
