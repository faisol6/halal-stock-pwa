import { buildTechnicalSnapshot } from "../lib/indicators.ts";
import { screenHalalStatus, type HalalAssessment } from "../lib/halal.ts";
import { applyMarketCap } from "../lib/halal-market-cap.ts";
import { scoreSetup } from "../lib/setup-analysis.ts";
import { mockDataServices } from "../services/mock/index.ts";
import type { LiveFilingsProvider, LiveMarketProvider, LiveNewsProvider, LiveTerminalService } from "../services/live/contracts.ts";
import type { AnalysisRequest, SetupAnalysis } from "../types/analysis.ts";
import type { DataEnvelope, DataSourceMeta } from "../types/data-source.ts";
import type { HalalScreenInput } from "../types/halal.ts";
import type { MarketInterval, MarketRange, OhlcvBar, Quote, SplitEvent, StockSummary } from "../types/market.ts";
import type { Catalyst } from "../types/news.ts";
import { FileCacheStore } from "./cache/file-cache-store.ts";
import type { CacheStore } from "./cache/contracts.ts";
import { loadWithCache } from "./cache/load-with-cache.ts";
import { loadServerConfig, validateTicker } from "./config.ts";
import { ProviderConfigurationError } from "./providers/errors.ts";
import { ProviderHttpClient } from "./providers/http-client.ts";
import { SecProvider } from "./providers/sec/sec-provider.ts";
import { YahooProvider } from "./providers/yahoo/yahoo-provider.ts";

interface MockSources {
  search(query: string): Promise<StockSummary[]>;
  watchlist(): Promise<StockSummary[]>;
  quote(symbol: string): Promise<Quote>;
  history(symbol: string): Promise<OhlcvBar[]>;
  news(symbol: string): Promise<Catalyst[]>;
  halalInput(symbol: string): Promise<HalalScreenInput>;
}

export interface TerminalServiceDependencies {
  store: CacheStore;
  marketProvider: LiveMarketProvider;
  newsProvider: LiveNewsProvider;
  filingsProvider: LiveFilingsProvider;
  mock: MockSources;
  ttlMs: { quote: number; intradayHistory: number; dailyHistory: number; news: number; sec: number };
  now?: () => Date;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isQuote = (value: unknown): value is Quote => isObject(value) && typeof value.ticker === "string" && typeof value.price === "number";
const isBars = (value: unknown): value is OhlcvBar[] => isArray(value) && value.every((item) => isObject(item) && typeof item.date === "string" && typeof item.close === "number");
const isStocks = (value: unknown): value is StockSummary[] => isArray(value) && value.every((item) => isObject(item) && typeof item.ticker === "string");
const isNews = (value: unknown): value is Catalyst[] => isArray(value) && value.every((item) => isObject(item) && typeof item.headline === "string");
const isSplits = (value: unknown): value is SplitEvent[] => isArray(value) && value.every((item) => isObject(item) && typeof item.date === "string" && typeof item.numerator === "number" && typeof item.denominator === "number");
const isDividends = (value: unknown): value is { date: string; amount: number }[] => isArray(value) && value.every((item) => isObject(item) && typeof item.date === "string" && typeof item.amount === "number");
const isEarningsReports = (value: unknown): value is { ticker: string; cik: string; reports: string[] } => isObject(value) && typeof value.cik === "string" && isArray(value.reports) && value.reports.every((item) => typeof item === "string");
const isHalalInput = (value: unknown): value is HalalScreenInput => isObject(value) && typeof value.ticker === "string" && isObject(value.businessActivity) && isObject(value.impermissibleIncome);

const STATUS_RANK: Record<DataSourceMeta["status"], number> = {
  LIVE: 0, FRESH_CACHE: 1, DELAYED: 2, STALE_CACHE: 3, MOCK_FALLBACK: 4,
  CONFIGURATION_REQUIRED: 5, UNAVAILABLE: 6,
};

function mergeMeta(items: DataSourceMeta[], now: Date): DataSourceMeta {
  const strictest = [...items].sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status])[0];
  return {
    ...strictest,
    provider: [...new Set(items.map((item) => item.provider))].join(" + "),
    sourceLabel: [...new Set(items.map((item) => item.sourceLabel))].join("; "),
    marketTime: items.map((item) => item.marketTime).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null,
    fetchedAt: now.toISOString(),
    cacheAgeMs: Math.max(...items.map((item) => item.cacheAgeMs)),
    isDelayed: items.some((item) => item.isDelayed),
    warning: items.map((item) => item.warning).filter(Boolean).join(" | ") || null,
    errorReason: items.map((item) => item.errorReason).filter(Boolean).join(" | ") || null,
  };
}

