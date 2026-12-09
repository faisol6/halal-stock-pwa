import type { HalalScreenInput } from "../../types/halal.ts";
import type { HalalAssessment } from "../../lib/halal.ts";
import type {
  AnalysisRequest,
  SetupAnalysis,
} from "../../types/analysis.ts";
import type {
  DataEnvelope,
  ProviderPayload,
} from "../../types/data-source.ts";
import type {
  MarketInterval,
  MarketRange,
  OhlcvBar,
  Quote,
  SplitEvent,
  StockSummary,
} from "../../types/market.ts";
import type { Catalyst } from "../../types/news.ts";
import type { UniverseSecurity } from "../../types/universe.ts";

export interface LiveMarketProvider {
  searchStocks(query: string): Promise<ProviderPayload<StockSummary[]>>;
  getQuote(symbol: string): Promise<ProviderPayload<Quote>>;
  getHistory(
    symbol: string,
    interval: MarketInterval,
    range: MarketRange,
  ): Promise<ProviderPayload<OhlcvBar[]>>;
  /** Optional: not every provider exposes corporate actions. */
  getSplits?(symbol: string): Promise<ProviderPayload<SplitEvent[]>>;
  /** Optional: cash dividends per share (ex-dates) for purification. */
  getDividends?(symbol: string): Promise<ProviderPayload<{ date: string; amount: number }[]>>;
}

export interface LiveNewsProvider {
  listCatalysts(symbol: string): Promise<ProviderPayload<Catalyst[]>>;
}

export interface LiveFilingsProvider {
  getHalalInput(symbol: string): Promise<ProviderPayload<HalalScreenInput>>;
  listUniverse(): Promise<ProviderPayload<UniverseSecurity[]>>;
  /** Optional: past earnings-release filing dates (newest first). */
  getEarningsReports?(symbol: string): Promise<ProviderPayload<{ ticker: string; cik: string; reports: string[] }>>;
}

export interface LiveTerminalService {
  searchStocks(query: string, forceRefresh?: boolean): Promise<DataEnvelope<StockSummary[]>>;
  getWatchlist(forceRefresh?: boolean): Promise<DataEnvelope<StockSummary[]>>;
  getQuote(symbol: string, forceRefresh?: boolean): Promise<DataEnvelope<Quote>>;
  getHistory(
    symbol: string,
    interval: MarketInterval,
    range: MarketRange,
    forceRefresh?: boolean,
  ): Promise<DataEnvelope<OhlcvBar[]>>;
  listCatalysts(symbol: string, forceRefresh?: boolean): Promise<DataEnvelope<Catalyst[]>>;
  getFundamentals(symbol: string, forceRefresh?: boolean): Promise<DataEnvelope<HalalAssessment>>;
  analyze(request: AnalysisRequest, forceRefresh?: boolean): Promise<DataEnvelope<SetupAnalysis>>;
}
