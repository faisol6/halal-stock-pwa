import assert from "node:assert/strict";
import test from "node:test";

import { buildRiskPlan } from "./risk-plan.ts";

const base = {
  portfolioUsd: 10_000,
  riskPercent: 2 as const,
  entry: 100,
  support: 98,
  vwap: 99,
  atr: 2,
  resistance: 104,
};

test("builds a risk- and allocation-capped long plan", () => {
  const plan = buildRiskPlan(base);
  assert.equal(plan.status, "ready");
  if (plan.status !== "ready") return;
  assert.deepEqual(plan, {
    status: "ready",
    entry: 100,
    stop: 97.5,
    targets: [102.5, 103.75, 105],
    targetMultiples: [1, 1.5, 2],
    portfolioUsd: 10_000,
    riskPercent: 2,
    riskAmountUsd: 200,
    perShareRiskUsd: 2.5,
    sharesByRisk: 80,
    sharesByAllocation: 15,
    plannedShares: 15,
    positionValueUsd: 1_500,
    modeledMaxLossUsd: 37.5,
    availableRewardRisk: 1.6,
    disclaimer: plan.disclaimer,
  });
  assert.match(plan.disclaimer, /gap|slippage/i);
});

test("accepts only the approved 0.5%, 1%, and 2% risk levels", () => {
  for (const riskPercent of [0.5, 1, 2]) {
    assert.equal(buildRiskPlan({ ...base, riskPercent }).status, "ready");
  }
  for (const riskPercent of [0, 2.1, Number.NaN]) {
    assert.equal(buildRiskPlan({ ...base, riskPercent }).status, "blocked");
  }
});

test("falls back to the one valid structural level", () => {
  const plan = buildRiskPlan({ ...base, support: null, vwap: 99 });
  assert.equal(plan.status, "ready");
  if (plan.status === "ready") assert.equal(plan.stop, 98.5);
});

test("blocks invalid stops, zero shares, and reward/risk below 1.5", () => {
  const cases = [
    { ...base, support: null, vwap: null },
    { ...base, atr: Number.NaN },
    { ...base, support: 101, vwap: 102 },
    { ...base, portfolioUsd: 10 },
    { ...base, resistance: 103.74 },
  ];
  for (const input of cases) assert.equal(buildRiskPlan(input).status, "blocked");
});
