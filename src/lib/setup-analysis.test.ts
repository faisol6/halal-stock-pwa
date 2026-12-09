import assert from "node:assert/strict";
import test from "node:test";

import type { TechnicalSnapshot } from "./indicators.ts";
import type { HalalAssessment } from "./halal.ts";
import type { OhlcvBar, Quote } from "../types/market.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import { labelForScore, scoreSetup, type SetupAnalysisInput } from "./setup-analysis.ts";

const now = "2026-09-27T10:00:00.000Z";
const ready = (value: number) => ({ status: "ready" as const, value });

const technical: TechnicalSnapshot = {
  ema9: ready(101), ema20: ready(100), ema50: ready(98), rsi: ready(61),
  macd: { status: "ready", macd: 1.2, signal: 0.8, histogram: 0.4 },
  vwap: ready(99), atr: ready(2), support: ready(98), resistance: ready(104),
};

const bars: OhlcvBar[] = Array.from({ length: 50 }, (_, index) => ({
  date: new Date(Date.parse(now) - (49 - index) * 300_000).toISOString(),
  open: 99 + index / 50,
  high: 102 + index / 50,
  low: 97 + index / 50,
  close: 100 + index / 50,
  volume: index === 49 ? 2000 : 1000,
}));

const quote: Quote = {
  ticker: "TEST", name: "Test Corp", sector: "Technology", price: 100,
  changePercent: 2, marketCap: 1_000_000, volume: 2_000, currency: "USD",
  change: 2, previousClose: 98, asOf: now, source: "test",
};

const halal: HalalAssessment = {
  ticker: "TEST", standard: "educational", status: "PASS", disclaimer: "test",
  criteria: [],
};

const meta: DataSourceMeta = {
  provider: "yahoo", sourceLabel: "public", marketTime: now, fetchedAt: now,
  cacheAgeMs: 0, isDelayed: true, status: "DELAYED", warning: null, errorReason: null,
};

function input(overrides: Partial<SetupAnalysisInput> = {}): SetupAnalysisInput {
  return {
    symbol: "TEST", mode: "day", evaluatedAt: now, primaryBars: bars,
    contextBars: { short: bars, long: bars }, technical, quote, catalysts: [{
      id: "1", headline: "Contract win", summary: "New contract",
      publishedAt: now, source: "test", sourceUrl: "https://example.com", tickers: ["TEST"],
      category: "CONTRACT", sentiment: "POSITIVE", impact: "HIGH", hot: true,
    }], halal, dataMeta: meta, portfolioUsd: 10_000, riskPercent: 2,
    ...overrides,
  };
}

test("score labels use the approved inclusive boundaries", () => {
  assert.equal(labelForScore(54), "NO_SETUP");
  assert.equal(labelForScore(55), "WATCH");
  assert.equal(labelForScore(69), "WATCH");
  assert.equal(labelForScore(70), "SETUP");
  assert.equal(labelForScore(84), "SETUP");
  assert.equal(labelForScore(85), "STRONG_SETUP");
});

test("scores seven transparent factors to a maximum of 100", () => {
  const result = scoreSetup(input());
  assert.deepEqual(result.factors.map(({ key, maxScore }) => [key, maxScore]), [
    ["trend", 25], ["momentum", 15], ["volume", 15], ["structure", 15],
    ["catalyst", 10], ["fundamentals", 10], ["dataQuality", 10],
  ]);
  assert.equal(result.factors.reduce((sum, item) => sum + item.maxScore, 0), 100);
  assert.ok(result.rawScore >= 0 && result.rawScore <= 100);
  assert.equal(result.blockers.length, 0);
  assert.notEqual(result.finalLabel, "NO_SETUP");
  assert.equal(result.strategy.validationStatus, "UNVALIDATED");
});

test("hard gates override a high score", () => {
  const cases: Array<[string, Partial<SetupAnalysisInput>]> = [
    ["STALE_DATA", { quote:{...quote,asOf:"2026-09-27T09:54:59.000Z"}, dataMeta: { ...meta, cacheAgeMs: 0 } }],
    ["INVALID_DATA", { dataMeta: { ...meta, marketTime: null } }],
    ["INVALID_DATA", { primaryBars: [{ ...bars[0], high: 90 }] }],
    ["MOCK_DATA", { dataMeta: { ...meta, status: "MOCK_FALLBACK" } }],
    ["HALAL_FAIL", { halal: { ...halal, status: "FAIL" } }],
    ["HALAL_REVIEW", { halal: { ...halal, status: "REVIEW_REQUIRED" } }],
    ["LOW_REWARD_RISK", { technical: { ...technical, resistance: ready(103.7) } }],
  ];
  for (const [code, overrides] of cases) {
    const result = scoreSetup(input(overrides));
    assert.equal(result.finalLabel, "NO_SETUP", code);
    assert.ok(result.blockers.some((item) => item.code === code), code);
  }
});

test("swing mode accepts daily evidence without the five-minute freshness gate", () => {
  const result = scoreSetup(input({ mode: "swing", dataMeta: { ...meta, cacheAgeMs: 3_600_000 } }));
  assert.ok(!result.blockers.some((item) => item.code === "STALE_DATA"));
});

test("catalysts are mode-aware and never include future evidence", () => {
  const old = { ...input().catalysts[0], publishedAt:"2026-09-20T10:00:00.000Z" };
  const future = { ...input().catalysts[0], id:"future", publishedAt:"2026-09-28T10:00:00.000Z" };
  const day = scoreSetup(input({ catalysts:[old,future] }));
  const swing = scoreSetup(input({ mode:"swing", catalysts:[old,future] }));
  assert.equal(day.factors.find((item)=>item.key==="catalyst")?.score,0);
  assert.ok((swing.factors.find((item)=>item.key==="catalyst")?.score??0)>0);
});

test("stale or mock context price provenance is always non-actionable", () => {
  const stale = scoreSetup(input({priceMeta:{quote:meta,primary:meta,short:{...meta,status:"STALE_CACHE"},long:meta}}));
  assert.ok(stale.blockers.some((item)=>item.code==="STALE_DATA"));
  const mocked = scoreSetup(input({priceMeta:{quote:meta,primary:meta,short:meta,long:{...meta,status:"MOCK_FALLBACK"}}}));
  assert.ok(mocked.blockers.some((item)=>item.code==="MOCK_DATA"));
});
