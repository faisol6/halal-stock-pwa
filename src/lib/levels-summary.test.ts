import assert from "node:assert/strict";
import test from "node:test";
import { sortOverview, summarizeLevels, type OverviewRow } from "./levels-summary.ts";
import type { PriceZonesResponse } from "../server/price-zones-service.ts";

function response(over: Record<string, unknown> = {}): PriceZonesResponse {
  return {
    price: 73.61, industry: "Computer Storage Devices",
    zones: { status: "ready", referencePrice: 73.61 },
    stage: { status: "ready", label: "TRANSITION", stage: 4, transition: { from: 3, to: 4 }, posture: "BLOCK" },
    marketStage: { status: "ready", label: "STAGE_2", stage: 2, confirmed: true, transition: null, posture: "ALLOW" },
    news: { status: "NEGATIVE_PRESSURE" },
    earnings: { level: "CLEAR", daysUntil: 56, message: "งบถัดไป" },
    halal: { ready: false, status: "REVIEW_REQUIRED", source: "SEC", manual: null },
    assessment: { overall: "STUDY_ONLY", waitFor: ["a", "b"], zones: [{ index: 1, low: 66.14, high: 71.2, distancePct: 3.3, reaction: "NOT_TESTED" }] },
    ...over,
  } as unknown as PriceZonesResponse;
}

test("a stock page response becomes one row of traffic lights", () => {
  const row = summarizeLevels("SNDK", response());
  assert.equal(row.overall, "STUDY_ONLY");
  assert.deepEqual(row.stage, { label: "กำลังเปลี่ยน 3→4", tone: "bad" });
  assert.deepEqual(row.market, { label: "Stage 2 ขาขึ้น", tone: "good" });
  assert.deepEqual(row.news, { label: "เอียงลบ", tone: "warn" });
  assert.deepEqual(row.earnings, { label: "~56 วัน", tone: "good" });
  assert.deepEqual(row.halal, { label: "ต้องตรวจเพิ่ม", tone: "warn" });
  assert.deepEqual(row.nearestZone, { index: 1, low: 66.14, high: 71.2, distancePct: 3.3, held: false });
});

test("rows closest to a plan come first", () => {
  const row = (ticker: string, overall: OverviewRow["overall"], waitFor: number): OverviewRow => ({ ...summarizeLevels(ticker, response()), overall, waitFor: Array(waitFor).fill("x") });
  assert.deepEqual(sortOverview([row("C", "STUDY_ONLY", 1), row("B", "WAIT_CONFIRMATION", 3), row("A", "WAIT_CONFIRMATION", 1), row("D", "PLAN_ELIGIBLE", 0)]).map((r) => r.ticker), ["D", "A", "B", "C"]);
});

test("a manual Halal pass is labelled as such", () => {
  const row = summarizeLevels("SNDK", response({ halal: { ready: true, status: "PASS", source: "ผลที่คุณตรวจเองเมื่อ 2026-11-20", manual: { verdict: "PASS" } } }));
  assert.equal(row.halal.label, "ผ่าน (ตรวจเอง)");
});
