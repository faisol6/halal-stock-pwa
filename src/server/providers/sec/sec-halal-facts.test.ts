import assert from "node:assert/strict";
import test from "node:test";
import { selectIncome, selectInterestBearing, selectLatestAnnualOrQuarterFact, selectSharesOutstanding, selectTotalDebt } from "./sec-fact-selector.ts";

type Fact = { val: number; end: string; filed: string; form?: string; accn?: string; start?: string };
// Build a minimal SEC companyfacts payload: concept → USD facts (shares for dei and share counts).
function payload(gaap: Record<string, Fact[]>, dei: Record<string, Fact[]> = {}, sharesGaap: Record<string, Fact[]> = {}) {
  const wrap = (list: Fact[], unit: string) => ({ units: { [unit]: list.map((f) => ({ form: "10-Q", accn: "0000000000-26-000001", ...f })) } });
  return { facts: {
    "us-gaap": { ...Object.fromEntries(Object.entries(gaap).map(([k, v]) => [k, wrap(v, "USD")])), ...Object.fromEntries(Object.entries(sharesGaap).map(([k, v]) => [k, wrap(v, "shares")])) },
    dei: Object.fromEntries(Object.entries(dei).map(([k, v]) => [k, wrap(v, "shares")])),
  } };
}
const Q = "2026-09-30", PRIOR = "2026-06-30", FILED = "2026-10-30";

test("the latest period wins even when one filing also repeats the prior period", () => {
  // A 10-Q reports this quarter and the previous balance sheet with the same filing date.
  const facts = payload({ Assets: [{ val: 900, end: PRIOR, filed: FILED }, { val: 1000, end: Q, filed: FILED }] });
  assert.equal(selectLatestAnnualOrQuarterFact(facts, ["Assets"])?.end, Q);
});

test("debt adds short-term borrowings but never counts the current part of long-term debt twice", () => {
  const facts = payload({
    LongTermDebtCurrent: [{ val: 10, end: Q, filed: FILED }], LongTermDebtNoncurrent: [{ val: 90, end: Q, filed: FILED }],
    ShortTermBorrowings: [{ val: 5, end: Q, filed: FILED }],
    // DebtCurrent already contains LongTermDebtCurrent (10) plus borrowings (5).
    DebtCurrent: [{ val: 15, end: Q, filed: FILED }],
  });
  assert.equal(selectTotalDebt(facts, Q)?.value, 105);
  assert.equal(selectTotalDebt(payload({}), Q), null);
});

test("interest-bearing assets give an upper bound (cash + all investments) and a lower bound (debt securities)", () => {
  const facts = payload({
    CashAndCashEquivalentsAtCarryingValue: [{ val: 40, end: Q, filed: FILED }],
    MarketableSecuritiesCurrent: [{ val: 20, end: Q, filed: FILED }], MarketableSecuritiesNoncurrent: [{ val: 80, end: Q, filed: FILED }],
    AvailableForSaleSecuritiesDebtSecuritiesCurrent: [{ val: 15, end: Q, filed: FILED }],
  });
  const { upper, lower } = selectInterestBearing(facts, Q);
  assert.equal(upper?.value, 140);
  assert.equal(lower?.value, 15);
});

test("interest income and revenue come from the same, longest period", () => {
  const facts = payload({
    Revenues: [{ val: 100, end: Q, filed: FILED, start: "2026-07-01" }, { val: 300, end: Q, filed: FILED, start: "2026-01-01" }],
    InvestmentIncomeInterest: [{ val: 2, end: Q, filed: FILED, start: "2026-07-01" }, { val: 6, end: Q, filed: FILED, start: "2026-01-01" }],
  });
  const income = selectIncome(facts, Q);
  assert.deepEqual([income.revenue?.value, income.interestIncome?.value], [300, 6]);
  assert.ok(income.days! > 260);
  assert.equal(selectIncome(payload({ Revenues: [{ val: 100, end: Q, filed: FILED, start: "2026-07-01" }] }), Q).interestIncome, null);
});

test("share count prefers the cover page and marks the diluted average as approximate", () => {
  assert.deepEqual(selectSharesOutstanding(payload({}, { EntityCommonStockSharesOutstanding: [{ val: 50, end: "2026-10-20", filed: FILED }] })), { value: 50, asOf: "2026-10-20" });
  assert.deepEqual(selectSharesOutstanding(payload({}, {}, { WeightedAverageNumberOfDilutedSharesOutstanding: [{ val: 60, end: Q, filed: FILED, start: "2026-07-01" }] })), { value: 60, asOf: Q, approximate: true });
  assert.equal(selectSharesOutstanding(payload({})), null);
});
