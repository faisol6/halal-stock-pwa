import assert from "node:assert/strict";
import test from "node:test";
import { buildStrengthView, horizonReturns, rankStrength, relativeLine, sectorEtfForSic } from "./relative-strength.ts";
import type { OhlcvBar } from "../types/market.ts";

const series = (n: number, f: (i: number) => number): OhlcvBar[] => Array.from({ length: n }, (_, i) => {
  const c = f(i);
  return { date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(), open: c, high: c, low: c, close: c, volume: 1 };
});

test("returns over horizons count trading days back from the last close", () => {
  const r = horizonReturns(series(300, (i) => 100 + i));
  assert.equal(r["1W"], Number(((399 / 394 - 1) * 100).toFixed(2)));
  assert.ok(r["1Y"]! > r["6M"]!);
  assert.equal(horizonReturns(series(10, () => 5))["1M"], undefined);
});

test("a stock rising faster than SPY is stronger, with a rising RS line", () => {
  const stock = series(260, (i) => 100 * 1.003 ** i), spy = series(260, (i) => 100 * 1.0005 ** i);
  const v = buildStrengthView("ABC", stock, [{ symbol: "SPY", label: "S&P 500", bars: spy }]);
  assert.equal(v.verdict, "STRONGER");
  assert.equal(v.rsTrend, "RISING");
  assert.equal(relativeLine(stock, spy)[0].value, 100);
  assert.equal(buildStrengthView("ABC", spy, [{ symbol: "SPY", label: "", bars: stock }]).verdict, "WEAKER");
});

test("SIC codes map to sector ETFs and the ranking puts the strongest first", () => {
  assert.equal(sectorEtfForSic(3674)?.symbol, "XLK");
  assert.equal(sectorEtfForSic(2834)?.symbol, "XLV");
  assert.equal(sectorEtfForSic(6798)?.symbol, "XLRE");
  assert.equal(sectorEtfForSic(null), null);
  const ranked = rankStrength([{ ticker: "A", returns: {}, vsSpy3M: -3, vsSpy1M: null, rsTrend: null, held: false }, { ticker: "B", returns: {}, vsSpy3M: 9, vsSpy1M: null, rsTrend: null, held: true }, { ticker: "C", returns: {}, vsSpy3M: null, vsSpy1M: null, rsTrend: null, held: false }]);
  assert.deepEqual(ranked.map((r) => r.ticker), ["B", "A", "C"]);
});
