import { FileCacheStore } from "./cache/file-cache-store.ts";
import { loadServerConfig } from "./config.ts";
import { ProviderHttpClient } from "./providers/http-client.ts";
import { SecProvider } from "./providers/sec/sec-provider.ts";
import { YahooProvider } from "./providers/yahoo/yahoo-provider.ts";
import { UniverseService } from "./universe/universe-service.ts";
import { createDiscoveryUniverseLoader } from "./discovery/discovery-universe.ts";
import { MarketNewsService } from "./discovery/market-news.ts";
import { assessCatalysts } from "../lib/catalyst-evidence.ts";

const config = loadServerConfig();
const yahooHttp = new ProviderHttpClient({ timeoutMs: config.upstreamTimeoutMs, retryCount: config.retryCount });
const secHttp = new ProviderHttpClient({ timeoutMs: config.upstreamTimeoutMs, retryCount: config.retryCount });
const yahoo = new YahooProvider(yahooHttp);
const sec = new SecProvider(secHttp, config.secUserAgent);

export const universeService = new UniverseService({
  store: new FileCacheStore(config.cacheDirectory),
  filingsProvider: sec,
  marketProvider: yahoo,
  ttlMs: config.ttlMs.sec,
});

export const marketNewsService = new MarketNewsService({
  http: new ProviderHttpClient({ timeoutMs: 5_000, retryCount: 0 }),
  store: new FileCacheStore(config.cacheDirectory),
});

export const listDiscoveryUniverse = createDiscoveryUniverseLoader({
  priorityTickers: config.discoveryPriorityTickers,
  loadSaved: async () => [],
  listNewsTickers: async () => {
    const news = await marketNewsService.load();
    if (!["LIVE", "DELAYED", "FRESH_CACHE"].includes(news.meta.status)) return [];
    const symbols = [...new Set((news.data ?? []).flatMap((item) => item.tickers))];
    return symbols
      .map((ticker) => ({ ticker, evidence: assessCatalysts(news.data ?? [], ticker, new Date()) }))
      .filter((item) => item.evidence.strength > 0 && !item.evidence.negativeRisk)
      .sort((a, b) => b.evidence.strength - a.evidence.strength)
      .slice(0, 50)
      .map((item) => item.ticker);
  },
  listCatalog: async () => {
    const payload = await universeService.catalog();
    if (!payload.data?.length) throw new Error("SEC catalog unavailable");
    return payload.data
      .filter((item) => item.eligibility !== "EXCLUDED")
      .map((item) => item.ticker);
  },
});
