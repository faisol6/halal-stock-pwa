import type { TechnicalSnapshot } from "../../lib/indicators.ts";
import type { OhlcvBar, Quote } from "../../types/market.ts";

export type TradePlan =
  | { status: "insufficient" }
  | {
      status: "ready";
      entries: number[];
      stopLoss: number;
      targets: number[];
      estimated: true;
    };

export interface IndicatorRow {
  label: string;
  value: string;
  signal: "positive" | "negative" | "neutral";
}

function roundPrice(value: number) {
  return Number(value.toFixed(2));
}

export function buildTradePlan(quote: Quote, snapshot: TechnicalSnapshot): TradePlan {
  if (
    snapshot.atr.status !== "ready" ||
    snapshot.support.status !== "ready" ||
    snapshot.resistance.status !== "ready"
  ) {
    return { status: "insufficient" };
  }

  const atr = snapshot.atr.value;
  return {
    status: "ready",
    entries: [
      roundPrice(quote.price),
      roundPrice(Math.max(snapshot.support.value, quote.price - atr * 0.5)),
      roundPrice(snapshot.support.value),
    ],
    stopLoss: roundPrice(snapshot.support.value - atr),
    targets: [1, 2, 3].map((multiple) => roundPrice(quote.price + atr * multiple)),
    estimated: true,
  };
}

export function buildChartPolyline(
  bars: OhlcvBar[],
  width: number,
  height: number,
  padding: number,
) {
  if (
    bars.length < 2 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= padding * 2 ||
    height <= padding * 2 ||
    bars.some((bar) => !Number.isFinite(bar.close))
  ) {
    return null;
  }

  const closes = bars.map((bar) => bar.close);
  const minimum = Math.min(...closes);
  const maximum = Math.max(...closes);
  const range = maximum - minimum;
  const availableWidth = width - padding * 2;
  const availableHeight = height - padding * 2;

  return closes
    .map((close, index) => {
      const x = padding + (index / (closes.length - 1)) * availableWidth;
      const y =
        range === 0
          ? height / 2
          : padding + ((maximum - close) / range) * availableHeight;
      return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`;
    })
    .join(" ");
}

function indicatorValue(
  value: TechnicalSnapshot["ema9"],
  digits = 2,
) {
  return value.status === "ready" ? value.value.toFixed(digits) : "Insufficient data";
}

export function indicatorRows(snapshot: TechnicalSnapshot): IndicatorRow[] {
  const macdValue =
    snapshot.macd.status === "ready"
      ? `${snapshot.macd.macd.toFixed(2)} / ${snapshot.macd.signal.toFixed(2)}`
      : "Insufficient data";
  const macdSignal =
    snapshot.macd.status === "ready"
      ? snapshot.macd.histogram >= 0
        ? "positive"
        : "negative"
      : "neutral";

  return [
    { label: "EMA 9", value: indicatorValue(snapshot.ema9), signal: "neutral" },
    { label: "EMA 20", value: indicatorValue(snapshot.ema20), signal: "neutral" },
    { label: "EMA 50", value: indicatorValue(snapshot.ema50), signal: "neutral" },
    {
      label: "RSI 14",
      value: indicatorValue(snapshot.rsi, 1),
      signal:
        snapshot.rsi.status === "ready" && snapshot.rsi.value > 70
          ? "negative"
          : snapshot.rsi.status === "ready" && snapshot.rsi.value >= 50
            ? "positive"
            : "neutral",
    },
    { label: "MACD", value: macdValue, signal: macdSignal },
    { label: "VWAP", value: indicatorValue(snapshot.vwap), signal: "neutral" },
    { label: "ATR 14", value: indicatorValue(snapshot.atr), signal: "neutral" },
    { label: "Support", value: indicatorValue(snapshot.support), signal: "positive" },
    { label: "Resistance", value: indicatorValue(snapshot.resistance), signal: "negative" },
  ];
}
