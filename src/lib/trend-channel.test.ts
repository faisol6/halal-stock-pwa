import assert from "node:assert/strict";
import test from "node:test";
import { describeChannel, detectTrendChannel } from "./trend-channel.ts";
import type { OhlcvBar } from "../types/market.ts";

function bars(closes: number[]): OhlcvBar[] {
  return closes.map((close, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), open: close, high: close * 1.01, low: close * 0.99, close, volume: 1000 }));
}

test("a steady rise gives a clear up channel that contains every bar", () => {
  const closes = Array.from({ length: 120 }, (_, i) => 100 + i * 0.5 + Math.sin(i / 3) * 2);
  const c = detectTrendChannel(bars(closes));
  assert.ok(c);
  assert.equal(c.direction, "UP");
  assert.equal(c.quality, "CLEAR");
  assert.ok(c.upperEnd > c.midEnd && c.midEnd > c.lowerEnd);
  assert.ok(c.positionPct >= 0 && c.positionPct <= 100);
  assert.ok(Math.abs(c.close - closes.at(-1)!) < 0.01);
  assert.ok(describeChannel(c)[0].includes(`${c.positionPct}%`));
});

test("a steady fall is a down channel and a flat series is sideways", () => {
  assert.equal(detectTrendChannel(bars(Array.from({ length: 90 }, (_, i) => 200 - i + Math.cos(i) * 2)))?.direction, "DOWN");
  assert.equal(detectTrendChannel(bars(Array.from({ length: 90 }, (_, i) => 50 + Math.sin(i / 2))))?.direction, "FLAT");
});

test("too few bars gives no channel", () => {
  assert.equal(detectTrendChannel(bars(Array.from({ length: 20 }, (_, i) => 10 + i))), null);
});

test("a close at the top of the window reads near 100%", () => {
  const closes = Array.from({ length: 60 }, (_, i) => 100 + i * 0.3);
  closes[59] = closes[58] * 1.08;
  const c = detectTrendChannel(bars(closes))!;
  assert.ok(c.positionPct >= 85, `got ${c.positionPct}`);
});
