import assert from "node:assert/strict";
import test from "node:test";
import { buildEarningsOutlook, extractEarningsReports } from "./earnings-calendar.ts";

// SNDK's real 8-K Item 2.02 filing dates from SEC EDGAR (checked 2026-11-27).
const sndk = ["2026-10-29", "2026-08-05", "2026-04-30", "2026-01-29", "2025-11-06", "2025-08-14"];

test("only 8-K filings with Item 2.02 count as earnings reports", () => {
  const submissions = { filings: { recent: {
    form: ["8-K", "8-K", "10-Q", "8-K"],
    filingDate: ["2026-10-29", "2026-10-15", "2026-10-30", "2026-08-05"],
    items: ["2.02,8.01,9.01", "5.02", "", "2.02,9.01"],
  } } };
  assert.deepEqual(extractEarningsReports(submissions), ["2026-10-29", "2026-08-05"]);
  assert.deepEqual(extractEarningsReports({}), []);
});

test("the next date is estimated from the same quarter last year and labelled as an estimate", () => {
  const outlook = buildEarningsOutlook({ reports: sndk, scheduled: [], now: new Date("2026-11-27T12:00:00Z") });
  assert.equal(outlook.status, "ESTIMATED");
  assert.equal(outlook.nextDate, "2027-01-29");
  assert.equal(outlook.windowStart, "2027-01-22");
  assert.equal(outlook.level, "CLEAR");
  assert.match(outlook.message, /ประมาณการ/);
});

test("an earnings window inside 14 days warns, inside 3 days is imminent", () => {
  assert.equal(buildEarningsOutlook({ reports: sndk, scheduled: [], now: new Date("2027-01-12T12:00:00Z") }).level, "SOON");
  assert.equal(buildEarningsOutlook({ reports: sndk, scheduled: [], now: new Date("2027-01-20T12:00:00Z") }).level, "IMMINENT");
});

test("a company-announced date wins over the estimate", () => {
  const outlook = buildEarningsOutlook({ reports: sndk, scheduled: [{ date: "2027-02-04", sourceUrl: "https://www.sec.gov/x", evidence: "will report" }], now: new Date("2027-01-25T12:00:00Z") });
  assert.equal(outlook.status, "SCHEDULED");
  assert.equal(outlook.nextDate, "2027-02-04");
  assert.equal(outlook.daysUntil, 10);
  assert.equal(outlook.level, "SOON");
});

test("a just-released report is flagged, and missing SEC data is unknown rather than safe", () => {
  assert.equal(buildEarningsOutlook({ reports: sndk, scheduled: [], now: new Date("2026-10-30T12:00:00Z") }).level, "RECENT");
  const missing = buildEarningsOutlook({ reports: null, scheduled: [], now: new Date("2026-11-27T12:00:00Z") });
  assert.equal(missing.level, "UNKNOWN");
  assert.match(missing.message, /ตรวจวันงบเอง/);
});
