import type { AnalysisMode, SetupLabel } from "./analysis.ts";
import type { DataStatus } from "./data-source.ts";

export type PaperTradeOutcome = "OPEN" | "STOPPED" | "TARGET_1R" | "TARGET_1_5R" | "TARGET_2R" | "MANUAL";
export interface PaperTradeDraft {
  symbol:string; mode:AnalysisMode; strategyVersion:string; sourceStatus:DataStatus; sourceProvider:string; sourceLabel:string; sourceMarketTime:string|null; sourceFetchedAt:string; sourceCacheAgeMs:number; score:number; label:SetupLabel;
  reasons:string[]; entry:number; stop:number; targets:[number,number,number]; shares:number; riskAmountUsd:number;
  historicalNewsComplete:boolean;
}
export interface PaperTradeRecord extends PaperTradeDraft {
  id:string; createdAt:string; updatedAt:string; outcome:PaperTradeOutcome; outcomeR:number|null;
  entryFill:number|null; exitFill:number|null; notes:string;
}
export interface PaperTradeUpdate { id:string; outcome?:PaperTradeOutcome; outcomeR?:number|null; entryFill?:number|null; exitFill?:number|null; notes?:string; }
export interface JournalSummary { validationStatus:"UNVALIDATED"|"VALIDATED_SAMPLE"; sampleSize:number; winRate:number|null; expectancyR:number|null; maxDrawdownR:number|null; historicalNewsComplete:boolean; }
export interface JournalResponse { records:PaperTradeRecord[]; summary:JournalSummary; }
