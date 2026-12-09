import assert from "node:assert/strict";
import test from "node:test";
import { aggregateCompletedWeeks, analyzeStage, relativeStrength } from "./stage-analysis.ts";
import type { OhlcvBar } from "../types/market.ts";

// Monday 2025-01-06 is the first trading day; bars use Yahoo's 09:30 New York stamp.
function dailyFromWeekly(closes: number[], volume = (week: number) => 1_000 + week) {
  const bars: OhlcvBar[] = [];
  closes.forEach((close, week) => {
    for (let day = 0; day < 5; day++) {
      const date = new Date(Date.UTC(2025, 0, 6 + week * 7 + day, 14, 30));
      bars.push({ date: date.toISOString(), open: close, high: close * 1.01, low: close * 0.99, close, volume: volume(week) });
    }
  });
  return bars;
}
const saturdayAfter = (weeks: number) => new Date(Date.UTC(2025, 0, 6 + (weeks - 1) * 7 + 5, 18));
const rising = (n: number) => Array.from({ length: n }, (_, i) => 50 + i);
const falling = (n: number) => Array.from({ length: n }, (_, i) => 200 - i * 2);

test("a steady weekly advance is a confirmed Stage 2 that allows planning", () => {
  const result = analyzeStage(dailyFromWeekly(rising(60)), saturdayAfter(60));
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.label, "STAGE_2");
  assert.equal(result.confirmed, true);
  assert.equal(result.posture, "ALLOW");
  assert.ok(result.ma30SlopePct > 1);
});

test("a long decline is a confirmed Stage 4 and blocks buying", () => {
  const result = analyzeStage(dailyFromWeekly(falling(60)), saturdayAfter(60));
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.label, "STAGE_4");
  assert.equal(result.posture, "BLOCK");
  assert.ok(result.changeConditions.some((line) => line.includes("ถัวเฉลี่ย")));
});

test("a crash below a still-flat average after an advance is a 3→4 transition and blocks buying", () => {
  // Advance, a long top so the 30-week average flattens, then a collapse in the final weeks.
  const closes = [...rising(30).map((v) => v * 2), ...Array(26).fill(160), 110, 90];
  const result = analyzeStage(dailyFromWeekly(closes), saturdayAfter(closes.length));
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.label, "TRANSITION");
  assert.deepEqual(result.transition, { from: 3, to: 4 });
  assert.equal(result.posture, "BLOCK");
  assert.ok(result.distanceFromMaPct < -5);
});

test("a flat base after a decline is Stage 1, which waits instead of allowing a plan", () => {
  const closes = [...falling(40), ...Array(30).fill(120)];
  const result = analyzeStage(dailyFromWeekly(closes), saturdayAfter(closes.length));
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.label, "STAGE_1");
  assert.equal(result.posture, "WAIT");
});

test("short history is reported as insufficient instead of guessing a stage", () => {
  const result = analyzeStage(dailyFromWeekly(rising(20)), saturdayAfter(20));
  assert.equal(result.status, "insufficient");
});

test("the in-progress week is never used before the weekend", () => {
  const bars = dailyFromWeekly(rising(50));
  const wednesdayOfLastWeek = new Date(Date.UTC(2025, 0, 6 + 49 * 7 + 2, 22));
  const weeks = aggregateCompletedWeeks(bars, wednesdayOfLastWeek);
  const lastWeekStart = new Date(Date.UTC(2025, 0, 6 + 49 * 7)).toISOString().slice(0, 10);
  assert.ok(weeks.every((week) => week.weekStart < lastWeekStart));
  assert.equal(aggregateCompletedWeeks(bars, saturdayAfter(50)).at(-1)?.weekStart, lastWeekStart);
});

test("relative strength compares the same completed weeks against the benchmark", () => {
  const observed = saturdayAfter(30);
  const stock = aggregateCompletedWeeks(dailyFromWeekly(Array.from({ length: 30 }, (_, i) => 100 - i)), observed);
  const spy = aggregateCompletedWeeks(dailyFromWeekly(Array(30).fill(400)), observed);
  const rs = relativeStrength(stock, spy, 13);
  assert.ok(rs);
  assert.equal(rs.benchmarkReturnPct, 0);
  assert.ok(rs.differencePct < 0);
});
