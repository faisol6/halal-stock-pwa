import type { OhlcvBar } from "../types/market.ts";
import { buildPriceZones } from "./price-zones.ts";
import { aggregateCompletedWeeks, analyzeStage } from "./stage-analysis.ts";

/**
 * Walk-forward trade simulation with real stops, one position per stock at a time.
 * Each weekend uses only bars known by then; the buy fills at the next trading day's open.
 * A stop fills at the stop price, or at the open if the price gaps below it.
 * Every strategy also exits on a weekly close below the 30-week average, or after 52 weeks.
 */
export type StrategyId = "ZONE_TIGHT" | "ZONE_WIDE" | "ANY_STAGE2";
export const STRATEGIES: Record<StrategyId, string> = {
  ZONE_TIGHT: "ซื้อ Stage 2 ใกล้โซนรับ (≤ 8%) · ตัดขาดทุนใต้โซน 2%",
  ZONE_WIDE: "ซื้อ Stage 2 ใกล้โซนรับ (≤ 8%) · ตัดขาดทุนใต้เส้น 30 สัปดาห์ 3%",
  ANY_STAGE2: "ซื้อทุกจังหวะ Stage 2 · ตัดขาดทุนใต้เส้น 30 สัปดาห์ 3%",
};
export type ExitReason = "STOP" | "BELOW_MA30" | "MAX_HOLD" | "END_OF_DATA";
export interface SimTrade { ticker: string; strategy: StrategyId; entryDate: string; entry: number; stop: number; exitDate: string; exit: number; reason: ExitReason; returnPct: number; r: number; weeks: number }

const DAY = 86_400_000;
const saturdayAfter = (weekStart: string) => new Date(Date.parse(weekStart + "T00:00:00Z") + 5 * DAY + 18 * 3_600_000);
const NEAR_PCT = 8, MAX_WEEKS = 52;

interface WeekContext { allow: boolean; belowMa: boolean; ma30: number; zoneLow: number | null; near: boolean }

/** What a trader would have known at each weekend: Stage, the 30-week average and the nearest support. */
function weeklyContexts(bars: OhlcvBar[]) {
  const finalObserved = new Date(Date.parse(bars.at(-1)?.date ?? "") + 7 * DAY);
  const weeks = Number.isFinite(finalObserved.getTime()) ? aggregateCompletedWeeks(bars, finalObserved) : [];
  const contexts = weeks.map((week): WeekContext | null => {
    const observed = saturdayAfter(week.weekStart);
    const known = bars.filter((bar) => Date.parse(bar.date) <= observed.getTime());
    const stage = analyzeStage(known, observed);
    if (stage.status !== "ready" || stage.asOfWeek !== week.weekStart) return null;
    const allow = stage.posture === "ALLOW";
    let zoneLow: number | null = null, near = false;
    if (allow) {
      const zones = buildPriceZones(known.filter((bar) => Date.parse(bar.date) >= observed.getTime() - 365 * DAY), week.close);
      const support = zones.status === "ready" ? zones.supports.find((z) => z.high <= week.close * 1.0001 || (week.close >= z.low && week.close <= z.high)) ?? null : null;
      if (support) { zoneLow = support.low; near = Math.max(0, (week.close - support.high) / week.close * 100) <= NEAR_PCT; }
    }
    return { allow, belowMa: week.close < stage.ma30, ma30: stage.ma30, zoneLow, near };
  });
  return { weeks, contexts };
}

function stopFor(strategy: StrategyId, ctx: WeekContext): number | null {
  if (!ctx.allow) return null;
  if (strategy === "ANY_STAGE2") return ctx.ma30 * 0.97;
  if (!ctx.near || ctx.zoneLow === null) return null;
  return strategy === "ZONE_TIGHT" ? ctx.zoneLow * 0.98 : ctx.ma30 * 0.97;
}

