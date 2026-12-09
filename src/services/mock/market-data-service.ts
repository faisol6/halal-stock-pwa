import { MOCK_HISTORY } from "../../data/mock-history.ts";
import { MOCK_QUOTES, toStockSummary } from "../../data/mock-stocks.ts";
import type { MarketDataService } from "../contracts.ts";
import { DataNotFoundError } from "../contracts.ts";

function normalizeTicker(ticker: string) {
  return ticker.trim().toUpperCase();
}

function cloneQuote(ticker: string) {
  const normalized = normalizeTicker(ticker);
  const quote = MOCK_QUOTES.find((item) => item.ticker === normalized);

  if (!quote) {
    throw new DataNotFoundError("Quote", normalized);
  }

  return { ...quote };
}

export const mockMarketDataService: MarketDataService = {
  async searchStocks(query) {
    const normalized = query.trim().toLowerCase();
    const matches = normalized
      ? MOCK_QUOTES.filter(
          (quote) =>
            quote.ticker.toLowerCase().includes(normalized) ||
            quote.name.toLowerCase().includes(normalized),
        )
      : MOCK_QUOTES;

    return matches.map((quote) => ({ ...toStockSummary(quote) }));
  },
  async getWatchlist() {
    return MOCK_QUOTES.map((quote) => ({ ...toStockSummary(quote) }));
  },
  async getQuote(ticker) {
    return cloneQuote(ticker);
  },
  async getHistory(ticker) {
    const normalized = normalizeTicker(ticker);
    const history = MOCK_HISTORY[normalized];

    if (!history) {
      throw new DataNotFoundError("Price history", normalized);
    }

    return history.map((bar) => ({ ...bar }));
  },
};
