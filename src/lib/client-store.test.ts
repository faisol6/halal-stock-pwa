import assert from "node:assert/strict";
import test from "node:test";
import { decodeManualHalalParam, emptyPwaData, encodeManualHalalParam, parsePwaData } from "./client-store.ts";

test("parsePwaData sanitizes watchlist, halal reviews, and planner settings safely", () => {
  const parsed = parsePwaData({
    version: 1,
    watchlist: [" aapl ", "nvda", "AAPL", "bad ticker", "../x"],
    halalReviews: [
      { ticker: "AAPL", verdict: "PASS", impureIncomePct: 0.5, source: "Zoya app", note: "", reviewedAt: "2026-11-01T00:00:00Z", secPeriodAtReview: "Q4 2026" },
      { ticker: "BAD!", verdict: "PASS", impureIncomePct: 0, source: "Zoya", note: "", reviewedAt: "2026-11-01T00:00:00Z", secPeriodAtReview: null },
    ],
    settings: { capitalThb: 50_000, usdThbRate: 34.5, riskPercent: 2 },
    checklists: [],
  });
  assert.deepEqual(parsed.watchlist, ["AAPL", "NVDA"]);
  assert.equal(parsed.halalReviews.length, 1);
  assert.equal(parsed.halalReviews[0]?.ticker, "AAPL");
  assert.deepEqual(parsed.settings, { capitalThb: 50_000, usdThbRate: 34.5, riskPercent: 2 });
});

test("parsePwaData falls back gracefully on invalid or missing input", () => {
  const empty = emptyPwaData(new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(empty.watchlist, []);
  assert.equal(parsePwaData(null).settings.riskPercent, 1);
});

test("manual Halal review URL parameter encodes and decodes cleanly while rejecting bad payloads", () => {
  const encoded = encodeManualHalalParam({
    ticker: "MSFT",
    verdict: "PASS",
    impureIncomePct: 1.4,
    source: "Musaffa screening",
    note: "ignored in param",
    reviewedAt: "2026-11-15T00:00:00.000Z",
    secPeriodAtReview: "Q1 2027",
  });
  assert.ok(encoded);
  const decoded = decodeManualHalalParam("MSFT", encoded);
  assert.deepEqual(decoded, {
    ticker: "MSFT",
    verdict: "PASS",
    impureIncomePct: 1.4,
    source: "Musaffa screening",
    note: "",
    reviewedAt: "2026-11-15T00:00:00.000Z",
    secPeriodAtReview: "Q1 2027",
  });
  assert.equal(decodeManualHalalParam("MSFT", "{bad"), null);
  assert.equal(decodeManualHalalParam("MSFT", JSON.stringify({ v: "MAYBE", i: 1, s: "x", r: "2026-11-15T00:00:00Z" })), null);
});
