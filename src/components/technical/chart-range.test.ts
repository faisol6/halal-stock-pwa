import assert from "node:assert/strict";
import test from "node:test";

import { chartRequestFor, type ChartView } from "./chart-range.ts";

test("chart views map to the exact provider interval and range contract", () => {
  const cases: Array<[ChartView, { interval: string; range: string }]> = [
    ["1D", { interval: "1m", range: "1d" }],
    ["5D", { interval: "5m", range: "5d" }],
    ["1M", { interval: "15m", range: "1mo" }],
    ["3M", { interval: "1d", range: "3mo" }],
    ["6M", { interval: "1d", range: "6mo" }],
    ["YTD", { interval: "1d", range: "ytd" }],
    ["1Y", { interval: "1d", range: "1y" }],
  ];

  for (const [view, expected] of cases) {
    assert.deepEqual(chartRequestFor(view), expected);
  }
});

test("chart request values are immutable", () => {
  assert.equal(Object.isFrozen(chartRequestFor("YTD")), true);
});
