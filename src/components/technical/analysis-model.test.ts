import assert from "node:assert/strict";
import test from "node:test";

import type { OhlcvBar, Quote } from "../../types/market.ts";
import type { TechnicalSnapshot } from "../../lib/indicators.ts";
import {
  buildChartPolyline,
  buildTradePlan,
  indicatorRows,
} from "./analysis-model.ts";

const quote: Quote = {
  ticker: "SNDK",
  name: "Sandisk Corporation",
  sector: "Technology Hardware",
  price: 82.4,
  change: 2.11,
  changePercent: 2.63,
  previousClose: 80.29,
  marketCap: 12_600_000_000,
  volume: 4_820_000,
  currency: "USD",
  asOf: "2026-09-26T20:00:00.000Z",
  source: "Mock market data",
};

const snapshot: TechnicalSnapshot = {
  ema9: { status: "ready", value: 81 },
  ema20: { status: "ready", value: 78 },
  ema50: { status: "ready", value: 72 },
  rsi: { status: "ready", value: 61 },
  macd: { status: "ready", macd: 2, signal: 1.4, histogram: 0.6 },
  vwap: { status: "ready", value: 79 },
  atr: { status: "ready", value: 4 },
  support: { status: "ready", value: 74 },
  resistance: { status: "ready", value: 88 },
};

test("trade plan emits three entries, one stop, and three targets", () => {
  const plan = buildTradePlan(quote, snapshot);

  assert.equal(plan.status, "ready");
  if (plan.status === "ready") {
    assert.deepEqual(plan.entries, [82.4, 80.4, 74]);
    assert.equal(plan.stopLoss, 70);
    assert.deepEqual(plan.targets, [86.4, 90.4, 94.4]);
    assert.equal(plan.estimated, true);
  }
});

test("trade plan reports insufficient data instead of non-finite levels", () => {
  const insufficient: TechnicalSnapshot = {
    ...snapshot,
    atr: { status: "insufficient" },
  };

  assert.deepEqual(buildTradePlan(quote, insufficient), {
    status: "insufficient",
  });
});

test("chart polyline scales closes into a finite SVG coordinate string", () => {
  const bars: OhlcvBar[] = [
    { date: "2026-01-01", open: 10, high: 11, low: 9, close: 10, volume: 100 },
    { date: "2026-01-02", open: 11, high: 13, low: 10, close: 12, volume: 120 },
    { date: "2026-01-03", open: 12, high: 15, low: 11, close: 14, volume: 140 },
  ];

  assert.equal(buildChartPolyline(bars, 300, 120, 10), "10,110 150,60 290,10");
  assert.equal(buildChartPolyline([], 300, 120, 10), null);
});

test("indicator rows expose every required technical label", () => {
  assert.deepEqual(
    indicatorRows(snapshot).map((row) => row.label),
    ["EMA 9", "EMA 20", "EMA 50", "RSI 14", "MACD", "VWAP", "ATR 14", "Support", "Resistance"],
  );
});
