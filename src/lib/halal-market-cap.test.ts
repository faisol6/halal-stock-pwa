import assert from "node:assert/strict";
import test from "node:test";
import { applyMarketCap, marketCapFrom } from "./halal-market-cap.ts";
import type { OhlcvBar } from "../types/market.ts";
import type { HalalScreenInput } from "../types/halal.ts";

const now = new Date("2026-11-27T00:00:00Z");
const bars: OhlcvBar[] = Array.from({ length: 80 }, (_, i) => ({ date: new Date(now.getTime() - (80 - i) * 86_400_000).toISOString(), open: 10, high: 10, low: 10, close: 10, volume: 1 }));
const shares = { value: 100, asOf: "2026-10-26" };

test("a split after the SEC share count multiplies the shares, so market value is not understated", () => {
  const cap = marketCapFrom({ shares, bars, splits: [{ date: "2026-11-20T14:30:00Z", numerator: 8, denominator: 1, ratio: "8:1" }], now });
  assert.ok(cap.status === "ready" && cap.shares === 800 && cap.current === 8000);
});

test("unknown splits, stale share counts or missing shares never produce a market value", () => {
  assert.equal(marketCapFrom({ shares, bars, splits: null, now }).status, "unavailable");
  assert.equal(marketCapFrom({ shares: { value: 100, asOf: "2025-01-01" }, bars, splits: [], now }).status, "unavailable");
  assert.equal(marketCapFrom({ shares: null, bars, splits: [], now }).status, "unavailable");
});

const metric = (threshold: number) => ({ value: null, threshold, unit: "PERCENT" as const, period: "Q", source: "SEC" });
function input(debt: number, cash = 10): HalalScreenInput {
  return { ticker: "T", standard: "S", businessActivity: { status: "PASS", summary: "", source: "", period: "" },
    debt: metric(30), interestBearingSecurities: metric(30), impermissibleIncome: metric(5), receivablesToAssets: metric(49),
    financials: { end: "2026-09-30", period: "Q", source: "SEC", debt: { value: debt, concepts: ["LongTermDebt"] }, interestBearingUpper: { value: cash, concepts: ["Cash"] }, interestBearingLower: null, interestIncome: null, revenue: null, incomeDays: null, sharesOutstanding: shares } };
}

test("a ratio passes only when within the limit against both today's and the average market value", () => {
  // Price 10 × 100 shares → value 1,000.
  assert.equal(applyMarketCap(input(100), { bars, splits: [], now }).debt.status, "PASS");
  assert.equal(applyMarketCap(input(400), { bars, splits: [], now }).debt.status, "FAIL");
  // The last 20 days fell to 5: today's value 500, average ~875 → 200 of debt is 40% vs 23%, borderline.
  const fell = bars.map((bar, i) => (i < 60 ? bar : { ...bar, close: 5 }));
  assert.equal(applyMarketCap(input(200), { bars: fell, splits: [], now }).debt.status, "REVIEW_REQUIRED");
});

test("without a trustworthy market value both market-value ratios stay unresolved, never passing", () => {
  const result = applyMarketCap(input(1), { bars, splits: null, now });
  assert.equal(result.debt.status, "REVIEW_REQUIRED");
  assert.equal(result.interestBearingSecurities.status, "REVIEW_REQUIRED");
  assert.match(result.debt.note ?? "", /คำนวณมูลค่าตลาดไม่ได้/);
});

test("cash above the limit is only a failure when certain debt securities alone exceed it", () => {
  // Cash + investments 400 = 40%: not provably interest-bearing, so it needs a manual look.
  assert.equal(applyMarketCap(input(1, 400), { bars, splits: [], now }).interestBearingSecurities.status, "REVIEW_REQUIRED");
  const withDebtSecurities = input(1, 400);
  withDebtSecurities.financials!.interestBearingLower = { value: 350, concepts: ["AvailableForSaleSecuritiesDebtSecuritiesCurrent"] };
  assert.equal(applyMarketCap(withDebtSecurities, { bars, splits: [], now }).interestBearingSecurities.status, "FAIL");
});
