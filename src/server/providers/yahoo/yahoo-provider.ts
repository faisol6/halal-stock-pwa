import { classifyCatalyst } from "../../../lib/catalyst-classifier.ts";
import type {
  LiveMarketProvider,
  LiveNewsProvider,
} from "../../../services/live/contracts.ts";
import type { ProviderPayload } from "../../../types/data-source.ts";
import type { DividendEvent } from "../../../types/portfolio.ts";
import type {
  MarketInterval,
  MarketRange,
  OhlcvBar,
  Quote,
  SplitEvent,
  StockSummary,
} from "../../../types/market.ts";
import type { Catalyst } from "../../../types/news.ts";
import { validateTicker } from "../../config.ts";
import type { ProviderHttpClient } from "../http-client.ts";
import {
  normalizeYahooHistory,
  normalizeYahooNews,
  normalizeYahooQuote,
  normalizeYahooSearch,
  normalizeYahooSplits,
  normalizeYahooDividends,
  YAHOO_SOURCE,
} from "./yahoo-normalizers.ts";

interface JsonClient {
  getJson<T>(url: URL, init?: RequestInit): Promise<T>;
}

const YAHOO_HOST = "https://query1.finance.yahoo.com";
const DELAY_WARNING =
  "Yahoo Finance is an unofficial public endpoint and may be delayed or unavailable.";

export class YahooProvider implements LiveMarketProvider, LiveNewsProvider {
  private readonly http: JsonClient;
  private readonly now: () => Date;

  constructor(
    http: Pick<ProviderHttpClient, "getJson">,
    now: () => Date = () => new Date(),
  ) {
    this.http = http;
    this.now = now;
  }

  async searchStocks(query: string): Promise<ProviderPayload<StockSummary[]>> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) throw new RangeError("Search query is required");
    const url = new URL("/v1/finance/search", YAHOO_HOST);
    url.searchParams.set("q", normalizedQuery);
    url.searchParams.set("quotesCount", "10");
    url.searchParams.set("newsCount", "0");
    const data = normalizeYahooSearch(await this.http.getJson<unknown>(url));
    return this.payload(data, null);
  }

  async getQuote(symbol: string): Promise<ProviderPayload<Quote>> {
    const url = this.chartUrl(validateTicker(symbol), "1m", "1d", true);
    const data = normalizeYahooQuote(await this.http.getJson<unknown>(url));
    return this.payload(data, data.asOf);
  }

  async getHistory(
    symbol: string,
    interval: MarketInterval,
    range: MarketRange,
  ): Promise<ProviderPayload<OhlcvBar[]>> {
    const url = this.chartUrl(validateTicker(symbol), interval, range);
    const data = normalizeYahooHistory(await this.http.getJson<unknown>(url));
    return this.payload(data, data.at(-1)?.date ?? null);
  }

  async getSplits(symbol: string): Promise<ProviderPayload<SplitEvent[]>> {
    const url = this.chartUrl(validateTicker(symbol), "1d", "2y");
    const data = normalizeYahooSplits(await this.http.getJson<unknown>(url));
    return this.payload(data, data.at(-1)?.date ?? null);
  }

  async getDividends(symbol: string): Promise<ProviderPayload<DividendEvent[]>> {
    const url = this.chartUrl(validateTicker(symbol), "1d", "2y");
    const data = normalizeYahooDividends(await this.http.getJson<unknown>(url));
    return this.payload(data, data.at(-1)?.date ?? null);
  }

  async listCatalysts(symbol: string): Promise<ProviderPayload<Catalyst[]>> {
    const ticker = validateTicker(symbol);
    const url = new URL("/v1/finance/search", YAHOO_HOST);
    url.searchParams.set("q", ticker);
    url.searchParams.set("quotesCount", "0");
    url.searchParams.set("newsCount", "20");
    const items = normalizeYahooNews(await this.http.getJson<unknown>(url), ticker);
    const data = items.map((item): Catalyst => {
      const classification = classifyCatalyst({ headline: item.headline });
      return {
        id: item.id,
        headline: item.headline,
        summary: "Open the original source for the full article and context.",
        thaiSummary: classification.thaiSummary,
        thaiSummaryKind: "RULE_BASED_IMPACT",
        publishedAt: item.publishedAt,
        source: item.source,
        sourceUrl: item.sourceUrl,
        tickers: item.tickers,
        category: classification.category,
        sentiment: classification.sentiment,
        impact: classification.impact,
        hot: classification.hot,
      };
    });
    const marketTime = data.reduce<string | null>(
      (latest, item) =>
        latest === null || item.publishedAt > latest ? item.publishedAt : latest,
      null,
    );
    return this.payload(data, marketTime);
  }

  private chartUrl(
    symbol: string,
    interval: MarketInterval,
    range: MarketRange,
    includePrePost = false,
  ) {
    const url = new URL(
      `/v8/finance/chart/${encodeURIComponent(symbol)}`,
      YAHOO_HOST,
    );
    url.searchParams.set("interval", interval);
    url.searchParams.set("range", range);
    url.searchParams.set("includePrePost", includePrePost ? "true" : "false");
    url.searchParams.set("events", "div,splits");
    return url;
  }

  private payload<T>(data: T, marketTime: string | null): ProviderPayload<T> {
    return {
      data,
      provider: "Yahoo Finance",
      sourceLabel: YAHOO_SOURCE,
      marketTime,
      fetchedAt: this.now().toISOString(),
      isDelayed: true,
      warning: DELAY_WARNING,
    };
  }
}
