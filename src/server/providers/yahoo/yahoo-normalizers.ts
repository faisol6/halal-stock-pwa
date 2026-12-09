import type { OhlcvBar, Quote, SplitEvent, StockSummary } from "../../../types/market.ts";
import type { DividendEvent } from "../../../types/portfolio.ts";
import { ProviderError } from "../errors.ts";
import { validateTicker } from "../../config.ts";

export const YAHOO_SOURCE = "Yahoo Finance public endpoint (unofficial)";

export interface YahooNewsItem {
  id: string;
  headline: string;
  publishedAt: string;
  source: string;
  sourceUrl: string;
  tickers: string[];
}

type UnknownRecord = Record<string, unknown>;

const record = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function invalid(message: string): never {
  throw new ProviderError(message, {
    code: "INVALID_DATA",
    retryable: false,
  });
}

function round(value: number, digits = 2) {
  return Number(value.toFixed(digits));
}

function chartResult(payload: unknown) {
  const root = record(payload);
  const chart = record(root?.chart);
  const result = chart?.result;
  if (!Array.isArray(result) || result.length === 0) {
    return invalid("Yahoo chart result is missing");
  }
  const first = record(result[0]);
  if (!first) return invalid("Yahoo chart result is invalid");
  return first;
}

export function normalizeYahooSearch(payload: unknown): StockSummary[] {
  const root = record(payload);
  if (!Array.isArray(root?.quotes)) return invalid("Yahoo search quotes are missing");

  return root.quotes.flatMap((candidate) => {
    const quote = record(candidate);
    if (!quote || quote.quoteType !== "EQUITY") return [];
    const name =
      typeof quote.longname === "string"
        ? quote.longname
        : typeof quote.shortname === "string"
          ? quote.shortname
          : null;
    if (typeof quote.symbol !== "string" || !name) return [];
    let ticker: string;
    try { ticker = validateTicker(quote.symbol); } catch { return []; }
    for (const value of [quote.regularMarketPrice, quote.regularMarketChangePercent, quote.marketCap, quote.regularMarketVolume]) {
      if (value !== undefined && value !== null && !finite(value)) return [];
    }
    if ((finite(quote.marketCap) && quote.marketCap < 0) || (finite(quote.regularMarketVolume) && quote.regularMarketVolume < 0)) return [];
    return [
      {
        ticker,
        name,
        sector: typeof quote.sector === "string" ? quote.sector : "Unknown",
        price: finite(quote.regularMarketPrice) ? quote.regularMarketPrice : null,
        changePercent: finite(quote.regularMarketChangePercent) ? quote.regularMarketChangePercent : null,
        marketCap: finite(quote.marketCap) ? quote.marketCap : null,
        volume: finite(quote.regularMarketVolume) ? quote.regularMarketVolume : null,
        currency: "USD" as const,
      },
    ];
  });
}

export function normalizeYahooQuote(payload: unknown): Quote {
  const result = chartResult(payload);
  const meta = record(result.meta);
  if (
    !meta ||
    typeof meta.symbol !== "string" ||
    !finite(meta.regularMarketPrice) ||
    !finite(meta.previousClose) ||
    meta.previousClose <= 0 ||
    !finite(meta.regularMarketTime) ||
    !finite(meta.regularMarketVolume) ||
    meta.regularMarketVolume < 0 ||
    (meta.marketCap !== undefined && meta.marketCap !== null &&
      (!finite(meta.marketCap) || meta.marketCap < 0))
  ) {
    return invalid("Yahoo quote metadata is incomplete");
  }
  const change = meta.regularMarketPrice - meta.previousClose;
  return {
    ticker: meta.symbol.toUpperCase(),
    name:
      typeof meta.longName === "string"
        ? meta.longName
        : typeof meta.shortName === "string"
          ? meta.shortName
          : meta.symbol,
    sector: typeof meta.sector === "string" ? meta.sector : "Unknown",
    price: meta.regularMarketPrice,
    change: round(change),
    changePercent: round((change / meta.previousClose) * 100),
    previousClose: meta.previousClose,
    marketCap: finite(meta.marketCap) ? meta.marketCap : null,
    volume: meta.regularMarketVolume,
    currency: "USD",
    asOf: new Date(meta.regularMarketTime * 1_000).toISOString(),
    source: YAHOO_SOURCE,
  };
}

