import assert from "node:assert/strict";
import test from "node:test";

import type { CacheRecord, CacheStore } from "./cache/contracts.ts";
import { TerminalService } from "./terminal-service.ts";
import type { ProviderPayload } from "../types/data-source.ts";
import type { OhlcvBar, Quote } from "../types/market.ts";
import type { Catalyst } from "../types/news.ts";
import type { HalalScreenInput } from "../types/halal.ts";
import { ProviderConfigurationError } from "./providers/errors.ts";

class MemoryStore implements CacheStore {
  records = new Map<string, CacheRecord<unknown>>();
  async read<T>(key: string) { return (this.records.get(key) as CacheRecord<T>) ?? null; }
  async write<T>(key: string, record: CacheRecord<T>) { this.records.set(key, record); }
}

const now = new Date("2026-09-27T10:00:00.000Z");
const quote: Quote = { ticker: "AAPL", name: "Apple", sector: "Technology", price: 100, change: 1,
  changePercent: 1, previousClose: 99, marketCap: 1e12, volume: 1000, currency: "USD", asOf: now.toISOString(), source: "live" };
const bars: OhlcvBar[] = Array.from({ length: 55 }, (_, i) => ({ date: new Date(now.getTime() - (54-i)*300000).toISOString(), open: 99+i/100, high: 102+i/100, low: 97+i/100, close: 100+i/100, volume: i===54?2000:1000 }));
const payload = <T>(data: T): ProviderPayload<T> => ({ data, provider: "fake", sourceLabel: "fake live", marketTime: now.toISOString(), fetchedAt: now.toISOString(), isDelayed: true });
const halalInput: HalalScreenInput = {
  ticker: "AAPL", standard: "educational", businessActivity: { status: "PASS", summary: "technology", source: "SEC", period: "2026" },
  debt: { value: 10, threshold: 30, unit: "PERCENT", source: "SEC", period: "2026" },
  interestBearingSecurities: { value: 10, threshold: 30, unit: "PERCENT", source: "SEC", period: "2026" },
  impermissibleIncome: { value: 1, threshold: 5, unit: "PERCENT", source: "SEC", period: "2026" },
  receivablesToAssets: { value: 10, threshold: 49, unit: "PERCENT", source: "SEC", period: "2026" },
};
const catalyst: Catalyst = { id:"1", headline:"Contract", summary:"Contract", publishedAt:now.toISOString(), source:"x", sourceUrl:"https://example.com", tickers:["AAPL"], category:"CONTRACT", sentiment:"POSITIVE", impact:"HIGH", hot:true };

function service(store = new MemoryStore(), failures: { yahoo?: boolean; sec?: boolean; secGeneric?: boolean; news?: boolean } = {}, historyCalls: string[] = []) {
  return new TerminalService({
    store, now: () => now,
    ttlMs: { quote:60_000, intradayHistory:120_000, dailyHistory:900_000, news:600_000, sec:86_400_000 },
    marketProvider: {
      searchStocks: async () => payload([{ ...quote }]),
      getQuote: async () => { if (failures.yahoo) throw new Error("secret upstream URL https://bad.invalid"); return payload(quote); },
      getHistory: async (_symbol, interval) => { historyCalls.push(interval); return payload(bars); },
    },
    newsProvider: { listCatalysts: async () => { if (failures.news) throw new Error("news unavailable"); return payload([catalyst]); } },
    filingsProvider: { getHalalInput: async () => { if (failures.sec) throw new ProviderConfigurationError("missing secret");if(failures.secGeneric)throw new Error("SEC unavailable"); return payload(halalInput); }, listUniverse: async()=>payload([]) },
    mock: { search: async () => [{ ...quote }], watchlist: async () => [{ ...quote }], quote: async () => quote, history: async () => bars, news: async () => failures.news ? [] : [catalyst], halalInput: async () => halalInput },
  });
}

test("quote is normalized live then served from the approved fresh cache", async () => {
  const store = new MemoryStore();
  const terminal = service(store);
  assert.equal((await terminal.getQuote("aapl")).meta.status, "DELAYED");
  const cached = await terminal.getQuote("AAPL");
  assert.equal(cached.meta.status, "FRESH_CACHE");
  assert.equal(cached.data?.ticker, "AAPL");
});

