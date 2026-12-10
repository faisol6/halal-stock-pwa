import { parseTickerListParam } from "../../../../server/config.ts";
import { liveTerminalService } from "../../../../server/terminal-service.ts";
import type { DataEnvelope, DataSourceMeta } from "../../../../types/data-source.ts";
import type { StockSummary } from "../../../../types/market.ts";

export const runtime = "nodejs";

const STATUS_RANK: Record<DataSourceMeta["status"], number> = {
  LIVE: 0, FRESH_CACHE: 1, DELAYED: 2, STALE_CACHE: 3, MOCK_FALLBACK: 4, CONFIGURATION_REQUIRED: 5, UNAVAILABLE: 6,
};

function fallbackSummary(ticker: string): StockSummary {
  return { ticker, name: ticker, sector: "Unknown", price: null, changePercent: null, marketCap: null, volume: null, currency: "USD" };
}

/** Stateless quote enrichment for the caller's browser-stored Watchlist (up to 100 tickers). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const tickers = parseTickerListParam(params.get("tickers"), 100);
  const force = params.get("refresh") === "1";
  const now = new Date().toISOString();

  if (!tickers.length) {
    const empty: DataEnvelope<StockSummary[]> = {
      data: [],
      meta: {
        provider: "local",
        sourceLabel: "Watchlist บนอุปกรณ์นี้",
        marketTime: null,
        fetchedAt: now,
        cacheAgeMs: 0,
        isDelayed: false,
        status: "LIVE",
        warning: null,
        errorReason: null,
      },
    };
    return Response.json(empty);
  }

  const results = new Array<{ summary: StockSummary; meta: DataSourceMeta }>(tickers.length);
  let cursor = 0;
  const concurrency = Math.min(5, tickers.length);
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < tickers.length) {
        const index = cursor++;
        const ticker = tickers[index]!;
        try {
          const envelope = await liveTerminalService.getQuote(ticker, force);
          const q = envelope.data;
          results[index] = {
            summary: q
              ? {
                  ticker,
                  name: q.name,
                  sector: q.sector,
                  price: q.price,
                  changePercent: q.changePercent,
                  marketCap: q.marketCap,
                  volume: q.volume,
                  currency: "USD",
                  ...(q.extendedHours ? { extendedHours: q.extendedHours } : {}),
                }
              : fallbackSummary(ticker),
            meta: envelope.meta,
          };
        } catch {
          results[index] = {
            summary: fallbackSummary(ticker),
            meta: {
              provider: "Yahoo Finance",
              sourceLabel: "Yahoo Finance public endpoint",
              marketTime: null,
              fetchedAt: now,
              cacheAgeMs: 0,
              isDelayed: true,
              status: "UNAVAILABLE",
              warning: null,
              errorReason: "Quote unavailable",
            },
          };
        }
      }
    }),
  );

  const metas = results.map((r) => r.meta);
  const best = [...metas].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])[0]!;
  const envelope: DataEnvelope<StockSummary[]> = {
    data: results.map((r) => r.summary),
    meta: {
      ...best,
      fetchedAt: now,
      marketTime: metas.map((m) => m.marketTime).filter((v): v is string => Boolean(v)).sort().at(-1) ?? null,
    },
  };

  return Response.json(envelope, {
    headers: { "Cache-Control": force ? "no-store" : "public, s-maxage=12, stale-while-revalidate=20" },
  });
}
