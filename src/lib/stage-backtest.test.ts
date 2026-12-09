import assert from "node:assert/strict";
import test from "node:test";
import { summarizeByPosture, summarizeGroups, walkForwardStages, walkForwardZones } from "./stage-backtest.ts";
import type { OhlcvBar } from "../types/market.ts";

function daily(closes: number[]) {
  const bars: OhlcvBar[] = [];
  closes.forEach((close, week) => {
    for (let day = 0; day < 5; day++) bars.push({ date: new Date(Date.UTC(2025, 0, 6 + week * 7 + day, 14, 30)).toISOString(), open: close, high: close * 1.01, low: close * 0.99, close, volume: 1000 });
  });
  return bars;
}

test("each week is classified using only bars known by that weekend", () => {
  // Rising for 50 weeks, then collapsing: early observations must not "know" about the crash.
  const closes = [...Array.from({ length: 50 }, (_, i) => 50 + i), ...Array.from({ length: 20 }, (_, i) => 99 - i * 4)];
  const observations = walkForwardStages("TEST", daily(closes), [4]);
  // The first classifiable week has no prior week to confirm Stage 2, so it waits; the next allows.
  assert.equal(observations[0].posture, "WAIT");
  assert.equal(observations[1].posture, "ALLOW");
  assert.ok(observations[1].forward[4] > 0);
  assert.ok(observations.some((item) => item.posture === "BLOCK"));
  assert.ok(observations.every((item, index) => index === 0 || item.weekStart > observations[index - 1].weekStart));
});

test("summaries report count, median, share of gains and the worst case per posture", () => {
  const summary = summarizeByPosture([
    { ticker: "A", weekStart: "2026-01-05", posture: "ALLOW", label: "STAGE_2", forward: { 4: 10 } },
    { ticker: "A", weekStart: "2026-01-12", posture: "ALLOW", label: "STAGE_2", forward: { 4: -2 } },
    { ticker: "B", weekStart: "2026-01-05", posture: "BLOCK", label: "STAGE_4", forward: { 4: -8 } },
  ], 4);
  assert.deepEqual(summary.find((item) => item.posture === "ALLOW"), { posture: "ALLOW", horizonWeeks: 4, count: 2, meanPct: 4, medianPct: 4, positivePct: 50, worstPct: -2, bestPct: 10 });
  assert.equal(summary.find((item) => item.posture === "BLOCK")?.count, 1);
});

test("Stage 2 weeks are bucketed by distance to support and tagged with the market's stage", () => {
  const closes = Array.from({ length: 70 }, (_, i) => 50 + i * 1.2 - (i % 6 === 5 ? 4 : 0));
  const bars = daily(closes).map((bar, i) => ({ ...bar, close: bar.close * (1 + [0, -0.02, 0.01, -0.01, 0][i % 5]) })).map((bar) => ({ ...bar, low: Math.min(bar.low, bar.close), high: Math.max(bar.high, bar.close) }));
  const market = new Map(walkForwardStages("SPY", bars, [4]).map((o) => [o.weekStart, o.posture]));
  const zones = walkForwardZones("TEST", bars, market, 4);
  assert.ok(zones.length > 0);
  assert.ok(zones.every((z) => ["IN_ZONE", "NEAR", "FAR", "NO_ZONE"].includes(z.bucket)));
  assert.ok(zones.every((z) => z.marketAllow !== null));
  const summary = summarizeGroups(zones, 4, (z) => z.bucket);
  assert.equal(summary.reduce((sum, g) => sum + g.count, 0), zones.length);
});
