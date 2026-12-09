import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  selectLatestAnnualOrQuarterFact,
  selectSecFinancialSnapshot,
} from "./sec-fact-selector.ts";

const facts: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/companyfacts.json", import.meta.url), "utf8"),
);

test("SEC fact selection uses USD and the latest amended 10-Q or 10-K", () => {
  const selected = selectLatestAnnualOrQuarterFact(facts, ["Assets"]);

  assert.deepEqual(selected, {
    concept: "Assets",
    value: 1100,
    unit: "USD",
    end: "2026-06-30",
    filed: "2026-08-10",
    form: "10-Q/A",
    accession: "0001234567-26-000011",
    fiscalYear: 2026,
    fiscalPeriod: "Q2",
  });
});

test("SEC fact selection never crosses a required reporting period", () => {
  assert.equal(
    selectLatestAnnualOrQuarterFact(facts, ["Assets"], "2027-03-31"),
    null,
  );
});

test("SEC financial snapshot uses one common period and no debt double count", () => {
  const snapshot = selectSecFinancialSnapshot(facts);

  assert.ok(snapshot);
  assert.equal(snapshot.end, "2026-06-30");
  assert.equal(snapshot.assets.value, 1100);
  assert.equal(snapshot.debt.value, 300);
  assert.deepEqual(snapshot.debt.concepts, [
    "LongTermDebtAndFinanceLeaseObligationsCurrent",
    "LongTermDebtAndFinanceLeaseObligationsNoncurrent",
  ]);
  assert.equal(snapshot.interestBearingSecurities.value, 100);
  assert.deepEqual(snapshot.interestBearingSecurities.concepts, [
    "ShortTermInvestments",
  ]);
  assert.equal(snapshot.receivables.value, 220);
});

test("SEC financial snapshot returns null when one common complete period is unavailable", () => {
  const incomplete = structuredClone(facts) as {
    facts: { "us-gaap": Record<string, unknown> };
  };
  delete incomplete.facts["us-gaap"].AccountsReceivableNetCurrent;

  assert.equal(selectSecFinancialSnapshot(incomplete), null);
});
