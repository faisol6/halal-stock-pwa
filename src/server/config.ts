import { tmpdir } from "node:os";
import path from "node:path";

export interface ServerConfig {
  cacheDirectory: string;
  journalDirectory: string;
  watchlistPath: string;
  discoveryDirectory: string;
  discoveryPriorityTickers: string[];
  secUserAgent: string | null;
  alpacaKeyId: string | null;
  alpacaSecretKey: string | null;
  alpacaConfigured: boolean;
  upstreamTimeoutMs: number;
  retryCount: number;
  runLiveSmoke: boolean;
  ttlMs: {
    quote: number;
    intradayHistory: number;
    dailyHistory: number;
    news: number;
    sec: number;
    translation: number;
  };
}

const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;
const DEFAULT_DISCOVERY_PRIORITY_TICKERS = [
  "VICR",
  "AXTI",
  "RKLB",
  "IONQ",
  "SOUN",
  "CRDO",
  "NBIS",
  "MRVL",
  "MU",
  "SNDK",
  "NVDA",
  "AMD",
];

export function validateTicker(value: string): string {
  const ticker = value.trim().toUpperCase();
  if (!TICKER_PATTERN.test(ticker)) {
    throw new RangeError("Invalid ticker");
  }
  return ticker;
}

export function parseTickerListParam(raw: string | null, limit = 40): string[] {
  if (!raw?.trim()) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim().toUpperCase();
    if (!trimmed || !TICKER_PATTERN.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= limit) break;
  }
  return result;
}

export function loadServerConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ServerConfig {
  const secUserAgent = env.SEC_USER_AGENT?.trim() || null;
  const alpacaKeyId = env.ALPACA_API_KEY_ID?.trim() || null;
  const alpacaSecretKey = env.ALPACA_API_SECRET_KEY?.trim() || null;
  const alpacaConfigured = Boolean(alpacaKeyId && alpacaSecretKey);
  const discoveryPriorityTickers = [
    ...new Set(
      (env.DISCOVERY_PRIORITY_TICKERS
        ? env.DISCOVERY_PRIORITY_TICKERS.split(",")
        : DEFAULT_DISCOVERY_PRIORITY_TICKERS
      ).map(validateTicker),
    ),
  ].slice(0, 50);

  const serverless = env.VERCEL === "1" || Boolean(env.AWS_LAMBDA_FUNCTION_NAME);
  const baseDataDir = env.DATA_DIR?.trim() || (serverless ? path.join(tmpdir(), "halal-stock-pwa") : ".data");

  const config = {
    cacheDirectory: path.join(baseDataDir, "cache"),
    journalDirectory: path.join(baseDataDir, "journal"),
    watchlistPath: path.join(baseDataDir, "watchlist.json"),
    discoveryDirectory: path.join(baseDataDir, "discovery"),
    discoveryPriorityTickers,
    upstreamTimeoutMs: 8_000,
    retryCount: 2,
    runLiveSmoke: env.RUN_LIVE_SMOKE === "1",
    alpacaConfigured,
    ttlMs: {
      // Just under the dashboard's 15-second auto refresh, so each tick gets a new price.
      quote: 12_000,
      intradayHistory: 120_000,
      dailyHistory: 900_000,
      news: 600_000,
      sec: 86_400_000,
      translation: 2_592_000_000,
    },
  } as Omit<
    ServerConfig,
    "secUserAgent" | "alpacaKeyId" | "alpacaSecretKey"
  >;

  Object.defineProperty(config, "secUserAgent", {
    value: secUserAgent,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  Object.defineProperty(config, "alpacaKeyId", {
    value: alpacaConfigured ? alpacaKeyId : null,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  Object.defineProperty(config, "alpacaSecretKey", {
    value: alpacaConfigured ? alpacaSecretKey : null,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return config as ServerConfig;
}

export function redactSecrets(
  message: string,
  secrets: Array<string | null | undefined>,
): string {
  return secrets
    .filter((value): value is string => Boolean(value))
    .reduce(
      (safeMessage, secret) => safeMessage.replaceAll(secret, "[REDACTED]"),
      message,
    );
}
