import type { HalalAssessment } from "../../lib/halal.ts";
import type { AnalysisRequest, SetupAnalysis } from "../../types/analysis.ts";
import type { DataEnvelope, DataStatus } from "../../types/data-source.ts";
import type { MarketInterval, MarketRange, OhlcvBar, Quote, StockSummary } from "../../types/market.ts";
import type { Catalyst } from "../../types/news.ts";
import type { JournalResponse, PaperTradeRecord, PaperTradeUpdate } from "../../types/journal.ts";
import type { UniverseSearchResult } from "../../types/universe.ts";
import type { DiscoveryCandidateResult, DiscoveryView } from "../../types/discovery.ts";
import type { ScanProgress } from "../../server/discovery/contracts.ts";
import {isEventWatchResult} from "../../types/event-watch.ts";
import type {EventAction,EventView,PriceBand,EventWatchResult} from "../../types/event-watch.ts";

const statuses = new Set<DataStatus>(["LIVE","DELAYED","FRESH_CACHE","STALE_CACHE","MOCK_FALLBACK","CONFIGURATION_REQUIRED","UNAVAILABLE"]);
const object=(value:unknown):value is Record<string,unknown>=>typeof value==="object"&&value!==null;
const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
const nullableString=(value:unknown)=>value===null||typeof value==="string";
const nullableFinite=(value:unknown)=>value===null||finite(value);
const stock=(value:unknown)=>object(value)&&typeof value.ticker==="string"&&typeof value.name==="string"&&nullableFinite(value.price)&&nullableFinite(value.changePercent)&&nullableFinite(value.marketCap)&&nullableFinite(value.volume);
const stocks=(value:unknown)=>Array.isArray(value)&&value.every(stock);
const universeResult=(value:unknown)=>object(value)&&stock(value)&&typeof value.cik==="string"&&["NASDAQ","NYSE","NYSEAMERICAN","OTC","OTHER"].includes(String(value.exchange))&&["COMMON_STOCK","FUND_OR_ETF","WARRANT_OR_PREFERRED","AMBIGUOUS"].includes(String(value.securityType))&&["ELIGIBLE","REVIEW","EXCLUDED"].includes(String(value.eligibility))&&nullableString(value.reason)&&["SEC","YAHOO_SUPPLEMENT"].includes(String(value.catalogSource));
const universeResults=(value:unknown)=>Array.isArray(value)&&value.every(universeResult);
const bars=(value:unknown)=>Array.isArray(value)&&value.every((item)=>object(item)&&typeof item.date==="string"&&[item.open,item.high,item.low,item.close,item.volume].every(finite));
const catalysts=(value:unknown)=>Array.isArray(value)&&value.every((item)=>object(item)&&typeof item.headline==="string"&&typeof item.publishedAt==="string"&&Array.isArray(item.tickers));
const halal=(value:unknown)=>object(value)&&typeof value.ticker==="string"&&typeof value.status==="string"&&Array.isArray(value.criteria);
const analysis=(value:unknown)=>object(value)&&typeof value.symbol==="string"&&typeof value.finalLabel==="string"&&Array.isArray(value.factors)&&Array.isArray(value.blockers)&&object(value.riskPlan);
const scanProgress=(value:unknown)=>object(value)&&typeof value.runId==="string"&&typeof value.total==="number"&&typeof value.completed==="number"&&typeof value.state==="string";
const discoveryCandidates=(value:unknown)=>Array.isArray(value)&&value.every((item)=>object(item)&&typeof item.ticker==="string"&&typeof item.category==="string"&&typeof item.score==="number"&&Array.isArray(item.reasons)&&Array.isArray(item.invalidationConditions));

export class TerminalApiError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) { super(message); this.name = "TerminalApiError"; this.status = status; }
}