export class TerminalService implements LiveTerminalService {
  private readonly dependencies: TerminalServiceDependencies;
  constructor(dependencies: TerminalServiceDependencies) { this.dependencies = dependencies; }
  private get now() { return this.dependencies.now ?? (() => new Date()); }

  searchStocks(query: string, forceRefresh = false) {
    const normalized = query.trim();
    if (!normalized) throw new RangeError("Search query is required");
    return loadWithCache({ cacheKey:`yahoo:search:${normalized.toLowerCase()}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.quote,
      validate:isStocks, fetchLive:()=>this.dependencies.marketProvider.searchStocks(normalized), mockFallback:()=>this.dependencies.mock.search(normalized), now:this.now, forceRefresh });
  }

  async getWatchlist(forceRefresh = false): Promise<DataEnvelope<StockSummary[]>> {
    const seeds = await this.dependencies.mock.watchlist();
    return loadWithCache({ cacheKey:"yahoo:watchlist", store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.quote, validate:isStocks,
      fetchLive:async()=>{ const quotes = await Promise.all(seeds.map((item)=>this.dependencies.marketProvider.getQuote(item.ticker))); const latest=quotes.map((item)=>item.data); return { data:latest, provider:"Yahoo Finance", sourceLabel:"Yahoo Finance public endpoint (unofficial)", marketTime:quotes.map((item)=>item.marketTime).filter((item): item is string=>Boolean(item)).sort().at(-1)??null, fetchedAt:this.now().toISOString(), isDelayed:true }; },
      mockFallback:()=>seeds, now:this.now, forceRefresh });
  }

  getQuote(symbol: string, forceRefresh = false) {
    const ticker = validateTicker(symbol);
    return loadWithCache({ cacheKey:`yahoo:quote:${ticker}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.quote, validate:isQuote,
      fetchLive:()=>this.dependencies.marketProvider.getQuote(ticker), mockFallback:()=>this.dependencies.mock.quote(ticker), now:this.now, forceRefresh });
  }

  getHistory(symbol: string, interval: MarketInterval, range: MarketRange, forceRefresh = false) {
    const ticker = validateTicker(symbol);
    const ttlMs = interval === "1d" ? this.dependencies.ttlMs.dailyHistory : this.dependencies.ttlMs.intradayHistory;
    return loadWithCache({ cacheKey:`yahoo:history:${ticker}:${interval}:${range}`, store:this.dependencies.store, ttlMs, validate:isBars,
      fetchLive:()=>this.dependencies.marketProvider.getHistory(ticker, interval, range), mockFallback:()=>this.dependencies.mock.history(ticker), now:this.now, forceRefresh });
  }

