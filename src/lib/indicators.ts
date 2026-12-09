import type { OhlcvBar } from "../types/market.ts";

export type IndicatorValue =
  | { status: "ready"; value: number }
  | { status: "insufficient" };

export type MacdValue =
  | { status: "ready"; macd: number; signal: number; histogram: number }
  | { status: "insufficient" };

export interface TechnicalSnapshot {
  ema9: IndicatorValue;
  ema20: IndicatorValue;
  ema50: IndicatorValue;
  rsi: IndicatorValue;
  macd: MacdValue;
  vwap: IndicatorValue;
  atr: IndicatorValue;
  support: IndicatorValue;
  resistance: IndicatorValue;
}

function hasOnlyFiniteValues(values: number[]) {
  return values.every(Number.isFinite);
}

function emaSeries(values: number[], period: number) {
  const multiplier = 2 / (period + 1);
  let current = values[0];

  return values.map((value, index) => {
    if (index > 0) {
      current = value * multiplier + current * (1 - multiplier);
    }
    return current;
  });
}

function isValidBar(bar: OhlcvBar) {
  return hasOnlyFiniteValues([
    bar.open,
    bar.high,
    bar.low,
    bar.close,
    bar.volume,
  ]);
}

export function calculateEma(closes: number[], period: number): IndicatorValue {
  if (period < 1) {
    throw new RangeError("EMA period must be at least 1");
  }

  if (closes.length < period || !hasOnlyFiniteValues(closes)) {
    return { status: "insufficient" };
  }

  const series = emaSeries(closes, period);
  const value = series.at(-1)!;

  return { status: "ready", value };
}

export function calculateRsi(
  closes: number[],
  period = 14,
): IndicatorValue {
  if (period < 1) {
    throw new RangeError("RSI period must be at least 1");
  }
  if (closes.length < period + 1 || !hasOnlyFiniteValues(closes)) {
    return { status: "insufficient" };
  }

  const changes = closes.slice(1).map((close, index) => close - closes[index]);
  let averageGain =
    changes.slice(0, period).reduce((sum, change) => sum + Math.max(change, 0), 0) /
    period;
  let averageLoss =
    changes.slice(0, period).reduce((sum, change) => sum + Math.max(-change, 0), 0) /
    period;

  for (const change of changes.slice(period)) {
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }

  if (averageLoss === 0) {
    return { status: "ready", value: averageGain === 0 ? 50 : 100 };
  }

  const relativeStrength = averageGain / averageLoss;
  return { status: "ready", value: 100 - 100 / (1 + relativeStrength) };
}

export function calculateMacd(closes: number[]): MacdValue {
  if (closes.length < 34 || !hasOnlyFiniteValues(closes)) {
    return { status: "insufficient" };
  }

  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const macdSeries = closes.map((_, index) => ema12[index] - ema26[index]);
  const signalSeries = emaSeries(macdSeries, 9);
  const macd = macdSeries.at(-1)!;
  const signal = signalSeries.at(-1)!;

  return { status: "ready", macd, signal, histogram: macd - signal };
}

export function calculateVwap(bars: OhlcvBar[]): IndicatorValue {
  if (bars.length === 0 || bars.some((item) => !isValidBar(item))) {
    return { status: "insufficient" };
  }

  const totals = bars.reduce(
    (result, item) => {
      const typicalPrice = (item.high + item.low + item.close) / 3;
      return {
        priceVolume: result.priceVolume + typicalPrice * item.volume,
        volume: result.volume + item.volume,
      };
    },
    { priceVolume: 0, volume: 0 },
  );

  return totals.volume > 0
    ? { status: "ready", value: totals.priceVolume / totals.volume }
    : { status: "insufficient" };
}

export function calculateAtr(
  bars: OhlcvBar[],
  period = 14,
): IndicatorValue {
  if (period < 1) {
    throw new RangeError("ATR period must be at least 1");
  }
  if (bars.length < period + 1 || bars.some((item) => !isValidBar(item))) {
    return { status: "insufficient" };
  }

  const trueRanges = bars.map((item, index) => {
    if (index === 0) {
      return item.high - item.low;
    }
    const previousClose = bars[index - 1].close;
    return Math.max(
      item.high - item.low,
      Math.abs(item.high - previousClose),
      Math.abs(item.low - previousClose),
    );
  });
  let atr =
    trueRanges.slice(0, period).reduce((sum, range) => sum + range, 0) / period;

  for (const range of trueRanges.slice(period)) {
    atr = (atr * (period - 1) + range) / period;
  }

  return { status: "ready", value: atr };
}

export function calculateSupportResistance(
  bars: OhlcvBar[],
  window = 20,
) {
  if (window < 1) {
    throw new RangeError("Support/resistance window must be at least 1");
  }
  if (bars.length < window || bars.some((item) => !isValidBar(item))) {
    return {
      support: { status: "insufficient" } as IndicatorValue,
      resistance: { status: "insufficient" } as IndicatorValue,
    };
  }

  const recent = bars.slice(-window);
  return {
    support: {
      status: "ready",
      value: Math.min(...recent.map((item) => item.low)),
    } as IndicatorValue,
    resistance: {
      status: "ready",
      value: Math.max(...recent.map((item) => item.high)),
    } as IndicatorValue,
  };
}

export function buildTechnicalSnapshot(bars: OhlcvBar[]): TechnicalSnapshot {
  const closes = bars.map((item) => item.close);
  const levels = calculateSupportResistance(bars);

  return {
    ema9: calculateEma(closes, 9),
    ema20: calculateEma(closes, 20),
    ema50: calculateEma(closes, 50),
    rsi: calculateRsi(closes),
    macd: calculateMacd(closes),
    vwap: calculateVwap(bars),
    atr: calculateAtr(bars),
    support: levels.support,
    resistance: levels.resistance,
  };
}
