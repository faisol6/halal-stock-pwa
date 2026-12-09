import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { loadPriceZones } from "./price-zones-service.ts";
import { liveTerminalService } from "./terminal-service.ts";
import { fedService } from "./fed-service.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import type { Quote } from "../types/market.ts";

const meta: DataSourceMeta = { provider: "Yahoo Finance", sourceLabel: "Test provider", marketTime: "2026-09-28T20:00:00Z", fetchedAt: "2026-09-29T02:00:00Z", cacheAgeMs: 0, isDelayed: true, status: "DELAYED", warning: null, errorReason: null };
const bars = Array.from({ length: 80 }, (_, i) => ({ date: new Date(Date.UTC(2026, 6, i + 1)).toISOString(), open: 50, high: 52, low: 48, close: 50, volume: 100 }));

function offline(t: TestContext) {
  t.mock.method(liveTerminalService, "listCatalysts", async () => ({ data: [], meta }));
  t.mock.method(liveTerminalService, "getSplits", async () => ({ data: [], meta }));
  t.mock.method(liveTerminalService, "getEarningsReports", async () => ({ data: null, meta: { ...meta, status: "CONFIGURATION_REQUIRED" as const } }));
  t.mock.method(liveTerminalService, "getDividends", async () => ({ data: [], meta }));
  t.mock.method(fedService, "getFedOutlook", async () => ({ outlook: null, meta: null as never, missing: [] }));
  t.mock.method(liveTerminalService, "getFundamentals", async () => ({ data: null, meta: { ...meta, status: "CONFIGURATION_REQUIRED" as const } }));
}

function quote(ticker: string, asOf: string): Quote {
  return { ticker, name: ticker, sector: "Technology", price: 75, changePercent: -2, marketCap: null, volume: 100, change: -1, previousClose: 76, asOf, source: "Yahoo Finance", currency: "USD" };
}

test("future quote timestamps cannot supply reference price or imply current market is red", async (t) => {
  offline(t);
  t.mock.method(Date, "now", () => Date.parse("2026-09-29T02:00:00Z"));
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars, meta }));
  t.mock.method(liveTerminalService, "getQuote", async (symbol: string) => ({ data: quote(symbol, "2026-09-30T02:00:00Z"), meta }));
  const result = await loadPriceZones("AXTI", "swing");
  assert.equal(result.zones.status, "ready");
  if (result.zones.status === "ready") assert.equal(result.zones.referencePrice, 50);
  assert.ok(result.market.every((item) => item.changePercent === null));
});

test("mock history never produces zones; stale index data never implies a current market direction", async (t) => {
  offline(t);
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars, meta: { ...meta, status: "MOCK_FALLBACK" } }));
  t.mock.method(liveTerminalService, "getQuote", async (symbol: string) => ({ data: quote(symbol, "2026-09-28T20:00:00Z"), meta: { ...meta, status: "STALE_CACHE" } }));
  const result = await loadPriceZones("AXTI", "swing");
  assert.equal(result.zones.status, "insufficient");
  assert.ok(result.market.every((item) => item.changePercent === null));
});

test("recent fetch of old history is marked historical-only using bar age", async (t) => {
  offline(t);
  t.mock.method(Date, "now", () => Date.parse("2026-09-29T02:00:00Z"));
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars, meta }));
  t.mock.method(liveTerminalService, "getQuote", async (symbol: string) => ({ data: quote(symbol, "2026-09-28T20:00:00Z"), meta }));
  const result = await loadPriceZones("AXTI", "swing");
  assert.equal(result.meta.status, "STALE_CACHE");
  assert.equal(result.zones.status, "ready");
});

test("zones come with a stage, news and Halal checklist; missing evidence keeps them study-only", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-09-20T02:00:00Z"));
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars.slice(0, 70), meta }));
  t.mock.method(liveTerminalService, "getQuote", async (symbol: string) => ({ data: quote(symbol, "2026-09-19T20:00:00Z"), meta }));
  t.mock.method(liveTerminalService, "listCatalysts", async () => ({ data: [], meta: { ...meta, provider: "mock", status: "MOCK_FALLBACK" } }));
  t.mock.method(liveTerminalService, "getSplits", async () => { throw Error("offline"); });
  t.mock.method(liveTerminalService, "getEarningsReports", async () => { throw Error("offline"); });
  t.mock.method(liveTerminalService, "getDividends", async () => ({ data: [], meta }));
  t.mock.method(fedService, "getFedOutlook", async () => ({ outlook: null, meta: null as never, missing: [] }));
  t.mock.method(liveTerminalService, "getFundamentals", async () => ({ data: null, meta: { ...meta, status: "CONFIGURATION_REQUIRED" as const } }));
  const result = await loadPriceZones("AXTI", "swing");
  assert.equal(result.zones.status, "ready");
  assert.equal(result.stage.status, "insufficient");
  assert.equal(result.news.status, "UNAVAILABLE");
  assert.equal(result.splits, null);
  assert.equal(result.halalReady, false);
  assert.equal(result.earnings.level, "UNKNOWN");
  assert.ok(result.assessment?.blockers.some((line) => line.includes("SEC_USER_AGENT")));
  assert.equal(result.assessment?.overall, "STUDY_ONLY");
  assert.ok(result.assessment?.blockers.some((line) => line.includes("Stage")));
});

test("future history cannot create support zones", async (t) => {
  offline(t);
  t.mock.method(Date, "now", () => Date.parse("2026-09-01T02:00:00Z"));
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars, meta }));
  t.mock.method(liveTerminalService, "getQuote", async () => ({ data: null, meta }));
  assert.equal((await loadPriceZones("AXTI", "swing")).zones.status, "insufficient");
});

test("a client manual Halal review is applied and industry plus dividends are returned", async (t) => {
  offline(t);
  t.mock.method(Date, "now", () => Date.parse("2026-09-20T02:00:00Z"));
  t.mock.method(liveTerminalService, "getHistory", async () => ({ data: bars.slice(0, 70), meta }));
  t.mock.method(liveTerminalService, "getQuote", async (symbol: string) => ({ data: quote(symbol, "2026-09-19T20:00:00Z"), meta }));
  t.mock.method(liveTerminalService, "getDividends", async () => ({ data: [{ date: "2026-08-10T13:30:00Z", amount: 0.1 }], meta }));
  const result = await loadPriceZones("AXTI", "swing", {
    ticker: "AXTI",
    verdict: "FAIL",
    impureIncomePct: null,
    source: "Screening provider report",
    note: "",
    reviewedAt: "2026-09-01T00:00:00Z",
    secPeriodAtReview: null,
  });
  assert.equal(result.halal.status, "FAIL");
  assert.equal(result.halal.manual?.verdict, "FAIL");
  assert.deepEqual(result.dividends, [{ date: "2026-08-10T13:30:00Z", amount: 0.1 }]);
  assert.ok(result.assessment?.blockers.some((line) => line.includes("คุณบันทึกว่า Halal ไม่ผ่าน")));
});