export function simulateTrades(ticker: string, bars: OhlcvBar[], strategies: StrategyId[] = ["ZONE_TIGHT", "ZONE_WIDE", "ANY_STAGE2"]): SimTrade[] {
  const { weeks, contexts } = weeklyContexts(bars);
  const weekEnding = new Map(weeks.map((week, index) => [week.lastDate, index]));
  const dayIndex = new Map(bars.map((bar, index) => [bar.date, index]));
  const trades: SimTrade[] = [];
  for (const strategy of strategies) {
    let w = 0;
    while (w < weeks.length) {
      const ctx = contexts[w];
      const stop = ctx ? stopFor(strategy, ctx) : null;
      const startDay = (dayIndex.get(weeks[w].lastDate) ?? -1) + 1;
      if (stop === null || startDay <= 0 || startDay >= bars.length) { w++; continue; }
      const entry = bars[startDay].open;
      if (!(entry > stop)) { w++; continue; }
      let exit: { day: number; price: number; reason: ExitReason } | null = null;
      for (let d = startDay; d < bars.length && !exit; d++) {
        const bar = bars[d];
        if (bar.low <= stop) { exit = { day: d, price: Math.min(bar.open, stop), reason: "STOP" }; break; }
        const wk = weekEnding.get(bar.date);
        if (wk !== undefined && wk > w) {
          if (contexts[wk]?.belowMa) exit = { day: d, price: bar.close, reason: "BELOW_MA30" };
          else if (wk - w >= MAX_WEEKS) exit = { day: d, price: bar.close, reason: "MAX_HOLD" };
        }
      }
      exit ??= { day: bars.length - 1, price: bars.at(-1)!.close, reason: "END_OF_DATA" };
      const exitWeek = weeks.findIndex((week) => Date.parse(week.lastDate) >= Date.parse(bars[exit!.day].date));
      trades.push({
        ticker, strategy, entryDate: bars[startDay].date.slice(0, 10), entry, stop, exitDate: bars[exit.day].date.slice(0, 10), exit: exit.price, reason: exit.reason,
        returnPct: (exit.price / entry - 1) * 100, r: (exit.price - entry) / (entry - stop), weeks: Math.max(0, (exitWeek < 0 ? weeks.length : exitWeek) - w),
      });
      // The next possible entry is the weekend after this trade closed.
      w = exitWeek < 0 ? weeks.length : Math.max(w + 1, exitWeek + 1);
    }
  }
  return trades;
}

export interface StrategySummary { strategy: StrategyId; trades: number; stocks: number; winRatePct: number; avgReturnPct: number; medianReturnPct: number; avgR: number; avgWinR: number; avgLossR: number; stopPct: number; worstPct: number; avgWeeks: number }
const round = (value: number) => Number(value.toFixed(2));
const median = (values: number[]) => { const s = [...values].sort((a, b) => a - b); const m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };

/** Average R is the expectancy: what one unit of risk earned per trade on average. */
export function summarizeStrategies(trades: SimTrade[]): StrategySummary[] {
  return (Object.keys(STRATEGIES) as StrategyId[]).flatMap((strategy) => {
    const list = trades.filter((t) => t.strategy === strategy && t.reason !== "END_OF_DATA");
    if (!list.length) return [];
    const wins = list.filter((t) => t.returnPct > 0), losses = list.filter((t) => t.returnPct <= 0);
    const avg = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
    return [{ strategy, trades: list.length, stocks: new Set(list.map((t) => t.ticker)).size, winRatePct: round(wins.length / list.length * 100),
      avgReturnPct: round(avg(list.map((t) => t.returnPct))), medianReturnPct: round(median(list.map((t) => t.returnPct))),
      avgR: round(avg(list.map((t) => t.r))), avgWinR: round(avg(wins.map((t) => t.r))), avgLossR: round(avg(losses.map((t) => t.r))),
      stopPct: round(list.filter((t) => t.reason === "STOP").length / list.length * 100), worstPct: round(Math.min(...list.map((t) => t.returnPct))), avgWeeks: round(avg(list.map((t) => t.weeks))) }];
  });
}
