export type AnalysisMode = "day" | "swing";

export type SetupLabel = "NO_SETUP" | "WATCH" | "SETUP" | "STRONG_SETUP";

export interface AnalysisFactor {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  direction: "bullish" | "bearish" | "neutral" | "missing";
  reason: string;
  evidence: string[];
}

export interface SetupBlocker {
  code:
    | "STALE_DATA"
    | "INVALID_DATA"
    | "MOCK_DATA"
    | "HALAL_FAIL"
    | "HALAL_REVIEW"
    | "LOW_REWARD_RISK"
    | "INVALID_RISK";
  message: string;
}

export interface RiskPlan {
  status: "ready";
  entry: number;
  stop: number;
  targets: [number, number, number];
  targetMultiples: [1, 1.5, 2];
  portfolioUsd: number;
  riskPercent: 0.5 | 1 | 2;
  riskAmountUsd: number;
  perShareRiskUsd: number;
  sharesByRisk: number;
  sharesByAllocation: number;
  plannedShares: number;
  positionValueUsd: number;
  modeledMaxLossUsd: number;
  availableRewardRisk: number;
  disclaimer: string;
}

export interface BlockedRiskPlan {
  status: "blocked";
  reason: string;
}

export interface SetupAnalysis {
  symbol: string;
  mode: AnalysisMode;
  evaluatedAt: string;
  rawScore: number;
  rawLabel: SetupLabel;
  finalLabel: SetupLabel;
  factors: AnalysisFactor[];
  missingEvidence: string[];
  blockers: SetupBlocker[];
  riskPlan: RiskPlan | BlockedRiskPlan;
  strategy: {
    version: string;
    validationStatus: "UNVALIDATED" | "VALIDATED_SAMPLE";
    sampleSize: number;
  };
}

export interface AnalysisRequest {
  symbol: string;
  mode: AnalysisMode;
  portfolioUsd: number;
  riskPercent: 0.5 | 1 | 2;
}
