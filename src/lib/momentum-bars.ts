import type { OhlcvBar } from "../types/market.ts";

/**
 * Momentum candles: closed bars whose body is at least 1.5× the average true range (ATR14)
 * measured on the bars BEFORE it. These are the "something happened" bars — news, earnings, big orders.
 */
export const MOMENTUM_RULES = { atrPeriod: 14, minAtrMultiple: 1.5 } as const;
export interface MomentumBar { date: string; direction: "UP" | "DOWN"; atrMultiple: number; changePct: number; volumeMultiple: number | null }
export interface MomentumSummary { bars: MomentumBar[]; latest: MomentumBar | null; barsAgo: number | null; recentCount: number; recentWindow: number; upCount: number; downCount: number }

const round = (value: number, digits = 1) => Number(value.toFixed(digits));

export function findMomentumBars(input: OhlcvBar[], rules = MOMENTUM_RULES): MomentumBar[] {
  const bars = input.filter((bar) => [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite));
  const out: MomentumBar[] = [];
  const period = rules.atrPeriod;
  let atr: number | null = null;
  for (let i = 1; i < bars.length; i++) {
    const bar = bars[i], prev = bars[i - 1];
    // Judge this bar against the ATR known before it, so a huge bar does not hide itself.
    if (atr !== null && atr > 0 && i > period) {
      const body = Math.abs(bar.close - bar.open);
      const multiple = body / atr;
      if (multiple >= rules.minAtrMultiple && bar.close !== bar.open) {
        const window = bars.slice(Math.max(0, i - 20), i).map((b) => b.volume).filter((v) => Number.isFinite(v) && v > 0);
        const avgVolume = window.length ? window.reduce((a, b) => a + b, 0) / window.length : 0;
        out.push({
          date: bar.date, direction: bar.close > bar.open ? "UP" : "DOWN", atrMultiple: round(multiple),
          changePct: round((bar.close / prev.close - 1) * 100), volumeMultiple: avgVolume > 0 && bar.volume > 0 ? round(bar.volume / avgVolume) : null,
        });
      }
    }
    const tr = Math.max(bar.high - bar.low, Math.abs(bar.high - prev.close), Math.abs(bar.low - prev.close));
    atr = i <= period ? (atr ?? 0) + tr / period : ((atr ?? 0) * (period - 1) + tr) / period;
  }
  return out;
}

export function summarizeMomentum(bars: OhlcvBar[], recentWindow = 20): MomentumSummary {
  const found = findMomentumBars(bars);
  const latest = found.at(-1) ?? null;
  const index = latest ? bars.findIndex((bar) => bar.date === latest.date) : -1;
  const recentFrom = bars[Math.max(0, bars.length - recentWindow)]?.date ?? "";
  const recent = found.filter((bar) => bar.date >= recentFrom);
  return {
    bars: found, latest, barsAgo: index >= 0 ? bars.length - 1 - index : null, recentCount: recent.length, recentWindow,
    upCount: recent.filter((bar) => bar.direction === "UP").length, downCount: recent.filter((bar) => bar.direction === "DOWN").length,
  };
}