test("Yahoo failure returns stale real cache before mock", async () => {
  const store = new MemoryStore();
  await service(store).getQuote("AAPL");
  const record = store.records.get("yahoo:quote:AAPL")!;
  store.records.set("yahoo:quote:AAPL", { ...record, fetchedAt: "2026-09-27T09:00:00.000Z" });
  const result = await service(store, { yahoo: true }).getQuote("AAPL");
  assert.equal(result.meta.status, "STALE_CACHE");
  assert.equal(result.data?.ticker, "AAPL");
  assert.doesNotMatch(result.meta.errorReason ?? "", /https:/);
});

test("missing SEC configuration is explicit when no valid cache exists", async () => {
  const result = await service(new MemoryStore(), { sec: true }).getFundamentals("AAPL");
  assert.equal(result.meta.status, "CONFIGURATION_REQUIRED");
  assert.equal(result.data, null);
});

test("analysis merges real datasets and applies the strict Halal/risk gates", async () => {
  const result = await service().analyze({ symbol:"AAPL", mode:"day", portfolioUsd:10_000, riskPercent:2 });
  assert.equal(result.meta.status, "DELAYED");
  assert.ok(result.data);
  assert.equal(result.data?.strategy.validationStatus, "UNVALIDATED");
});

test("day analysis uses 5m primary with 1m and 15m context", async () => {
  const calls:string[]=[];
  await service(new MemoryStore(),{},calls).analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:2});
  assert.deepEqual(calls.sort(),["15m","1m","5m"]);
});

test("analysis remains visible but blocked when SEC evidence is unavailable", async () => {
  const result = await service(new MemoryStore(), { sec: true }).analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:2});
  assert.ok(result.data);
  assert.equal(result.meta.status, "CONFIGURATION_REQUIRED");
  assert.equal(result.data?.finalLabel, "NO_SETUP");
  assert.ok(result.data?.blockers.some((item) => item.code === "HALAL_REVIEW"));
});

test("mock or missing news reduces evidence without marking real market data as mock", async () => {
  const result = await service(new MemoryStore(), { news: true }).analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:2});
  assert.ok(result.data);
  assert.equal(result.meta.status, "DELAYED");
  assert.ok(result.data?.missingEvidence.some((item) => item.includes("catalyst")));
  assert.ok(!result.data?.blockers.some((item) => item.code === "MOCK_DATA"));
});

test("stale cached news is disclosed in its panel but excluded from analysis scoring", async () => {
  const store=new MemoryStore();await service(store).listCatalysts("AAPL");
  const key="yahoo:news:explicit-tickers-v2:AAPL";const record=store.records.get(key)!;store.records.set(key,{...record,fetchedAt:"2026-09-27T08:00:00.000Z"});
  const terminal=service(store,{news:true});
  assert.equal((await terminal.listCatalysts("AAPL")).meta.status,"STALE_CACHE");
  const result=await terminal.analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:2});
  assert.equal(result.data?.factors.find((item)=>item.key==="catalyst")?.score,0);
  assert.ok(result.data?.missingEvidence.some((item)=>item.includes("catalyst")));
});

test("mock Halal evidence can never satisfy the strict Halal gate", async () => {
  const terminal=service(new MemoryStore(),{secGeneric:true});
  const result=await terminal.analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:2});
  assert.equal(result.meta.status,"MOCK_FALLBACK");
  assert.ok(result.data?.blockers.some((item)=>item.code==="HALAL_REVIEW"));
  assert.equal(result.data?.factors.find((item)=>item.key==="fundamentals")?.score,0);
});

test("analysis validates its request at the service boundary", async () => {
  const terminal=service();
  await assert.rejects(terminal.analyze({symbol:"AAPL",mode:"invalid" as "day",portfolioUsd:10_000,riskPercent:2}),RangeError);
  await assert.rejects(terminal.analyze({symbol:"AAPL",mode:"day",portfolioUsd:-1,riskPercent:2}),RangeError);
  await assert.rejects(terminal.analyze({symbol:"AAPL",mode:"day",portfolioUsd:10_000,riskPercent:3 as 2}),RangeError);
});
