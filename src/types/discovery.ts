import type { DataSourceMeta } from "./data-source.ts";
import type { CatalystEvidence } from "../lib/catalyst-evidence.ts";

export type DiscoveryCategory = "QUALITY_CATALYST"|"DEEP_PULLBACK"|"MOMENTUM"|"SPECULATIVE";
export type DiscoveryView = DiscoveryCategory|"FEATURED"|"REVIEW";
export type DiscoveryActionability = "ACTIONABLE"|"REVIEW_ONLY"|"BLOCKED";

export interface DiscoveryMetrics {
  averageDollarVolume20d:number|null;
  relativeVolume:number|null;
  drawdownFrom52WeekHighPct:number|null;
  atrPercent14:number|null;
  gapPercent:number|null;
  breakoutPercent20d:number|null;
  return5d:number|null;
  return20d:number|null;
  emaAlignment:"BULLISH"|"BEARISH"|"MIXED"|null;
  rsi14:number|null;
  macdHistogram:number|null;
  dataComplete:boolean;
  missing:string[];
}

export interface DiscoveryComponent { name:string; score:number; weight:number; }
export interface DiscoveryCandidateResult {
  ticker:string;
  category:DiscoveryCategory;
  score:number;
  band:"STRONG"|"WATCH";
  actionability:DiscoveryActionability;
  halalStatus:"PASS"|"FAIL"|"REVIEW_REQUIRED";
  extremeRisk:boolean;
  components:DiscoveryComponent[];
  reasons:string[];
  invalidationConditions:string[];
  evaluatedAt:string;
  sourceMeta:Readonly<DataSourceMeta[]>;
  catalystEvidence?:CatalystEvidence[];
  discoveredBy?:"NEWS"|"PRICE";
  waitFor?:string;
  scoreKind?:"RADAR_V1"|"CATEGORY";
}