export function normalizeYahooHistory(payload: unknown): OhlcvBar[] {
  const result = chartResult(payload);
  if (!Array.isArray(result.timestamp)) {
    return invalid("Yahoo chart timestamps are missing");
  }
  const indicators = record(result.indicators);
  if (!Array.isArray(indicators?.quote) || indicators.quote.length === 0) {
    return invalid("Yahoo chart indicators are missing");
  }
  const quote = record(indicators.quote[0]);
  const arrays = [quote?.open, quote?.high, quote?.low, quote?.close, quote?.volume];
  if (arrays.some((value) => !Array.isArray(value))) {
    return invalid("Yahoo OHLCV arrays are missing");
  }
  const [opens, highs, lows, closes, volumes] = arrays as unknown[][];
  const length = result.timestamp.length;
  if (
    length === 0 ||
    [opens, highs, lows, closes, volumes].some((values) => values.length !== length)
  ) {
    return invalid("Yahoo OHLCV arrays have inconsistent lengths");
  }

  const bars: OhlcvBar[] = [];
  let previousTimestamp = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < length; index += 1) {
    const timestamp = result.timestamp[index];
    const open = opens[index];
    const high = highs[index];
    const low = lows[index];
    const close = closes[index];
    const volume = volumes[index];
    if (!finite(timestamp) || timestamp <= previousTimestamp) {
      return invalid("Yahoo returned an invalid OHLCV timestamp");
    }
    previousTimestamp = timestamp;
    // An entirely empty slot is not a trade. Keep the gap; never forward-fill it.
    if ([open, high, low, close, volume].every((value) => value === null)) continue;
    if (
      !finite(timestamp) ||
      !finite(open) ||
      !finite(high) ||
      !finite(low) ||
      !finite(close) ||
      !finite(volume) ||
      volume < 0 ||
      low > high ||
      open < low ||
      open > high ||
      close < low ||
      close > high
    ) {
      return invalid("Yahoo returned an invalid OHLCV bar");
    }
    bars.push({
      date: new Date(timestamp * 1_000).toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });
  }
  if (bars.length === 0) return invalid("Yahoo history contains no observed candles");
  return bars;
}

/** Split events attached to a chart payload; the bars themselves are already split-adjusted. */
export function normalizeYahooSplits(payload: unknown): SplitEvent[] {
  const result = chartResult(payload);
  const splits = record(record(result.events)?.splits);
  if (!splits) return [];
  return Object.values(splits).flatMap((candidate) => {
    const split = record(candidate);
    if (!split || !finite(split.date) || !finite(split.numerator) || !finite(split.denominator) || split.numerator <= 0 || split.denominator <= 0) return [];
    return [{
      date: new Date(split.date * 1_000).toISOString(),
      numerator: split.numerator,
      denominator: split.denominator,
      ratio: `${split.numerator}:${split.denominator}`,
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** Cash dividends per share from chart events (ex-dividend dates), oldest first. */
export function normalizeYahooDividends(payload: unknown): DividendEvent[] {
  const result = chartResult(payload);
  const dividends = record(record(result.events)?.dividends);
  if (!dividends) return [];
  return Object.values(dividends).flatMap((candidate) => {
    const dividend = record(candidate);
    if (!dividend || !finite(dividend.date) || !finite(dividend.amount) || dividend.amount <= 0) return [];
    return [{ date: new Date(dividend.date * 1_000).toISOString(), amount: dividend.amount }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeYahooNews(
  payload: unknown,
  fallbackTicker: string,
): YahooNewsItem[] {
  // Retained call signature; a search query is not evidence of article attribution.
  void fallbackTicker;
  const root = record(payload);
  if (!Array.isArray(root?.news)) return invalid("Yahoo news results are missing");

  return root.news.flatMap((candidate) => {
    const item = record(candidate);
    if (
      !item ||
      typeof item.uuid !== "string" ||
      typeof item.title !== "string" ||
      typeof item.publisher !== "string" ||
      typeof item.link !== "string" ||
      !finite(item.providerPublishTime)
    ) {
      return [];
    }
    try {
      const url = new URL(item.link);
      if (url.protocol !== "https:" && url.protocol !== "http:") return [];
    } catch {
      return [];
    }
    const related = Array.isArray(item.relatedTickers)
      ? item.relatedTickers.filter(
          (ticker): ticker is string => typeof ticker === "string",
        )
      : [];
    return [
      {
        id: item.uuid,
        headline: item.title,
        publishedAt: new Date(item.providerPublishTime * 1_000).toISOString(),
        source: item.publisher,
        sourceUrl: item.link,
        tickers: related,
      },
    ];
  });
}
