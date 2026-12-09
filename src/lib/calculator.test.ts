import assert from "node:assert/strict";
import test from "node:test";

import {
  calculatePosition,
  validateCalculatorInput,
} from "./calculator.ts";

test("validation rejects zero and negative required values", () => {
  const errors = validateCalculatorInput({
    capitalThb: 0,
    usdThbRate: -31.5,
    entryPriceUsd: 0,
  });

  assert.equal(errors.capitalThb, "required_positive");
  assert.equal(errors.usdThbRate, "required_positive");
  assert.equal(errors.entryPriceUsd, "required_positive");
});

test("validation rejects non-finite required and optional values", () => {
  const errors = validateCalculatorInput({
    capitalThb: Number.NaN,
    usdThbRate: Number.POSITIVE_INFINITY,
    entryPriceUsd: 150,
    exitPriceUsd: Number.NaN,
  });

  assert.equal(errors.capitalThb, "required_positive");
  assert.equal(errors.usdThbRate, "required_positive");
  assert.equal(errors.exitPriceUsd, "required_positive");
});

test("validation rejects capital that cannot buy one whole share", () => {
  const errors = validateCalculatorInput({
    capitalThb: 30_000,
    usdThbRate: 31.5,
    entryPriceUsd: 5_000,
  });

  assert.equal(errors.position, "insufficient_capital");
});

test("calculates whole shares and fixed profit scenarios", () => {
  const result = calculatePosition({
    capitalThb: 30_000,
    usdThbRate: 31.5,
    entryPriceUsd: 150,
  });

  assert.ok(!("errors" in result));
  if (!("errors" in result)) {
    assert.equal(result.shares, 6);
    assert.ok(Math.abs(result.availableUsd - 952.3809523809524) < 1e-9);
    assert.equal(result.investedUsd, 900);
    assert.equal(result.investedThb, 28_350);
    assert.equal(result.unusedThb, 1_650);
    assert.deepEqual(
      result.scenarios.map((scenario) => [
        scenario.changePercent,
        scenario.profitUsd,
        scenario.profitThb,
      ]),
      [
        [-5, -45, -1_417.5],
        [5, 45, 1_417.5],
        [10, 90, 2_835],
        [20, 180, 5_670],
      ],
    );
  }
});

test("calculates an optional custom exit without deducting fees or taxes", () => {
  const result = calculatePosition({
    capitalThb: 30_000,
    usdThbRate: 31.5,
    entryPriceUsd: 150,
    exitPriceUsd: 180,
  });

  assert.ok(!("errors" in result));
  if (!("errors" in result)) {
    assert.deepEqual(result.customExit, {
      label: "Custom",
      changePercent: 20,
      exitPriceUsd: 180,
      proceedsUsd: 1_080,
      profitUsd: 180,
      profitThb: 5_670,
    });
  }
});

test("returns only errors when calculator input is invalid", () => {
  const result = calculatePosition({
    capitalThb: 0,
    usdThbRate: 31.5,
    entryPriceUsd: 150,
  });

  assert.deepEqual(result, { errors: { capitalThb: "required_positive" } });
});
