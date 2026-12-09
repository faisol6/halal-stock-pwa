export type ScreeningStatus = "PASS" | "FAIL" | "REVIEW_REQUIRED";

export interface BusinessActivityInput {
  status: ScreeningStatus;
  summary: string;
  source: string;
  period: string;
}

export interface FinancialScreenInput {
  value: number | null;
  threshold: number;
  unit: "PERCENT";
  source: string;
  period: string;
  /** Set when the verdict cannot be derived from value ≤ threshold alone (bounds, averaging). */
  status?: ScreeningStatus;
  /** Plain explanation of how the value was measured and what it leaves out. */
  note?: string;
}

export interface SecAmount { value: number; concepts: string[] }

/** Raw SEC amounts (USD) kept so ratios can be recomputed against today's market value. */
export interface SecHalalFinancials {
  end: string;
  period: string;
  source: string;
  debt: SecAmount | null;
  /** Everything that may earn interest: cash and equivalents plus all reported investments (upper bound). */
  interestBearingUpper: SecAmount | null;
  /** Reported debt securities only: certainly interest-bearing (lower bound). */
  interestBearingLower: SecAmount | null;
  interestIncome: SecAmount | null;
  revenue: SecAmount | null;
  incomeDays: number | null;
  sharesOutstanding: { value: number; asOf: string; approximate?: boolean } | null;
}

export interface HalalScreenInput {
  ticker: string;
  standard: string;
  businessActivity: BusinessActivityInput;
  debt: FinancialScreenInput;
  interestBearingSecurities: FinancialScreenInput;
  impermissibleIncome: FinancialScreenInput;
  /** Shown for information only: not one of the pass/fail tests. */
  receivablesToAssets: FinancialScreenInput;
  financials?: SecHalalFinancials;
}
