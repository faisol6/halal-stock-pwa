import type { OhlcvBar } from "../types/market.ts";
import { detectChartPatterns, type PatternKind } from "./chart-patterns.ts";

/**
 * Walk-forward test of the automatic pattern detector.
 * At every closed bar the detector sees only the bars up to that day. When a pattern first breaks out
 * (or a double top/bottom is confirmed), we "enter" at that close and ask: did price move 1R in the
 * breakout direction before it moved 1R against it, within 20 bars? R = 1.5 × ATR14 at the entry.
 * The baseline asks the same question for an entry on every 5th bar, so a pattern is only useful
 * if it beats that number.
 */
export const PATTERN_TEST = { riskAtr: 1.5, maxBars: 20, lookback: 150, cooldown: 10, baselineStep: 5 } as const;
export type Direction = "UP" | "DOWN";
export interface PatternSignal { kind: PatternKind; direction: Direction; date: string; hit: boolean | null }
export interface PatternStat { kind: PatternKind; direction: Direction; signals: number; hitPct: number; baselinePct: number }

function atrSeries(bars: OhlcvBar[], period = 14) {
  const out: (number | null)[] = [null];
  let atr = 0;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    atr = i <= period ? atr + tr / period : (atr * (period - 1) + tr) / period;
    out.push(i >= period ? atr : null);
  }
  return out;
}

/** true = reached +1R first, false = −1R first (or both on the same bar), null = neither in time. */
export function oneRFirst(bars: OhlcvBar[], index: number, direction: Direction, risk: number, maxBars = PATTERN_TEST.maxBars): boolean | null {
  const entry = bars[index].close;
  const target = direction === "UP" ? entry + risk : entry - risk, stop = direction === "UP" ? entry - risk : entry + risk;
  for (let i = index + 1; i <= Math.min(bars.length - 1, index + maxBars); i++) {
    const b = bars[i];
    const hitStop = direction === "UP" ? b.low <= stop : b.high >= stop;
    const hitTarget = direction === "UP" ? b.high >= target : b.low <= target;
    if (hitStop) return false;
    if (hitTarget) return true;
  }
  return null;
}

export function walkForwardPatterns(bars: OhlcvBar[]) {
  const atr = atrSeries(bars);
  const signals: PatternSignal[] = [];
  const baseline: Record<Direction, { hits: number; total: number }> = { UP: { hits: 0, total: 0 }, DOWN: { hits: 0, total: 0 } };
  const lastSignal = new Map<string, number>();
  let previous = new Set<string>();
  for (let i = PATTERN_TEST.lookback; i < bars.length - 1; i++) {
    const a = atr[i];
    if (!a || a <= 0) continue;
    const risk = a * PATTERN_TEST.riskAtr;
    if (i % PATTERN_TEST.baselineStep === 0) {
      for (const dir of ["UP", "DOWN"] as const) {
        const hit = oneRFirst(bars, i, dir, risk);
        if (hit !== null) { baseline[dir].total += 1; if (hit) baseline[dir].hits += 1; }
      }
    }
    const current = new Set<string>();
    for (const p of detectChartPatterns(bars.slice(Math.max(0, i + 1 - PATTERN_TEST.lookback), i + 1), PATTERN_TEST.lookback)) {
      const direction: Direction | null = p.status === "BROKEN_UP" ? "UP" : p.status === "BROKEN_DOWN" ? "DOWN" : p.status === "CONFIRMED" ? (p.kind === "DOUBLE_TOP" ? "DOWN" : "UP") : null;
      if (!direction) continue;
      const key = `${p.kind}:${direction}`;
      current.add(key);
      // Only the first bar of a breakout counts, and the same breakout is not counted again for a while.
      if (previous.has(key) || i - (lastSignal.get(key) ?? -Infinity) < PATTERN_TEST.cooldown) continue;
      lastSignal.set(key, i);
      signals.push({ kind: p.kind, direction, date: bars[i].date.slice(0, 10), hit: oneRFirst(bars, i, direction, risk) });
    }
    previous = current;
  }
  return { signals, baseline };
}

export function summarizePatternTest(signals: PatternSignal[], baseline: Record<Direction, { hits: number; total: number }>): PatternStat[] {
  const pct = (hits: number, total: number) => total ? Number((hits / total * 100).toFixed(1)) : 0;
  const groups = new Map<string, PatternSignal[]>();
  for (const s of signals) if (s.hit !== null) groups.set(`${s.kind}:${s.direction}`, [...(groups.get(`${s.kind}:${s.direction}`) ?? []), s]);
  return [...groups.entries()].map(([key, list]) => {
    const [kind, direction] = key.split(":") as [PatternKind, Direction];
    return { kind, direction, signals: list.length, hitPct: pct(list.filter((s) => s.hit).length, list.length), baselinePct: pct(baseline[direction].hits, baseline[direction].total) };
  }).sort((a, b) => a.kind.localeCompare(b.kind) || a.direction.localeCompare(b.direction));
}
