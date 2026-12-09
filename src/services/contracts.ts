import type { HalalScreenInput } from "../types/halal.ts";
import type { OhlcvBar, Quote, StockSummary } from "../types/market.ts";
import type { Catalyst, CatalystFilter } from "../types/news.ts";

export interface MarketDataService {
  searchStocks(query: string): Promise<StockSummary[]>;
  getWatchlist(): Promise<StockSummary[]>;
  getQuote(ticker: string): Promise<Quote>;
  getHistory(ticker: string): Promise<OhlcvBar[]>;
}

export interface FilingsService {
  getHalalInput(ticker: string): Promise<HalalScreenInput>;
}

export interface NewsService {
  listCatalysts(filter?: CatalystFilter): Promise<Catalyst[]>;
}

export interface DashboardDataServices {
  market: MarketDataService;
  filings: FilingsService;
  news: NewsService;
}

export class DataNotFoundError extends Error {
  constructor(entity: string, key: string) {
    super(`${entity} not found: ${key}`);
    this.name = "DataNotFoundError";
  }
}
