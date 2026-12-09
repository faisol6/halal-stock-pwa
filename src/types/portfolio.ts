export type HoldingEntryChecklist = "PLAN_ELIGIBLE" | "WAIT_CONFIRMATION" | "STUDY_ONLY" | "NOT_CHECKED";

/** A stock the user already owns. Prices are in USD, after any split adjustment. */
export interface Holding {
  ticker: string;
  shares: number;
  avgCost: number;
  /** Price at which the user plans to exit; null means no stop (unlimited risk). */
  stopPrice: number | null;
  /** YYYY-MM-DD; used to count dividends received for purification. */
  boughtAt: string | null;
  /** Snapshot of Stage (1–4) when bought, carried over to TradeReview on exit. */
  entryStage?: 1 | 2 | 3 | 4 | null;
  /** Snapshot of checklist verdict when bought, carried over to TradeReview on exit. */
  entryChecklist?: HoldingEntryChecklist | null;
  /** Separate purchases; absent for holdings bought once. Shares always add up to `shares`. */
  lots?: HoldingLot[];
  note: string;
  updatedAt: string;
}

/** One purchase of a stock. `date` is YYYY-MM-DD, or null when unknown. */
export interface HoldingLot { shares: number; price: number; date: string | null }

export interface PortfolioSettings {
  /** Whole portfolio value including cash, in THB. */
  capitalThb: number | null;
  usdThbRate: number;
}

/** The user's own Halal verification, used when SEC data alone cannot decide. */
export interface HalalReview {
  ticker: string;
  verdict: "PASS" | "FAIL";
  /** Share of income that is not Halal (e.g. interest), used to purify dividends. */
  impureIncomePct: number | null;
  source: string;
  note: string;
  reviewedAt: string;
  /** SEC reporting period the user reviewed against; a newer period means review again. */
  secPeriodAtReview: string | null;
}

export interface PortfolioRecord {
  version: 1;
  holdings: Holding[];
  settings: PortfolioSettings;
  halalReviews: HalalReview[];
  updatedAt: string;
}

export interface DividendEvent { date: string; amount: number }
