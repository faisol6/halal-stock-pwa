import type { LiveTerminalService } from "../../services/live/contracts.ts";
import type { DataEnvelope } from "../../types/data-source.ts";
import type { MarketInterval, MarketRange } from "../../types/market.ts";
import type { StockSummary } from "../../types/market.ts";
import type { UniverseSearchResult } from "../../types/universe.ts";
import type { DiscoveryCandidateResult, DiscoveryView } from "../../types/discovery.ts";
import type { ScanProgress } from "../discovery/contracts.ts";
import { validateTicker } from "../config.ts";

const intervals = new Set<MarketInterval>(["1m", "5m", "15m", "1d"]);
const ranges = new Set<MarketRange>(["1d", "5d", "1mo", "3mo", "6mo", "ytd", "1y", "2y"]);

const json = (body: unknown, status = 200) => Response.json(body, { status });
const responseFor = (envelope: DataEnvelope<unknown>) => json(envelope,
  envelope.meta.status === "UNAVAILABLE" ? 503 : envelope.meta.status === "CONFIGURATION_REQUIRED" ? 424 : 200);
const createdResponseFor = (envelope: DataEnvelope<unknown>) => json(envelope,
  envelope.meta.status === "UNAVAILABLE" ? 503 : envelope.meta.status === "CONFIGURATION_REQUIRED" ? 424 : 201);

function params(request: Request) { return new URL(request.url).searchParams; }
function forceRefresh(request: Request) { return params(request).get("refresh") === "1"; }
function tickerFrom(request: Request) {
  const value = params(request).get("symbol");
  if (!value) throw new RangeError("symbol is required");
  return validateTicker(value);
}
function badRequest(error: unknown) {
  return error instanceof RangeError ? json({ error:"INVALID_REQUEST", message:error.message }, 400) : json({ error:"UPSTREAM_FAILURE", message:"ข้อมูลต้นทางไม่พร้อมใช้งานชั่วคราว" }, 502);
}
async function safe(run: () => Promise<DataEnvelope<unknown>>) {
  try { return responseFor(await run()); } catch (error) { return badRequest(error); }
}

async function bodyObject(request: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json();
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new RangeError("JSON object body is required");
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new RangeError("Valid JSON body is required");
  }
}

interface UniverseSearchService {
  search(query: string, forceRefresh?: boolean): Promise<DataEnvelope<UniverseSearchResult[]>>;
}

interface PersonalWatchlistService {
  list(): Promise<DataEnvelope<StockSummary[]>>;
  add(ticker: string): Promise<DataEnvelope<StockSummary[]>>;
  remove(ticker: string): Promise<DataEnvelope<StockSummary[]>>;
  reorder(tickers: string[]): Promise<DataEnvelope<StockSummary[]>>;
}

export function createUniverseSearchHandler(service: UniverseSearchService) {
  return (request: Request) => safe(() => {
    const query = params(request).get("q")?.trim();
    if (!query || query.length > 80) throw new RangeError("q is required and must be at most 80 characters");
    return service.search(query, forceRefresh(request));
  });
}

export function createWatchlistHandlers(service: PersonalWatchlistService) {
  const tickerBody = async (request: Request) => {
    const body = await bodyObject(request);
    if (typeof body.ticker !== "string") throw new RangeError("ticker is required");
    return validateTicker(body.ticker);
  };

  return {
    get: () => safe(() => service.list()),
    post: async (request: Request) => {
      try { return createdResponseFor(await service.add(await tickerBody(request))); }
      catch (error) { return badRequest(error); }
    },
    delete: async (request: Request) => {
      try { return responseFor(await service.remove(await tickerBody(request))); }
      catch (error) { return badRequest(error); }
    },
    patch: async (request: Request) => {
      try {
        const body = await bodyObject(request);
        if (!Array.isArray(body.tickers) || !body.tickers.every((ticker) => typeof ticker === "string")) throw new RangeError("tickers must be an array");
        return responseFor(await service.reorder(body.tickers.map((ticker) => validateTicker(ticker as string))));
      } catch (error) { return badRequest(error); }
    },
  };
}

interface DiscoveryApiService {status():Promise<DataEnvelope<ScanProgress>>;run(action:"start"|"step"|"retry"|"pause"|"resume",batchSize?:number):Promise<DataEnvelope<ScanProgress>>;candidates(view:DiscoveryView):Promise<DataEnvelope<DiscoveryCandidateResult[]>>;}
const discoveryViews=new Set<DiscoveryView>(["FEATURED","QUALITY_CATALYST","DEEP_PULLBACK","MOMENTUM","SPECULATIVE","REVIEW"]);
export function createDiscoveryHandlers(service:DiscoveryApiService){return {
  status:()=>safe(()=>service.status()),
  run:async(request:Request)=>{try{const body=await bodyObject(request);if(!["start","step","retry","pause","resume"].includes(String(body.action)))throw new RangeError("invalid discovery action");const batchSize=body.batchSize===undefined?10:Number(body.batchSize);if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100)throw new RangeError("invalid batchSize");return responseFor(await service.run(body.action as "start"|"step"|"retry"|"pause"|"resume",batchSize));}catch(error){return badRequest(error);}},
  candidates:(request:Request)=>safe(()=>{const view=params(request).get("category") as DiscoveryView;if(!discoveryViews.has(view))throw new RangeError("invalid discovery category");return service.candidates(view);}),
};}

export function createEndpointHandlers(service: LiveTerminalService) {
  return {
    search: (request: Request) => safe(() => {
      const q = params(request).get("q")?.trim();
      if (!q || q.length > 80) throw new RangeError("q is required and must be at most 80 characters");
      return service.searchStocks(q, forceRefresh(request));
    }),
    watchlist: (request: Request) => safe(() => service.getWatchlist(forceRefresh(request))),
    quote: (request: Request) => safe(() => service.getQuote(tickerFrom(request), forceRefresh(request))),
    history: (request: Request) => safe(() => {
      const p = params(request); const symbol = tickerFrom(request); const interval = p.get("interval") as MarketInterval; const range = p.get("range") as MarketRange;
      if (!intervals.has(interval)) throw new RangeError("invalid interval");
      if (!ranges.has(range)) throw new RangeError("invalid range");
      return service.getHistory(symbol, interval, range, forceRefresh(request));
    }),
    news: (request: Request) => safe(() => service.listCatalysts(tickerFrom(request), forceRefresh(request))),
    fundamentals: (request: Request) => safe(() => service.getFundamentals(tickerFrom(request), forceRefresh(request))),
    analysis: (request: Request) => safe(() => {
      const p = params(request); const symbol = tickerFrom(request); const mode = p.get("mode");
      const portfolioUsd = Number(p.get("portfolioUsd")); const riskPercent = Number(p.get("riskPercent"));
      if (mode !== "day" && mode !== "swing") throw new RangeError("invalid mode");
      if (!Number.isFinite(portfolioUsd) || portfolioUsd <= 0) throw new RangeError("invalid portfolioUsd");
      if (![0.5, 1, 2].includes(riskPercent)) throw new RangeError("invalid riskPercent");
      return service.analyze({ symbol, mode, portfolioUsd, riskPercent: riskPercent as 0.5|1|2 }, forceRefresh(request));
    }),
  };
}
