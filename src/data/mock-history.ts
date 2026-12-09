import type { OhlcvBar } from "../types/market.ts";
import { MOCK_QUOTES } from "./mock-stocks.ts";

function generateHistory(ticker: string, currentPrice: number): OhlcvBar[] {
  const tickerSeed = ticker.charCodeAt(0) + ticker.charCodeAt(ticker.length - 1);
  const bars: OhlcvBar[] = [];

  for (let index = 0; index < 64; index += 1) {
    const daysAgo = 63 - index;
    const date = new Date(Date.UTC(2026, 8, 26 - daysAgo));
    const trend = 0.78 + index * 0.0035;
    const wave = Math.sin((index + tickerSeed) / 4) * 0.025;
    const close = Number((currentPrice * (trend + wave)).toFixed(2));
    const open = Number((close * (1 - Math.sin(index + tickerSeed) * 0.008)).toFixed(2));
    const high = Number((Math.max(open, close) * 1.018).toFixed(2));
    const low = Number((Math.min(open, close) * 0.982).toFixed(2));
    const volume = Math.round(600_000 + tickerSeed * 8_000 + index * 21_000);

    bars.push({
      date: date.toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume,
    });
  }

  return bars;
}

export const MOCK_HISTORY: Record<string, OhlcvBar[]> = Object.fromEntries(
  MOCK_QUOTES.map((quote) => [quote.ticker, generateHistory(quote.ticker, quote.price)]),
);
