import type { MarketInterval, MarketRange } from "../../types/market.ts";

export type ChartView = "1D" | "5D" | "1M" | "3M" | "6M" | "YTD" | "1Y";

export interface ChartRequest {
  interval: MarketInterval;
  range: MarketRange;
}

const chartRequests: Readonly<Record<ChartView, Readonly<ChartRequest>>> = Object.freeze({
  "1D": Object.freeze({ interval: "1m", range: "1d" }),
  "5D": Object.freeze({ interval: "5m", range: "5d" }),
  "1M": Object.freeze({ interval: "15m", range: "1mo" }),
  "3M": Object.freeze({ interval: "1d", range: "3mo" }),
  "6M": Object.freeze({ interval: "1d", range: "6mo" }),
  YTD: Object.freeze({ interval: "1d", range: "ytd" }),
  "1Y": Object.freeze({ interval: "1d", range: "1y" }),
});

/** Thai labels: short for buttons, plain for "what one candle means". */
export const CHART_VIEW_LABEL: Readonly<Record<ChartView, { short: string; plain: string }>> = Object.freeze({
  "1D": { short: "1 วัน", plain: "1 วัน · แท่งละ 1 นาที" },
  "5D": { short: "5 วัน", plain: "5 วัน · แท่งละ 5 นาที" },
  "1M": { short: "1 เดือน", plain: "1 เดือน · แท่งละ 15 นาที" },
  "3M": { short: "3 เดือน", plain: "3 เดือน · แท่งละ 1 วัน" },
  "6M": { short: "6 เดือน", plain: "6 เดือน · แท่งละ 1 วัน" },
  YTD: { short: "ต้นปี", plain: "ตั้งแต่ต้นปี · แท่งละ 1 วัน" },
  "1Y": { short: "1 ปี", plain: "1 ปี · แท่งละ 1 วัน" },
});

export function chartRequestFor(view: ChartView): Readonly<ChartRequest> {
  return chartRequests[view];
}
