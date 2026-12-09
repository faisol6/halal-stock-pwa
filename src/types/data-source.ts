export type DataStatus =
  | "LIVE"
  | "DELAYED"
  | "FRESH_CACHE"
  | "STALE_CACHE"
  | "MOCK_FALLBACK"
  | "CONFIGURATION_REQUIRED"
  | "UNAVAILABLE";

export interface DataSourceMeta {
  provider: string;
  sourceLabel: string;
  marketTime: string | null;
  fetchedAt: string;
  cacheAgeMs: number;
  isDelayed: boolean;
  status: DataStatus;
  warning: string | null;
  errorReason: string | null;
}

export interface DataEnvelope<T> {
  data: T | null;
  meta: DataSourceMeta;
}

export interface ProviderPayload<T> {
  data: T;
  provider: string;
  sourceLabel: string;
  marketTime: string | null;
  fetchedAt: string;
  isDelayed: boolean;
  warning?: string | null;
}
