import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ProviderError } from "../errors.ts";
import {
  normalizeYahooHistory,
  normalizeYahooNews,
  normalizeYahooQuote,
  normalizeYahooSearch,
  normalizeYahooSplits,
  normalizeYahooDividends,
} from "./yahoo-normalizers.ts";

test("dividends are read from chart events, sorted, and invalid amounts are dropped", () => {
  const payload = { chart: { result: [{ events: { dividends: {
    b: { amount: 0.27, date: 1794493800 }, a: { amount: 0.27, date: 1786368600 }, bad: { amount: -1, date: 1786368600 },
  } } }] } };
  assert.deepEqual(normalizeYahooDividends(payload).map((d) => d.amount), [0.27, 0.27]);
  assert.ok(normalizeYahooDividends(payload)[0].date < normalizeYahooDividends(payload)[1].date);
  assert.deepEqual(normalizeYahooDividends({ chart: { result: [{}] } }), []);
});

test("split events are read from chart events and malformed entries are dropped", () => {
  const payload = { chart: { result: [{ events: { splits: {
    "1795185000": { date: 1795185000, numerator: 8, denominator: 1, splitRatio: "8:1" },
    bad: { date: "soon", numerator: 2, denominator: 1 },
  } } }] } };
  assert.deepEqual(normalizeYahooSplits(payload), [{ date: "2026-11-20T14:30:00.000Z", numerator: 8, denominator: 1, ratio: "8:1" }]);
  assert.deepEqual(normalizeYahooSplits({ chart: { result: [{}] } }), []);
});

const searchFixture: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/search.json", import.meta.url), "utf8"),
);
const chartFixture: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/chart.json", import.meta.url), "utf8"),
);

const isInvalidData = (error: unknown) =>
  error instanceof ProviderError && error.code === "INVALID_DATA";

test("empty Yahoo time slots do not discard genuine neighboring candles or invent prices",()=>{
  const data={chart:{result:[{timestamp:[1,2,3],indicators:{quote:[{open:[10,null,11],high:[11,null,12],low:[9,null,10],close:[10,null,11],volume:[100,null,200]}]}}]}};
  assert.deepEqual(normalizeYahooHistory(data).map((bar)=>[bar.date,bar.close]),[["1970-01-01T00:00:01.000Z",10],["1970-01-01T00:00:03.000Z",11]]);
  data.chart.result[0].indicators.quote[0].close[1]=10;
  assert.throws(()=>normalizeYahooHistory(data),isInvalidData,"partially corrupt candles must still be rejected");
});

test("Yahoo search maps supported equity fields without inventing values", () => {
  assert.deepEqual(normalizeYahooSearch(searchFixture), [
    {
      ticker: "SNDK",
      name: "Sandisk Corporation",
      sector: "Technology",
      price: 82.4,
      changePercent: 2.63,
      marketCap: 12_600_000_000,
      volume: 4_820_000,
      currency: "USD",
    },
  ]);
});

test("Yahoo equity search keeps valid identifiers when market fields are absent", () => {
  const result = normalizeYahooSearch({ quotes: [{ quoteType:"EQUITY", symbol:"NEW", shortname:"New Company" }] });
  assert.deepEqual(result, [{ ticker:"NEW", name:"New Company", sector:"Unknown", price:null, changePercent:null, marketCap:null, volume:null, currency:"USD" }]);
  assert.deepEqual(normalizeYahooSearch({ quotes: [{ quoteType:"ETF", symbol:"FUND", shortname:"Fund" }, { quoteType:"EQUITY", symbol:"../BAD", shortname:"Bad" }] }), []);
});

test("Yahoo chart metadata maps a traceable quote", () => {
  assert.deepEqual(normalizeYahooQuote(chartFixture), {
    ticker: "SNDK",
    name: "Sandisk Corporation",
    sector: "Unknown",
    price: 82.4,
    change: 2.11,
    changePercent: 2.63,
    previousClose: 80.29,
    marketCap: 12_600_000_000,
    volume: 4_820_000,
    currency: "USD",
    asOf: "2023-11-14T22:23:20.000Z",
    source: "Yahoo Finance public endpoint (unofficial)",
  });
});

test("Yahoo quote preserves real price data when market cap is unavailable", () => {
  const payload = structuredClone(chartFixture) as {
    chart: { result: Array<{ meta: { marketCap?: number } }> };
  };
  delete payload.chart.result[0]!.meta.marketCap;

  assert.equal(normalizeYahooQuote(payload).marketCap, null);
});

test("Yahoo chart arrays map into ordered finite OHLCV bars", () => {
  const bars = normalizeYahooHistory(chartFixture);

  assert.equal(bars.length, 3);
  assert.deepEqual(bars[0], {
    date: "2023-11-14T22:13:20.000Z",
    open: 80,
    high: 81,
    low: 79.5,
    close: 80.5,
    volume: 1_000_000,
  });
  assert.equal(bars[2]?.date, "2023-11-14T22:23:20.000Z");
});

