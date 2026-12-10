export type ExtendedHoursSession = "PRE" | "POST";

export interface ExtendedHoursQuote {
  session: ExtendedHoursSession;
  price: number;
  change: number;
  changePercent: number;
  asOf: string | null;
}

export interface StockSummary {
  ticker: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  marketCap: number | null;
  volume: number | null;
  currency: "USD";
  extendedHours?: ExtendedHoursQuote | null;
}

export interface Quote extends StockSummary {
  price: number;
  changePercent: number;
  volume: number;
  change: number;
  previousClose: number;
  asOf: string;
  source: string;
}

export interface OhlcvBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SplitEvent {
  date: string;
  numerator: number;
  denominator: number;
  ratio: string;
}

export type MarketInterval = "1m" | "5m" | "15m" | "1d";

export type MarketRange = "1d" | "5d" | "1mo" | "3mo" | "6mo" | "ytd" | "1y" | "2y";
