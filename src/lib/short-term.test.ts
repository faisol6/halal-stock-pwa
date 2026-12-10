import assert from "node:assert/strict";
import test from "node:test";
import type { OhlcvBar } from "../types/market.ts";
import {
  analyzeTenPctPotential,
  assessShortTermGuardrails,
  buildShortTermPlan,
  computeAdrPct,
  computeIntradayLevels,
  computeRvol,
  evaluateMarketPulse,
  evaluateShortTermCandidate,
} from "./short-term.ts";

function makeDailyBars(count: number, opts?: { base?: number; rangePct?: number; volume?: number; lastClose?: number; lastVol?: number }): OhlcvBar[] {
  const base = opts?.base ?? 100;
  const rangePct = opts?.rangePct ?? 5;
  const volume = opts?.volume ?? 1_000_000;
  return Array.from({ length: count }, (_, i) => {
    const close = i === count - 1 && opts?.lastClose !== undefined ? opts.lastClose : base + i * 0.2;
    const low = close * (1 - rangePct / 200);
    const high = low * (1 + rangePct / 100);
    return {
      date: new Date(Date.UTC(2026, 8, i + 1, 20, 0, 0)).toISOString(),
      open: close,
      high,
      low,
      close,
      volume: i === count - 1 && opts?.lastVol !== undefined ? opts.lastVol : volume,
    };
  });
}

test("computeAdrPct and computeRvol measure daily volatility and relative volume accurately", () => {
  const bars = makeDailyBars(25, { rangePct: 6, volume: 500_000, lastVol: 1_250_000 });
  const adr = computeAdrPct(bars, 14);
  const rvol = computeRvol(bars, 20);
  assert.ok(adr !== null && Math.abs(adr - 6) < 0.05);
  assert.equal(rvol, 2.5);
});

test("evaluateShortTermCandidate flags high-ADR breakout with volume and blocks overextended chases", () => {
  const breakout = makeDailyBars(30, { base: 50, rangePct: 5, volume: 1_000_000, lastClose: 57.5, lastVol: 2_000_000 });
  const ok = evaluateShortTermCandidate("NVDA", breakout);
  assert.equal(ok.status, "CANDIDATE");
  assert.equal(ok.setupKind, "BREAKOUT");
  assert.equal(ok.extended, false);

  const chased = makeDailyBars(30, { base: 50, rangePct: 5, volume: 1_000_000, lastClose: 75, lastVol: 2_500_000 });
  const ext = evaluateShortTermCandidate("NVDA", chased);
  assert.equal(ext.status, "EXTENDED");
  assert.equal(ext.extended, true);
});

test("computeIntradayLevels extracts PDH, PDL, 15m ORB, and session VWAP cleanly", () => {
  const daily: OhlcvBar[] = [
    { date: "2026-12-08T20:00:00Z", open: 98, high: 102, low: 97, close: 100, volume: 1_000_000 },
    { date: "2026-12-09T20:00:00Z", open: 101, high: 105, low: 100, close: 104, volume: 1_200_000 },
  ];
  const intraday: OhlcvBar[] = [
    { date: "2026-12-09T14:30:00Z", open: 101, high: 103, low: 100.5, close: 102, volume: 100_000 },
    { date: "2026-12-09T14:35:00Z", open: 102, high: 103.5, low: 101.5, close: 103, volume: 100_000 },
    { date: "2026-12-09T14:40:00Z", open: 103, high: 103.2, low: 102, close: 102.8, volume: 100_000 },
    { date: "2026-12-09T14:45:00Z", open: 102.8, high: 105, low: 102.5, close: 104.5, volume: 200_000 },
  ];
  const levels = computeIntradayLevels(intraday, daily, 104.5);
  assert.equal(levels.pdh, 102);
  assert.equal(levels.pdl, 97);
  assert.equal(levels.orb15High, 103.5);
  assert.equal(levels.orb15Low, 100.5);
  assert.equal(levels.priceVsOrb, "ABOVE_ORB");
  assert.equal(levels.priceVsVwap, "ABOVE");
  assert.ok(levels.vwap !== null && levels.vwap > 101 && levels.vwap < 105);
});

test("evaluateMarketPulse classifies favorable vs defensive regimes and ranks sectors", () => {
  const pulse = evaluateMarketPulse([
    { symbol: "SPY", label: "S&P 500", group: "INDEX", price: 600, changePercent: -1.4, aboveEma20: false },
    { symbol: "QQQ", label: "Nasdaq 100", group: "INDEX", price: 500, changePercent: -1.8, aboveEma20: false },
    { symbol: "SMH", label: "ชิป", group: "SECTOR", price: 250, changePercent: 0.8, aboveEma20: true },
    { symbol: "XLE", label: "พลังงาน", group: "SECTOR", price: 90, changePercent: 1.5, aboveEma20: true },
  ]);
  assert.equal(pulse.regime, "DEFENSIVE");
  assert.equal(pulse.sectors[0]?.symbol, "XLE");
});

