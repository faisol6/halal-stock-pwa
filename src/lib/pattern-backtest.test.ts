import assert from "node:assert/strict";
import test from "node:test";
import { oneRFirst, summarizePatternTest, walkForwardPatterns } from "./pattern-backtest.ts";
import type { OhlcvBar } from "../types/market.ts";

const bar = (i: number, close: number, spread = 1): OhlcvBar => ({ date: new Date(Date.UTC(2020, 0, 1 + i)).toISOString(), open: close, high: close + spread, low: close - spread, close, volume: 1 });

test("1R first: target, stop, same-bar and timeout", () => {
  const up = [bar(0, 100, 0), bar(1, 101, 0.5), bar(2, 103, 0.5)];
  assert.equal(oneRFirst(up, 0, "UP", 2), true);
  assert.equal(oneRFirst(up, 0, "DOWN", 2), false);
  assert.equal(oneRFirst([bar(0, 100, 0), bar(1, 100, 5)], 0, "UP", 2), false, "both on one bar counts as a loss");
  assert.equal(oneRFirst([bar(0, 100, 0), bar(1, 100, 0.1)], 0, "UP", 2), null);
});

test("walk-forward finds breakouts on a zig-zag rise and summarizes them against the baseline", () => {
  const bars = Array.from({ length: 400 }, (_, i) => bar(i, 100 + i * 0.3 + Math.sin(i / 4) * 6, 1.5));
  const { signals, baseline } = walkForwardPatterns(bars);
  assert.ok(baseline.UP.total > 0 && baseline.DOWN.total > 0);
  for (const s of signals) assert.ok(s.direction === "UP" || s.direction === "DOWN");
  const stats = summarizePatternTest(signals, baseline);
  for (const s of stats) { assert.ok(s.signals > 0); assert.ok(s.hitPct >= 0 && s.hitPct <= 100); }
});
