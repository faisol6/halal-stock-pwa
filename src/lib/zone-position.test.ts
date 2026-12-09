import assert from "node:assert/strict";
import test from "node:test";
import { buildZonePosition, zonePlanLevels } from "./zone-position.ts";

const base = { capitalThb: 315_000, usdThbRate: 31.5, riskPercent: 1, entry: 100, stop: 95, target: 115, atr: 4 };

test("shares are capped by the 1% risk budget and reported in THB too", () => {
  const plan = buildZonePosition(base);
  assert.equal(plan.status, "ready");
  if (plan.status !== "ready") return;
  // $10,000 capital → $100 risk → 20 shares by risk; 15% cap → 15 shares by allocation.
  assert.equal(plan.sharesByRisk, 20);
  assert.equal(plan.sharesByAllocation, 15);
  assert.equal(plan.shares, 15);
  assert.equal(plan.limitedBy, "ALLOCATION");
  assert.equal(plan.lossAtStopUsd, 75);
  assert.equal(plan.lossAtStopThb, 2362.5);
  assert.equal(plan.rewardRisk, 3);
});

test("a gap through the stop is shown as a larger loss than planned", () => {
  const plan = buildZonePosition(base);
  if (plan.status !== "ready") throw Error("expected plan");
  assert.equal(plan.gapPrice, 91);
  assert.ok(plan.gapLossUsd > plan.lossAtStopUsd);
});

test("poor reward/risk and missing targets are warned, not hidden", () => {
  const poor = buildZonePosition({ ...base, target: 103 });
  assert.ok(poor.status === "ready" && poor.warnings.some((line) => line.includes("ไม่คุ้มเสี่ยง")));
  const none = buildZonePosition({ ...base, target: null });
  assert.ok(none.status === "ready" && none.rewardRisk === null);
});

test("invalid inputs, unsupported risk and too-wide stops are blocked", () => {
  assert.equal(buildZonePosition({ ...base, capitalThb: 0 }).status, "blocked");
  assert.equal(buildZonePosition({ ...base, riskPercent: 5 }).status, "blocked");
  assert.equal(buildZonePosition({ ...base, stop: 101 }).status, "blocked");
  assert.equal(buildZonePosition({ ...base, stop: 70 }).status, "blocked");
  assert.equal(buildZonePosition({ ...base, capitalThb: 1000 }).status, "blocked");
});

test("zone levels never place the entry above the current price", () => {
  const levels = zonePlanLevels({ low: 95, high: 98 }, 4, [{ low: 120 }, { low: 110 }], 97);
  assert.deepEqual(levels, { entry: 97, stop: 94, target: 110 });
});
