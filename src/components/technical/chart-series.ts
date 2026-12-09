import type { CandlestickData, HistogramData, UTCTimestamp } from "lightweight-charts";

import type { OhlcvBar } from "../../types/market.ts";

export type CandlestickPoint = CandlestickData<UTCTimestamp>;
export type VolumePoint = HistogramData<UTCTimestamp>;

export type ChartSeriesResult<T> =
  | { status: "ready"; data: T[] }
  | { status: "insufficient"; reason: "NOT_ENOUGH_BARS" };

const upColor = "rgba(52, 211, 153, 0.45)";
const downColor = "rgba(251, 113, 133, 0.45)";

function normalizedBars(bars: OhlcvBar[]): Array<OhlcvBar & { time: UTCTimestamp }> {
  if (bars.length < 2) return [];

  const seen = new Set<number>();
  return bars
    .map((bar) => {
      const milliseconds = Date.parse(bar.date);
      const values = [bar.open, bar.high, bar.low, bar.close, bar.volume];
      if (!Number.isFinite(milliseconds) || values.some((value) => !Number.isFinite(value))) {
        throw new RangeError("Chart bars require finite timestamps and values");
      }

      const seconds = Math.floor(milliseconds / 1_000);
      if (seen.has(seconds)) throw new RangeError("Chart bars contain a duplicate timestamp");
      seen.add(seconds);

      return { ...bar, time: seconds as UTCTimestamp };
    })
    .sort((left, right) => left.time - right.time);
}

export function toCandlestickSeries(bars: OhlcvBar[]): ChartSeriesResult<CandlestickPoint> {
  const normalized = normalizedBars(bars);
  if (normalized.length < 2) return { status: "insufficient", reason: "NOT_ENOUGH_BARS" };

  return {
    status: "ready",
    data: normalized.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })),
  };
}

export function toVolumeSeries(bars: OhlcvBar[]): ChartSeriesResult<VolumePoint> {
  const normalized = normalizedBars(bars);
  if (normalized.length < 2) return { status: "insufficient", reason: "NOT_ENOUGH_BARS" };

  return {
    status: "ready",
    data: normalized.map(({ time, open, close, volume }) => ({
      time,
      value: volume,
      color: close >= open ? upColor : downColor,
    })),
  };
}