test("assessShortTermGuardrails blocks technical/event traps while keeping Halal status non-blocking", () => {
  const res = assessShortTermGuardrails({
    metrics: {
      price: 100, todayChangePct: 12, adrPct: 5, atr14: 4, rvol: 2, dollarVolume20d: 50_000_000,
      high20: 95, distToHigh20Pct: 5.2, ema10: 88, ema20: 84, aboveEma10: true, aboveEma20: true,
      ema10ExtensionAtr: 3.0, todayRangePctOfAdr: 180, extended: true, extendedReasons: ["ไล่ราคาเกินไป"],
    },
    halalReady: false,
    halalStatus: "FAIL",
    earningsDaysUntil: 2,
    earningsLevel: "IMMINENT",
    fedLevel: "TODAY",
    newsStatus: "NEGATIVE_EVENT",
    marketRegime: "DEFENSIVE",
  });
  assert.equal(res.verdict, "BLOCKED");
  assert.ok(!res.blockers.some((b) => b.includes("Halal")));
  assert.ok(res.cautions.some((c) => c.includes("Halal")));
  assert.ok(res.blockers.some((b) => b.includes("งบ")));
  assert.ok(res.blockers.some((b) => b.includes("ไล่ราคา")));

  const halalOnly = assessShortTermGuardrails({
    metrics: {
      price: 100, todayChangePct: 2, adrPct: 5, atr14: 4, rvol: 1.8, dollarVolume20d: 50_000_000,
      high20: 99, distToHigh20Pct: 1.0, ema10: 97, ema20: 94, aboveEma10: true, aboveEma20: true,
      ema10ExtensionAtr: 0.75, todayRangePctOfAdr: 60, extended: false, extendedReasons: [],
    },
    halalReady: false,
    halalStatus: "FAIL",
    earningsDaysUntil: 30,
    earningsLevel: "CLEAR",
    fedLevel: "CLEAR",
    newsStatus: "NO_RECENT_NEWS",
    marketRegime: "FAVORABLE",
  });
  assert.equal(halalOnly.verdict, "CAUTION");
  assert.equal(halalOnly.blockers.length, 0);
  assert.ok(halalOnly.cautions.some((c) => c.includes("ไม่ผ่านเกณฑ์")));
});

test("buildShortTermPlan splits partial TP at +1.5R and +3R and warns on wide stop or near resistance", () => {
  const plan = buildShortTermPlan({
    capitalThb: 100_000,
    usdThbRate: 34,
    riskPercent: 1,
    entry: 50,
    stop: 48,
    adrPct: 3.5, // stopDistance = 4% -> 1.14x ADR -> triggers wide-stop warning
    atr14: 2,
    nearestResistance: 52, // closer than TP1 ($53) -> triggers near-resistance warning
  });
  assert.equal(plan.status, "ready");
  assert.equal(plan.tp1.price, 53);
  assert.equal(plan.tp2.price, 56);
  assert.ok(plan.shares >= 1);
  assert.equal(plan.tp1.sellShares + plan.tp2.sellShares, plan.shares);
  assert.ok(plan.warnings.some((w) => w.includes("ADR")));
  assert.ok(plan.warnings.some((w) => w.includes("แนวต้าน")));
});

test("analyzeTenPctPotential distinguishes fast +10% movers from slow stocks and flags resistance before target", () => {
  // Fast stock with repeated +12% 5-day swings
  const fastBars: OhlcvBar[] = Array.from({ length: 60 }, (_, i) => {
    const wave = i % 10 >= 5 ? 1.13 : 1.0;
    const close = 100 * wave;
    return {
      date: new Date(Date.UTC(2026, 6, i + 1)).toISOString(),
      open: close,
      high: close * 1.03,
      low: close * 0.97,
      close,
      volume: 1_500_000,
    };
  });
  const fastMetrics = {
    price: 100, todayChangePct: 1.5, adrPct: 5.5, atr14: 4, rvol: 1.8, dollarVolume20d: 80_000_000,
    high20: 102, distToHigh20Pct: -1.9, ema10: 98, ema20: 95, aboveEma10: true, aboveEma20: true,
    ema10ExtensionAtr: 0.5, todayRangePctOfAdr: 50, extended: false, extendedReasons: [],
  };

  const realistic = analyzeTenPctPotential({
    dailyBars: fastBars, metrics: fastMetrics, entryPrice: 100, stopPrice: 96, nearestResistance: 115,
  });
  assert.equal(realistic.verdict, "REALISTIC");
  assert.equal(realistic.targetPrice, 110);
  assert.equal(realistic.halfTargetPrice, 105);
  assert.ok(realistic.tenPctEpisodes >= 2);
  assert.equal(realistic.resistanceBeforeTarget, null);
  assert.equal(realistic.rrToTarget, 2.5);

  const blockedByRes = analyzeTenPctPotential({
    dailyBars: fastBars, metrics: fastMetrics, entryPrice: 100, stopPrice: 96, nearestResistance: 104,
  });
  assert.equal(blockedByRes.verdict, "STRETCH");
  assert.deepEqual(blockedByRes.resistanceBeforeTarget, { price: 104, distancePct: 4 });

  const slowBars = makeDailyBars(60, { base: 100, rangePct: 1.5 });
  const slowMetrics = { ...fastMetrics, adrPct: 1.5 };
  const unlikely = analyzeTenPctPotential({
    dailyBars: slowBars, metrics: slowMetrics, entryPrice: 100, stopPrice: 97, nearestResistance: null,
  });
  assert.equal(unlikely.verdict, "UNLIKELY");
});
