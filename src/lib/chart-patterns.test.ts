import assert from "node:assert/strict";
import test from "node:test";
import { detectChartPatterns, swingPivots } from "./chart-patterns.ts";
import type { OhlcvBar } from "../types/market.ts";

// Straight legs between turning points; every turning point is a clean confirmed swing.
function zigzag(points: number[], steps = 6): OhlcvBar[] {
  const closes: number[] = [points[0]];
  for (let leg = 1; leg < points.length; leg++) for (let s = 1; s <= steps; s++) closes.push(points[leg - 1] + (points[leg] - points[leg - 1]) * s / steps);
  return closes.map((close, i) => ({ date: new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString(), open: close, high: close + 0.2, low: close - 0.2, close, volume: 1000 }));
}
const kinds = (bars: OhlcvBar[]) => detectChartPatterns(bars).map((p) => p.kind);

test("rising highs and rising lows draw an up channel with Thai text", () => {
  const patterns = detectChartPatterns(zigzag([100, 110, 104, 114, 108, 118, 112, 120]));
  const channel = patterns.find((p) => p.kind === "CHANNEL_UP");
  assert.ok(channel);
  assert.equal(channel.name, "ช่องขาขึ้น");
  assert.equal(channel.lines.length, 2);
  assert.equal(channel.status, "FORMING");
});

test("falling highs with rising lows are a narrowing triangle", () => {
  assert.ok(kinds(zigzag([100, 124, 102, 119, 106, 115, 109, 112])).includes("SYMMETRIC_TRIANGLE"));
});

test("falling highs and lows are a down channel", () => {
  assert.ok(kinds(zigzag([130, 120, 126, 114, 120, 108, 114, 104])).includes("CHANNEL_DOWN"));
});

test("a double bottom is confirmed only after a close above the neckline", () => {
  const forming = detectChartPatterns(zigzag([120, 100, 112, 100.4, 108, 106])).find((p) => p.kind === "DOUBLE_BOTTOM");
  assert.equal(forming?.status, "FORMING");
  assert.match(forming?.statusText ?? "", /รอราคาปิดเหนือเส้นคอ/);
  const confirmed = detectChartPatterns(zigzag([120, 100, 112, 100.4, 118, 116])).find((p) => p.kind === "DOUBLE_BOTTOM");
  assert.equal(confirmed?.status, "CONFIRMED");
});

test("a close outside the lines is reported as a breakout instead of an active pattern", () => {
  const broke = detectChartPatterns(zigzag([100, 124, 102, 119, 106, 115, 109, 112, 90])).find((p) => p.kind === "SYMMETRIC_TRIANGLE");
  assert.equal(broke?.status, "BROKEN_DOWN");
});

test("swing points need two confirmed bars on each side, and short history draws nothing", () => {
  const bars = zigzag([100, 110, 104]);
  const { highs } = swingPivots(bars);
  assert.equal(highs.length, 1);
  // The latest bar can never be a swing point: its right side has not happened yet.
  assert.ok(swingPivots(zigzag([100, 110])).highs.every((p) => p.index < 5));
  assert.deepEqual(detectChartPatterns(bars.slice(0, 10)), []);
});