function isEnvelope(value: unknown): value is DataEnvelope<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const root = value as Record<string, unknown>; const meta = root.meta;
  if (!("data" in root) || !object(meta)) return false;
  return statuses.has(meta.status as DataStatus)&&typeof meta.provider==="string"&&typeof meta.sourceLabel==="string"&&
    nullableString(meta.marketTime)&&typeof meta.fetchedAt==="string"&&Number.isFinite(Date.parse(meta.fetchedAt))&&finite(meta.cacheAgeMs)&&meta.cacheAgeMs>=0&&
    typeof meta.isDelayed==="boolean"&&nullableString(meta.warning)&&nullableString(meta.errorReason);
}

export class TerminalApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  constructor(fetchImpl: typeof fetch = fetch, baseUrl = "/api/live") { this.fetchImpl = fetchImpl.bind(globalThis); this.baseUrl = baseUrl.replace(/\/$/, ""); }

  private async get<T>(path: string, parameters: Record<string, string> = {}, signal?: AbortSignal, validate:(value:unknown)=>boolean=()=>true): Promise<DataEnvelope<T>> {
    const query = new URLSearchParams(parameters).toString();
    const response = await this.fetchImpl(`${this.baseUrl}/${path}${query ? `?${query}` : ""}`, { signal });
    let body: unknown;
    try { body = await response.json(); } catch { throw new TerminalApiError("API returned non-JSON data", response.status); }
    if (!isEnvelope(body)) {
      if (!response.ok) throw new TerminalApiError("API request failed", response.status);
      throw new TerminalApiError("API returned a malformed envelope", response.status);
    }
    if (body.data !== null && !validate(body.data)) throw new TerminalApiError("API returned malformed endpoint data", response.status);
    return body as DataEnvelope<T>;
  }

  private async mutate<T>(path:string,method:"POST"|"DELETE"|"PATCH",payload:unknown,validate:(value:unknown)=>boolean):Promise<DataEnvelope<T>>{
    const response=await this.fetchImpl(`${this.baseUrl}/${path}`,{method,headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
    let body:unknown;
    try{body=await response.json();}catch{throw new TerminalApiError("API returned non-JSON data",response.status);}
    if(!isEnvelope(body)){if(!response.ok)throw new TerminalApiError("API request failed",response.status);throw new TerminalApiError("API returned a malformed envelope",response.status);}
    if(body.data!==null&&!validate(body.data))throw new TerminalApiError("API returned malformed endpoint data",response.status);
    return body as DataEnvelope<T>;
  }

  private refresh(forceRefresh:boolean):Record<string,string>{return forceRefresh?{refresh:"1"}:{};}
  searchStocks(query: string, signal?: AbortSignal, forceRefresh=false) { return this.get<StockSummary[]>("search", { q:query,...this.refresh(forceRefresh) }, signal,stocks); }
  searchUniverse(query:string,signal?:AbortSignal,forceRefresh=false){return this.get<UniverseSearchResult[]>("universe/search",{q:query,...this.refresh(forceRefresh)},signal,universeResults);}
  getWatchlist(signal?: AbortSignal, forceRefresh=false) { return this.get<StockSummary[]>("watchlist", this.refresh(forceRefresh), signal,stocks); }
  getWatchlistForTickers(tickers: string[], signal?: AbortSignal, forceRefresh = false) {
    return this.get<StockSummary[]>("watchlist", { ...(tickers.length ? { tickers: tickers.join(",") } : {}), ...this.refresh(forceRefresh) }, signal, stocks);
  }
  addWatchlistTicker(ticker:string){return this.mutate<StockSummary[]>("watchlist","POST",{ticker:ticker.trim().toUpperCase()},stocks);}
  removeWatchlistTicker(ticker:string){return this.mutate<StockSummary[]>("watchlist","DELETE",{ticker:ticker.trim().toUpperCase()},stocks);}
  reorderWatchlist(tickers:string[]){return this.mutate<StockSummary[]>("watchlist","PATCH",{tickers:tickers.map((ticker)=>ticker.trim().toUpperCase())},stocks);}
  getDiscoveryNews(signal?:AbortSignal){return this.get<Catalyst[]>("discovery/news",{},signal,catalysts);}
  private async eventWatchRequest(path:string,init:RequestInit,signal?:AbortSignal):Promise<DataEnvelope<EventWatchResult>>{
    const bounded=AbortSignal.any([AbortSignal.timeout(90_000),...(signal?[signal]:[])]);
    const response=await this.fetchImpl(this.baseUrl+"/"+path,{...init,signal:bounded});
    let body:unknown;try{body=await response.json();}catch{throw new TerminalApiError("API returned non-JSON data",response.status);}
    if(!response.ok){const message=object(body)&&typeof body.error==="string"?body.error:"โหลดข้อมูลเหตุการณ์ไม่สำเร็จ";throw new TerminalApiError(message,response.status);}
    if(!isEnvelope(body)||body.data!==null&&!isEventWatchResult(body.data))throw new TerminalApiError("API returned malformed event data",response.status);
    return body as DataEnvelope<EventWatchResult>;
  }
  getEventWatch(view:EventView,band:PriceBand,signal?:AbortSignal){return this.eventWatchRequest("discovery/events?"+new URLSearchParams({view,band}),{method:"GET"},signal);}
  runEventWatch(action:EventAction,batchSize=10,signal?:AbortSignal){return this.eventWatchRequest("discovery/events/run",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,batchSize})},signal);}
  getDiscoveryStatus(signal?:AbortSignal){return this.get<ScanProgress>("discovery/status",{},signal,scanProgress);}
  runDiscovery(action:"start"|"step"|"retry"|"pause"|"resume",batchSize=10){return this.mutate<ScanProgress>("discovery/run","POST",{action,batchSize},scanProgress);}
  getDiscoveryCandidates(category:DiscoveryView,signal?:AbortSignal){return this.get<DiscoveryCandidateResult[]>("discovery/candidates",{category},signal,discoveryCandidates);}
  getQuote(symbol: string, signal?: AbortSignal, forceRefresh=false) { return this.get<Quote>("quote", { symbol,...this.refresh(forceRefresh) }, signal,stock); }
  getHistory(symbol: string, interval: MarketInterval, range: MarketRange, signal?: AbortSignal, forceRefresh=false) { return this.get<OhlcvBar[]>("history", { symbol, interval, range,...this.refresh(forceRefresh) }, signal,bars); }
  listCatalysts(symbol: string, signal?: AbortSignal, forceRefresh=false) { return this.get<Catalyst[]>("news", { symbol,...this.refresh(forceRefresh) }, signal,catalysts); }
  getFundamentals(symbol: string, signal?: AbortSignal, forceRefresh=false) { return this.get<HalalAssessment>("fundamentals", { symbol,...this.refresh(forceRefresh) }, signal,halal); }
  analyze(request: AnalysisRequest, signal?: AbortSignal, forceRefresh=false) { return this.get<SetupAnalysis>("analysis", { symbol:request.symbol, mode:request.mode, portfolioUsd:String(request.portfolioUsd), riskPercent:String(request.riskPercent),...this.refresh(forceRefresh) }, signal,analysis); }
  private async journalRequest<T>(method:string,query="",body?:unknown):Promise<T>{const response=await this.fetchImpl(`${this.baseUrl}/journal${query}`,{method,headers:body?{"content-type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});let data:unknown;try{data=await response.json();}catch{throw new TerminalApiError("Journal returned non-JSON data",response.status);}if(!response.ok)throw new TerminalApiError("Journal request failed",response.status);return data as T;}
  listPaperTrades(strategyVersion:string,mode:"day"|"swing"){return this.journalRequest<JournalResponse>("GET",`?${new URLSearchParams({strategyVersion,mode})}`);}
  savePaperTrade(analysis:SetupAnalysis){if(analysis.riskPlan.status!=="ready")throw new TerminalApiError("Analysis has no ready risk plan");return this.journalRequest<PaperTradeRecord>("POST","",{request:{symbol:analysis.symbol,mode:analysis.mode,portfolioUsd:analysis.riskPlan.portfolioUsd,riskPercent:analysis.riskPlan.riskPercent}});}
  updatePaperTrade(update:PaperTradeUpdate){return this.journalRequest<PaperTradeRecord>("PATCH","",update);}
}

export const terminalApiClient = new TerminalApiClient();