test("Yahoo news preserves the original headline, source URL, and time", () => {
  assert.deepEqual(normalizeYahooNews(searchFixture, "SNDK"), [
    {
      id: "news-1",
      headline: "Sandisk raises quarterly revenue guidance",
      publishedAt: "2023-11-14T22:15:00.000Z",
      source: "Example Wire",
      sourceUrl: "https://example.com/sndk-guidance",
      tickers: ["SNDK"],
    },
  ]);
});
test("a news search query alone does not establish that the article concerns that ticker",()=>{
  const payload={news:[{uuid:"unrelated",title:"OtherCo wins major supply contract",publisher:"Reuters",link:"https://reuters.com/example",providerPublishTime:1790593200}]};
  assert.deepEqual(normalizeYahooNews(payload,"AXTI")[0].tickers,[]);
});

test("Yahoo normalizers reject missing result and indicator arrays", () => {
  assert.throws(
    () => normalizeYahooSearch({}),
    isInvalidData,
  );
  assert.throws(
    () => normalizeYahooHistory({ chart: { result: null } }),
    isInvalidData,
  );
  assert.throws(
    () =>
      normalizeYahooHistory({
        chart: { result: [{ meta: {}, timestamp: [1], indicators: { quote: null } }] },
      }),
    isInvalidData,
  );
});

test("Yahoo history rejects non-finite, negative-volume, or unordered bars", () => {
  const invalidCases = [
    {
      timestamp: [1],
      open: [1],
      high: [2],
      low: [0.5],
      close: [Number.NaN],
      volume: [1],
    },
    {
      timestamp: [1],
      open: [1],
      high: [2],
      low: [0.5],
      close: [1.5],
      volume: [-1],
    },
    {
      timestamp: [1, 1],
      open: [1, 1],
      high: [2, 2],
      low: [0.5, 0.5],
      close: [1.5, 1.5],
      volume: [1, 1],
    },
  ];

  for (const value of invalidCases) {
    assert.throws(
      () =>
        normalizeYahooHistory({
          chart: {
            result: [
              {
                meta: {},
                timestamp: value.timestamp,
                indicators: {
                  quote: [
                    {
                      open: value.open,
                      high: value.high,
                      low: value.low,
                      close: value.close,
                      volume: value.volume,
                    },
                  ],
                },
              },
            ],
          },
        }),
      isInvalidData,
    );
  }
});

test("Yahoo history rejects impossible OHLC relationships", () => {
  for (const quote of [
    { open: [2], high: [1], low: [1.5], close: [1.7], volume: [1] },
    { open: [3], high: [2], low: [1], close: [1.5], volume: [1] },
  ]) {
    assert.throws(
      () =>
        normalizeYahooHistory({
          chart: {
            result: [
              {
                meta: {},
                timestamp: [1],
                indicators: { quote: [quote] },
              },
            ],
          },
        }),
      isInvalidData,
    );
  }
});

test("Yahoo quote extracts After-Hours (POST) and Pre-Market (PRE) prices while omitting them during regular hours", () => {
  const baseMeta = {
    symbol: "NVDA",
    shortName: "NVIDIA Corporation",
    regularMarketPrice: 130,
    previousClose: 128,
    regularMarketTime: 1796936400,
    regularMarketVolume: 10_000_000,
    currentTradingPeriod: {
      pre: { start: 1796893200, end: 1796913000 },
      regular: { start: 1796913000, end: 1796936400 },
      post: { start: 1796936400, end: 1796950800 },
    },
  };

  // After-Hours (POST)
  const postQuote = normalizeYahooQuote({
    chart: {
      result: [{
        meta: { ...baseMeta, fulldayPrice: 132.6 },
        timestamp: [1796936340, 1796940000],
        indicators: { quote: [{ close: [130, 132.5] }] },
      }],
    },
  });
  assert.deepEqual(postQuote.extendedHours, {
    session: "POST",
    price: 132.6,
    change: 2.6,
    changePercent: 2,
    asOf: new Date(1796940000 * 1_000).toISOString(),
  });

  // Pre-Market (PRE)
  const preQuote = normalizeYahooQuote({
    chart: {
      result: [{
        meta: { ...baseMeta, fulldayPrice: 128.7 },
        timestamp: [1796911800],
        indicators: { quote: [{ close: [128.7] }] },
      }],
    },
  });
  assert.deepEqual(preQuote.extendedHours, {
    session: "PRE",
    price: 128.7,
    change: -1.3,
    changePercent: -1,
    asOf: new Date(1796911800 * 1_000).toISOString(),
  });

  // Active Regular Hours -> no extendedHours pill
  const regQuote = normalizeYahooQuote({
    chart: {
      result: [{
        meta: { ...baseMeta, fulldayPrice: 130.5 },
        timestamp: [1796920000],
        indicators: { quote: [{ close: [130.5] }] },
      }],
    },
  });
  assert.equal(regQuote.extendedHours, undefined);
});
