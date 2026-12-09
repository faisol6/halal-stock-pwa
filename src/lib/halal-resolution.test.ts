import assert from "node:assert/strict";
import test from "node:test";
import { resolveHalal, secPeriodOf } from "./halal-resolution.ts";
import type { HalalAssessment, HalalCriterion } from "./halal.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import type { HalalReview } from "../types/portfolio.ts";

const now = new Date("2026-11-27T00:00:00Z");
const meta: DataSourceMeta = { provider: "SEC EDGAR", sourceLabel: "SEC", marketTime: null, fetchedAt: now.toISOString(), cacheAgeMs: 0, isDelayed: false, status: "FRESH_CACHE", warning: null, errorReason: null };
const criterion = (key: HalalCriterion["key"], status: HalalCriterion["status"], label: string): HalalCriterion => ({ key, label, value: null, threshold: 30, unit: "PERCENT", status, explanation: "", period: key === "businessActivity" ? "Current SEC company profile" : "Q1 2027 · 2026-07-03", source: "SEC" });
// SNDK on 2026-11-27: one financial fact missing, everything else passes.
const sndk: HalalAssessment = { ticker: "SNDK", standard: "AAOIFI", status: "REVIEW_REQUIRED", disclaimer: "", criteria: [criterion("businessActivity", "PASS", "Business Activity"), criterion("debt", "PASS", "Debt"), criterion("interestBearingSecurities", "REVIEW_REQUIRED", "Interest-bearing Securities"), criterion("receivablesToAssets", "PASS", "Receivables / Assets")] };
const review = (over: Partial<HalalReview> = {}): HalalReview => ({ ticker: "SNDK", verdict: "PASS", impureIncomePct: 1.5, source: "10-Q Q1 2027 balance sheet", note: "", reviewedAt: "2026-11-20T00:00:00Z", secPeriodAtReview: "Q1 2027 · 2026-07-03", ...over });

test("a manual PASS fills a missing SEC fact for the same reporting period", () => {
  assert.equal(secPeriodOf(sndk), "Q1 2027 · 2026-07-03");
  assert.equal(resolveHalal({ ticker: "SNDK", sec: sndk, secMeta: meta, review: null, now }).ready, false);
  const resolved = resolveHalal({ ticker: "SNDK", sec: sndk, secMeta: meta, review: review(), now });
  assert.equal(resolved.ready, true);
  assert.match(resolved.source, /ผลที่คุณตรวจเองเมื่อ 2026-11-20/);
});

test("a newer SEC period expires the manual review", () => {
  const resolved = resolveHalal({ ticker: "SNDK", sec: sndk, secMeta: meta, review: review({ secPeriodAtReview: "FY 2026 · 2026-04-03" }), now });
  assert.equal(resolved.ready, false);
  assert.equal(resolved.manual?.stale, true);
  assert.match(resolved.manual?.staleReason ?? "", /งบงวดใหม่/);
});

test("a manual PASS never overrides a computed FAIL, and a manual FAIL always blocks", () => {
  const failing = { ...sndk, status: "FAIL" as const, criteria: sndk.criteria.map((c) => c.key === "debt" ? { ...c, status: "FAIL" as const } : c) };
  const conflict = resolveHalal({ ticker: "SNDK", sec: failing, secMeta: meta, review: review(), now });
  assert.equal(conflict.ready, false);
  assert.equal(conflict.manual?.conflict, true);
  assert.deepEqual(conflict.failed, ["Debt"]);
  const passing = { ...sndk, status: "PASS" as const };
  assert.equal(resolveHalal({ ticker: "SNDK", sec: passing, secMeta: meta, review: review({ verdict: "FAIL" }), now }).status, "FAIL");
});

test("without SEC data a manual review is trusted only while it is recent", () => {
  const offline = { ...meta, provider: "unavailable", status: "UNAVAILABLE" as const };
  assert.equal(resolveHalal({ ticker: "SNDK", sec: null, secMeta: offline, review: review(), now }).ready, true);
  const old = resolveHalal({ ticker: "SNDK", sec: null, secMeta: offline, review: review({ reviewedAt: "2026-05-01T00:00:00Z" }), now });
  assert.equal(old.ready, false);
  assert.match(old.manual?.staleReason ?? "", /120 วัน/);
});

test("a saved manual PASS with impermissible income over 5% is treated as a failure", () => {
  const resolved = resolveHalal({ ticker: "SNDK", sec: sndk, secMeta: meta, review: review({ impureIncomePct: 8 }), now });
  assert.equal(resolved.ready, false);
  assert.equal(resolved.status, "FAIL");
  assert.match(resolved.failed[0], /8% เกินเกณฑ์ 5%/);
});

test("a clean SEC screen still waits for the user's cross-check of revenue from business lines", () => {
  const clean: HalalAssessment = { ...sndk, status: "PASS", criteria: sndk.criteria.map((c) => ({ ...c, status: "PASS" as const })) };
  const alone = resolveHalal({ ticker: "SNDK", sec: clean, secMeta: meta, review: null, now });
  assert.equal(alone.ready, false);
  assert.equal(alone.status, "REVIEW_REQUIRED");
  assert.match(alone.missing[0], /ธุรกิจย่อย/);
  const checked = resolveHalal({ ticker: "SNDK", sec: clean, secMeta: meta, review: review(), now });
  assert.equal(checked.ready, true);
  assert.match(checked.source, /SEC EDGAR.*ผลที่คุณตรวจเอง/);
});