  async getSplits(symbol: string, forceRefresh = false): Promise<DataEnvelope<SplitEvent[]>> {
    const ticker = validateTicker(symbol);
    const provider = this.dependencies.marketProvider;
    if (!provider.getSplits) {
      return { data:null, meta:{ provider:"unavailable", sourceLabel:"Provider has no corporate-action data", marketTime:null, fetchedAt:this.now().toISOString(), cacheAgeMs:0, isDelayed:true, status:"UNAVAILABLE", warning:null, errorReason:"Split data unsupported" } };
    }
    // No mock fallback: an invented "no split" answer would hide a real price discontinuity.
    return loadWithCache({ cacheKey:`yahoo:splits:${ticker}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.dailyHistory, validate:isSplits,
      fetchLive:()=>provider.getSplits!(ticker), now:this.now, forceRefresh });
  }

  async getDividends(symbol: string, forceRefresh = false): Promise<DataEnvelope<{ date: string; amount: number }[]>> {
    const ticker = validateTicker(symbol);
    const provider = this.dependencies.marketProvider;
    if (!provider.getDividends) {
      return { data:null, meta:{ provider:"unavailable", sourceLabel:"Provider has no dividend data", marketTime:null, fetchedAt:this.now().toISOString(), cacheAgeMs:0, isDelayed:true, status:"UNAVAILABLE", warning:null, errorReason:"Dividend data unsupported" } };
    }
    // No mock fallback: invented dividends would make the purification amount wrong.
    return loadWithCache({ cacheKey:`yahoo:dividends:${ticker}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.dailyHistory, validate:isDividends,
      fetchLive:()=>provider.getDividends!(ticker), now:this.now, forceRefresh });
  }

  async getEarningsReports(symbol: string, forceRefresh = false): Promise<DataEnvelope<{ ticker: string; cik: string; reports: string[] }>> {
    const ticker = validateTicker(symbol);
    const provider = this.dependencies.filingsProvider;
    if (!provider.getEarningsReports) {
      return { data:null, meta:{ provider:"unavailable", sourceLabel:"Provider has no earnings filing data", marketTime:null, fetchedAt:this.now().toISOString(), cacheAgeMs:0, isDelayed:false, status:"UNAVAILABLE", warning:null, errorReason:"Earnings filings unsupported" } };
    }
    // A new release can land any day, so refresh more often than other SEC data. No mock fallback.
    return loadWithCache({ cacheKey:`sec:earnings-8k:${ticker}`, store:this.dependencies.store, ttlMs:Math.min(this.dependencies.ttlMs.sec, 6*3_600_000), validate:isEarningsReports,
      fetchLive:()=>provider.getEarningsReports!(ticker), now:this.now, isConfigurationError:(error)=>error instanceof ProviderConfigurationError, forceRefresh });
  }

