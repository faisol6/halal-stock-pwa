export type SupportedExchange = "NASDAQ" | "NYSE" | "NYSEAMERICAN";
export type UniverseExchange = SupportedExchange | "OTC" | "OTHER";
export type UniverseSecurityType = "COMMON_STOCK" | "FUND_OR_ETF" | "WARRANT_OR_PREFERRED" | "AMBIGUOUS";
export type UniverseEligibility = "ELIGIBLE" | "REVIEW" | "EXCLUDED";

export interface UniverseSecurity {
  ticker: string;
  name: string;
  cik: string;
  exchange: UniverseExchange;
  securityType: UniverseSecurityType;
  eligibility: UniverseEligibility;
  reason: string | null;
}

export interface UniverseSearchResult extends UniverseSecurity {
  price: number | null;
  changePercent: number | null;
  marketCap: number | null;
  volume: number | null;
  currency: "USD";
  catalogSource: "SEC" | "YAHOO_SUPPLEMENT";
}
