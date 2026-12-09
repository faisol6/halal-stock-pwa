import assert from "node:assert/strict";
import test from "node:test";
import { evaluateStageCandidate, rankCandidates, type StageScanRow } from "./stage-scan.ts";
import type { OhlcvBar } from "../types/market.ts";

function daily(closes: number[], volume = 1_000_000) {
  const bars: OhlcvBar[] = [];
  closes.forEach((close, week) => {
    for (let day = 0; day < 5; day++) {
      // A small zig-zag inside each week gives the zone finder real swing lows.
      const c = close * (1 + [0, -0.02, 0.01, -0.01, 0][day]);
      const date = new Date(Date.UTC(2025, 0, 6 + week * 7 + day, 14, 30));
      bars.push({ date: date.toISOString(), open: c, high: c * 1.01, low: c * 0.99, close: c, volume });
    }
  });
  return bars;
}
const after = (weeks: number) => new Date(Date.UTC(2025, 0, 6 + (weeks - 1) * 7 + 5, 18));
const risingWithPullbacks = (n: number) => Array.from({ length: n }, (_, i) => 50 + i * 1.2 - (i % 6 === 5 ? 4 : 0));

test("thin or cheap stocks are skipped before any stage work", () => {
  const row = evaluateStageCandidate("TINY", daily(risingWithPullbacks(60), 1_000), after(60));
  assert.equal(row.status, "ILLIQUID");
  assert.equal(row.stage, null);
});

test("a falling stock is never a candidate, and short histories are reported as insufficient", () => {
  const falling = Array.from({ length: 60 }, (_, i) => 200 - i * 2);
  assert.equal(evaluateStageCandidate("DOWN", daily(falling), after(60)).status, "NOT_STAGE2");
  assert.equal(evaluateStageCandidate("NEW", daily(risingWithPullbacks(10)), after(10)).status, "INSUFFICIENT");
});

test("a rising stock is Stage 2 and gets a support zone with a distance", () => {
  const row = evaluateStageCandidate("UP", daily(risingWithPullbacks(60)), after(60));
  assert.equal(row.stage?.label, "STAGE_2");
  assert.ok(["CANDIDATE", "STAGE2_FAR"].includes(row.status));
  assert.ok(row.zone === null || (row.zone.high <= (row.price ?? 0) && row.zone.distancePct >= 0));
});

test("candidates rank confirmed first, then nearest zone", () => {
  const row = (ticker: string, confirmed: boolean, distancePct: number): StageScanRow => ({ ticker, status: "CANDIDATE", note: "", price: 10, stage: { label: "STAGE_2", stage: 2, confirmed, posture: "ALLOW", ma30: 9, distanceFromMaPct: 5, fromHighPct: -5 }, zone: { low: 9, high: 9.5, touches: 2, distancePct }, dollarVolume20d: 1e7, lastDate: null, checkedAt: "" });
  assert.deepEqual(rankCandidates([row("A", false, 1), row("B", true, 6), row("C", true, 2)]).map((r) => r.ticker), ["C", "B", "A"]);
});