  listCatalysts(symbol: string, forceRefresh = false) {
    const ticker = validateTicker(symbol);
    return loadWithCache({ cacheKey:`yahoo:news:explicit-tickers-v2:${ticker}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.news, validate:isNews,
      fetchLive:()=>this.dependencies.newsProvider.listCatalysts(ticker), mockFallback:()=>this.dependencies.mock.news(ticker), now:this.now, forceRefresh });
  }

  async getFundamentals(symbol: string, forceRefresh = false): Promise<DataEnvelope<HalalAssessment>> {
    const ticker = validateTicker(symbol);
    // v2: the screen changed (market-value ratios, impermissible income), so old cached inputs are not reused.
    const input = await loadWithCache({ cacheKey:`sec:halal:v2:${ticker}`, store:this.dependencies.store, ttlMs:this.dependencies.ttlMs.sec, validate:isHalalInput,
      fetchLive:()=>this.dependencies.filingsProvider.getHalalInput(ticker), mockFallback:()=>this.dependencies.mock.halalInput(ticker), now:this.now,
      isConfigurationError:(error)=>error instanceof ProviderConfigurationError, forceRefresh });
    if (!input.data?.financials) return { data: input.data ? screenHalalStatus(input.data) : null, meta: input.meta };
    // Market value changes daily, so the two market-value ratios are recomputed from cached SEC amounts.
    const [history, splits] = await Promise.all([
      this.getHistory(ticker, "1d", "1y", forceRefresh).catch(() => null),
      this.getSplits(ticker, forceRefresh).catch(() => null),
    ]);
    const usable = (meta: DataSourceMeta) => ["LIVE","DELAYED","FRESH_CACHE"].includes(meta.status);
    const priced = applyMarketCap(input.data, {
      bars: history?.data && usable(history.meta) ? history.data : null,
      splits: splits?.data && usable(splits.meta) ? splits.data : null,
      now: this.now(),
    });
    return { data: screenHalalStatus(priced), meta: input.meta };
  }

  async analyze(request: AnalysisRequest, forceRefresh = false): Promise<DataEnvelope<SetupAnalysis>> {
    if (request.mode !== "day" && request.mode !== "swing") throw new RangeError("invalid analysis mode");
    if (!Number.isFinite(request.portfolioUsd) || request.portfolioUsd <= 0) throw new RangeError("invalid portfolioUsd");
    if (![0.5, 1, 2].includes(request.riskPercent)) throw new RangeError("invalid riskPercent");
    const symbol = validateTicker(request.symbol);
    const primaryHistory = this.getHistory(symbol, request.mode === "day" ? "5m" : "1d", request.mode === "day" ? "5d" : "6mo", forceRefresh);
    const shortContext = request.mode === "day" ? this.getHistory(symbol, "1m", "1d", forceRefresh) : primaryHistory;
    const longContext = request.mode === "day" ? this.getHistory(symbol, "15m", "5d", forceRefresh) : primaryHistory;
    const [quote, history, shortHistory, longHistory, news, halal] = await Promise.all([
      this.getQuote(symbol, forceRefresh),
      primaryHistory,
      shortContext,
      longContext,
      this.listCatalysts(symbol, forceRefresh),
      this.getFundamentals(symbol, forceRefresh),
    ]);
    const meta = mergeMeta([quote.meta, history.meta, shortHistory.meta, longHistory.meta, halal.meta], this.now());
    if (!quote.data || !history.data || !shortHistory.data || !longHistory.data) return { data:null, meta };
    const halalUsable = halal.data && !["MOCK_FALLBACK","CONFIGURATION_REQUIRED","UNAVAILABLE"].includes(halal.meta.status);
    const newsUsable = news.data && ["LIVE","DELAYED","FRESH_CACHE"].includes(news.meta.status);
    const halalAssessment: HalalAssessment = halalUsable ? halal.data! : {
      ticker: symbol,
      standard: "Educational preliminary screen — evidence unavailable",
      status: "REVIEW_REQUIRED",
      criteria: [],
      disclaimer: "ยังไม่มีหลักฐาน SEC ที่ตรวจสอบได้ จึงห้ามถือว่าเป็นหุ้น Halal และห้ามเปิดแผนซื้อขายจากผลนี้",
    };
    return { data: scoreSetup({ symbol, mode:request.mode, evaluatedAt:this.now().toISOString(), primaryBars:history.data,
      contextBars:{ short:shortHistory.data, long:longHistory.data }, technical:buildTechnicalSnapshot(history.data), quote:quote.data,
      catalysts:newsUsable ? news.data! : [], halal:halalAssessment, dataMeta:meta,
      priceMeta:{quote:quote.meta,primary:history.meta,short:shortHistory.meta,long:longHistory.meta}, portfolioUsd:request.portfolioUsd, riskPercent:request.riskPercent }), meta };
  }
}

const config = loadServerConfig();
const yahooHttp = new ProviderHttpClient({ timeoutMs:config.upstreamTimeoutMs, retryCount:config.retryCount });
const secHttp = new ProviderHttpClient({ timeoutMs:config.upstreamTimeoutMs, retryCount:config.retryCount });
const yahoo = new YahooProvider(yahooHttp);
const sec = new SecProvider(secHttp, config.secUserAgent);

export const liveTerminalService = new TerminalService({
  store:new FileCacheStore(config.cacheDirectory), marketProvider:yahoo, newsProvider:yahoo, filingsProvider:sec, ttlMs:config.ttlMs,
  mock:{ search:(q)=>mockDataServices.market.searchStocks(q), watchlist:()=>mockDataServices.market.getWatchlist(), quote:(s)=>mockDataServices.market.getQuote(s),
    history:(s)=>mockDataServices.market.getHistory(s), news:(s)=>mockDataServices.news.listCatalysts({ticker:s}), halalInput:(s)=>mockDataServices.filings.getHalalInput(s) },
});
