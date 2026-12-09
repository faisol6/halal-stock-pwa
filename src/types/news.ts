export type CatalystCategory =
  | "AI"
  | "PARTNERSHIP"
  | "EARNINGS"
  | "CONTRACT"
  | "PRODUCT"
  | "FDA"
  | "OFFERING"
  | "GUIDANCE"
  | "IPO";

export type CatalystSentiment = "POSITIVE" | "NEGATIVE" | "MIXED" | "NEUTRAL";
export type CatalystImpact = "HIGH" | "MEDIUM" | "LOW";

export interface Catalyst {
  id: string;
  headline: string;
  summary: string;
  thaiHeadline?: string;
  thaiSummary?: string;
  thaiSummaryKind?: "MOCK_TRANSLATION" | "RULE_BASED_IMPACT";
  publishedAt: string;
  source: string;
  sourceUrl: string;
  tickers: string[];
  category: CatalystCategory;
  sentiment: CatalystSentiment;
  impact: CatalystImpact;
  hot: boolean;
}

export interface CatalystFilter {
  ticker?: string;
  category?: CatalystCategory;
  sentiment?: CatalystSentiment;
  impact?: CatalystImpact;
  hot?: boolean;
}
