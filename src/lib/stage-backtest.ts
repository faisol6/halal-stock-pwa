import type { OhlcvBar } from "../types/market.ts";
import { aggregateCompletedWeeks, analyzeStage, type BuyPosture } from "./stage-analysis.ts";
import { buildPriceZones } from "./price-zones.ts";

/**
 * Walk-forward check of the stage rules: at each completed week, classify using only bars
 * known by that weekend, then measure what price did over the following weeks.
 * Overlapping windows are not independent samples, so treat results as descriptive.
 */
export interface StageObservation { ticker: string; weekStart: string; posture: BuyPosture; label: string; forward: Record<number, number> }
export interface PostureSummary { posture: BuyPosture; horizonWeeks: number; count: number; meanPct: number; medianPct: number; positivePct: number; worstPct: number; bestPct: number }

const DAY = 86_400_000;
const saturdayAfter = (weekStart: string) => new Date(Date.parse(weekStart + "T00:00:00Z") + 5 * DAY + 18 * 3_600_000);

export function walkForwardStages(ticker: string, bars: OhlcvBar[], horizons: number[] = [4, 13]): StageObservation[] {
  const finalObserved = new Date(Date.parse(bars.at(-1)?.date ?? "") + 7 * DAY);
  if (!Number.isFinite(finalObserved.getTime())) return [];
  const weeks = aggregateCompletedWeeks(bars, finalObserved);
  const longest = Math.max(...horizons);
  const output: StageObservation[] = [];
  for (let index = 0; index + longest < weeks.length; index++) {
    const observed = saturdayAfter(weeks[index].weekStart);
    const known = bars.filter((bar) => Date.parse(bar.date) <= observed.getTime());
    const result = analyzeStage(known, observed);
    if (result.status !== "ready" || result.asOfWeek !== weeks[index].weekStart) continue;
    const forward: Record<number, number> = {};
    for (const horizon of horizons) forward[horizon] = (weeks[index + horizon].close / weeks[index].close - 1) * 100;
    output.push({ ticker, weekStart: weeks[index].weekStart, posture: result.posture, label: result.label, forward });
  }
  return output;
}

export function summarizeByPosture(observations: StageObservation[], horizonWeeks: number): PostureSummary[] {
  return (["ALLOW", "WAIT", "BLOCK"] as const).flatMap((posture) => {
    const values = observations.filter((item) => item.posture === posture && Number.isFinite(item.forward[horizonWeeks])).map((item) => item.forward[horizonWeeks]).sort((a, b) => a - b);
    if (!values.length) return [];
    const round = (value: number) => Number(value.toFixed(2));
    const middle = values.length / 2;
    const median = values.length % 2 ? values[Math.floor(middle)] : (values[middle - 1] + values[middle]) / 2;
    return [{ posture, horizonWeeks, count: values.length, meanPct: round(values.reduce((a, b) => a + b, 0) / values.length), medianPct: round(median), positivePct: round(values.filter((value) => value > 0).length / values.length * 100), worstPct: round(values[0]), bestPct: round(values.at(-1)!) }];
  });
}

/**
 * Stage 2 entries split by where price sat against the nearest support zone and by the market's own stage.
 * Zones use only the year of daily bars known that weekend, the same window the stock page uses.
 */
export type ZoneBucket = "IN_ZONE" | "NEAR" | "FAR" | "NO_ZONE";
export interface ZoneObservation { ticker: string; weekStart: string; bucket: ZoneBucket; distancePct: number | null; marketAllow: boolean | null; forward: Record<number, number>; brokeZone: boolean | null }

export function walkForwardZones(ticker: string, bars: OhlcvBar[], marketPosture: Map<string, BuyPosture>, horizon = 13, nearPct = 8): ZoneObservation[] {
  const finalObserved = new Date(Date.parse(bars.at(-1)?.date ?? "") + 7 * DAY);
  if (!Number.isFinite(finalObserved.getTime())) return [];
  const weeks = aggregateCompletedWeeks(bars, finalObserved);
  const output: ZoneObservation[] = [];
  for (let index = 0; index + horizon < weeks.length; index++) {
    const observed = saturdayAfter(weeks[index].weekStart);
    const known = bars.filter((bar) => Date.parse(bar.date) <= observed.getTime());
    const stage = analyzeStage(known, observed);
    if (stage.status !== "ready" || stage.asOfWeek !== weeks[index].weekStart || stage.posture !== "ALLOW") continue;
    const price = weeks[index].close;
    const zones = buildPriceZones(known.filter((bar) => Date.parse(bar.date) >= observed.getTime() - 365 * DAY), price);
    const support = zones.status === "ready" ? zones.supports.find((z) => z.high <= price * 1.0001 || (price >= z.low && price <= z.high)) ?? null : null;
    const distancePct = support ? Math.max(0, (price - support.high) / price * 100) : null;
    const bucket: ZoneBucket = distancePct === null ? "NO_ZONE" : distancePct === 0 ? "IN_ZONE" : distancePct <= nearPct ? "NEAR" : "FAR";
    const lowAhead = Math.min(...weeks.slice(index + 1, index + horizon + 1).map((week) => week.low));
    const market = marketPosture.get(weeks[index].weekStart);
    output.push({ ticker, weekStart: weeks[index].weekStart, bucket, distancePct, marketAllow: market === undefined ? null : market === "ALLOW",
      forward: { [horizon]: (weeks[index + horizon].close / price - 1) * 100 }, brokeZone: support ? lowAhead < support.low * 0.98 : null });
  }
  return output;
}

export interface GroupSummary { group: string; count: number; tickers: number; meanPct: number; medianPct: number; positivePct: number; worstPct: number; brokeZonePct: number | null }
export function summarizeGroups<T extends { ticker: string; forward: Record<number, number>; brokeZone?: boolean | null }>(items: T[], horizon: number, groupOf: (item: T) => string | null): GroupSummary[] {
  const groups = new Map<string, T[]>();
  for (const item of items) { const key = groupOf(item); if (key !== null && Number.isFinite(item.forward[horizon])) groups.set(key, [...(groups.get(key) ?? []), item]); }
  const round = (value: number) => Number(value.toFixed(2));
  return [...groups].map(([group, list]) => {
    const values = list.map((item) => item.forward[horizon]).sort((a, b) => a - b);
    const middle = values.length / 2;
    const median = values.length % 2 ? values[Math.floor(middle)] : (values[middle - 1] + values[middle]) / 2;
    const withZone = list.filter((item) => item.brokeZone !== null && item.brokeZone !== undefined);
    return { group, count: values.length, tickers: new Set(list.map((item) => item.ticker)).size, meanPct: round(values.reduce((a, b) => a + b, 0) / values.length), medianPct: round(median), positivePct: round(values.filter((value) => value > 0).length / values.length * 100), worstPct: round(values[0]), brokeZonePct: withZone.length ? round(withZone.filter((item) => item.brokeZone).length / withZone.length * 100) : null };
  });
}
