import assert from "node:assert/strict";
import test from "node:test";
import { assessZones, zoneReaction, type HalalCheck, type ZoneAssessmentInput } from "./zone-assessment.ts";
import type { EarningsOutlook } from "./earnings-calendar.ts";
import type { StageResult } from "./stage-analysis.ts";
import type { NewsRiskSummary } from "./news-risk.ts";
import type { OhlcvBar } from "../types/market.ts";

const now = new Date("2026-11-27T00:00:00Z");
const bar = (day: number, low: number, close: number, volume = 100): OhlcvBar => ({ date: new Date(Date.UTC(2026, 10, day, 14, 30)).toISOString(), open: close, high: Math.max(close, low) + 1, low, close, volume });
// Price dipped into the 95–98 zone on the 18th and has since closed back above it.
const heldBars = [bar(10, 101, 102), bar(11, 101, 102), bar(12, 100, 101), bar(13, 99, 100), bar(14, 99, 100), bar(17, 98, 99), bar(18, 96, 97), bar(19, 97, 99), bar(20, 99, 101), bar(21, 100, 103)];
const zone = { center: 96.5, low: 95, high: 98, touches: 3, evidence: ["pivot"] };

function stage(overrides: Partial<Extract<StageResult, { status: "ready" }>>): StageResult {
  return { status: "ready", label: "STAGE_2", stage: 2, confirmed: true, transition: null, posture: "ALLOW", asOfWeek: "2026-11-16", lastDailyDate: "2026-11-21", weeklyClose: 103, ma30: 90, ma30SlopePct: 3, distanceFromMaPct: 14, ema200: 85, sma200: 84, high52w: 120, low52w: 60, fromHighPct: -14, weeklyVolumeRatio: 1, weeks: 90, history: [], reasons: [], changeConditions: [], ...overrides };
}
const quietNews: NewsRiskSummary = { status: "MIXED", windowDays: 7, counts: { NEGATIVE_EVENT: 0, NEGATIVE_PRICE_ACTION: 0, NEGATIVE_COMMENTARY: 1, POSITIVE_EVENT: 0, POSITIVE_COMMENTARY: 1, MIXED: 0, SPLIT: 0, UNASSESSED: 0 }, directCount: 2, mentionCount: 0, splitMentioned: false, items: [], summary: "ข่าวผสม" };

const halalPass: HalalCheck = { ready: true, status: "PASS", failed: [], missing: [], source: "SEC EDGAR · LIVE", currentPeriod: null, manual: null };
const clearEarnings: EarningsOutlook = { status: "ESTIMATED", level: "CLEAR", nextDate: "2027-01-29", windowStart: "2027-01-22", windowEnd: "2027-02-05", daysUntil: 56, lastReport: "2026-10-29", daysSinceLast: 29, method: "test", sourceUrl: null, message: "งบถัดไปราว ม.ค." };

function input(overrides: Partial<ZoneAssessmentInput> = {}): ZoneAssessmentInput {
  return {
    zones: { status: "ready", referencePrice: 103, asOf: heldBars.at(-1)!.date, atr: 3, trend: "UP", supports: [zone, { center: 60, low: 58, high: 62, touches: 1, evidence: ["old"] }], resistances: [], invalidation: 93.5, method: "test" },
    bars: heldBars, stage: stage({}), marketStage: stage({}), relative: { weeks: 13, stockReturnPct: 12, benchmarkReturnPct: 4, differencePct: 8, asOfWeek: "2026-11-16" },
    news: quietNews, halal: halalPass, earnings: clearEarnings, dataFresh: true, splits: [], now, ...overrides,
  };
}

test("a held zone in a confirmed Stage 2 with a healthy market passes the checklist", () => {
  const result = assessZones(input())!;
  assert.equal(result.zones[0].reaction, "HELD");
  assert.equal(result.zones[0].status, "PLAN_ELIGIBLE");
  assert.equal(result.overall, "PLAN_ELIGIBLE");
  assert.ok(result.zones[0].confluence.some((line) => line.includes("3 ครั้ง")));
});

test("a far-away old base is study-only even when everything else passes", () => {
  const result = assessZones(input())!;
  assert.equal(result.zones[1].status, "STUDY_ONLY");
});

test("Stage 4 or a 3→4 transition makes every zone study-only", () => {
  const falling = stage({ label: "TRANSITION", stage: 4, confirmed: false, transition: { from: 3, to: 4 }, posture: "BLOCK" });
  const result = assessZones(input({ stage: falling }))!;
  assert.equal(result.overall, "STUDY_ONLY");
  assert.ok(result.zones.every((item) => item.status === "STUDY_ONLY"));
  assert.match(result.headline, /ขาลง/);
});

test("a material negative news event blocks, while negative pressure only waits", () => {
  assert.equal(assessZones(input({ news: { ...quietNews, status: "NEGATIVE_EVENT", summary: "พบเหตุการณ์เชิงลบ" } }))!.overall, "STUDY_ONLY");
  assert.equal(assessZones(input({ news: { ...quietNews, status: "NEGATIVE_PRESSURE", summary: "เอียงลบ" } }))!.overall, "WAIT_CONFIRMATION");
  assert.equal(assessZones(input({ news: { ...quietNews, status: "NO_CLEAR_SIGNAL", summary: "ประเมินไม่ได้" } }))!.overall, "WAIT_CONFIRMATION");
});

test("missing Halal evidence, stale data and a bear market are never silently ignored", () => {
  assert.equal(assessZones(input({ halal: { ...halalPass, ready: false, status: null } }))!.overall, "STUDY_ONLY");
  assert.equal(assessZones(input({ dataFresh: false }))!.overall, "STUDY_ONLY");
  assert.equal(assessZones(input({ marketStage: stage({ label: "STAGE_4", stage: 4, posture: "BLOCK" }) }))!.overall, "WAIT_CONFIRMATION");
  assert.equal(assessZones(input({ marketStage: null }))!.overall, "WAIT_CONFIRMATION");
});

test("an untested zone waits for a reaction instead of being a buy level", () => {
  const untested = heldBars.map((item) => ({ ...item, low: 100, close: Math.max(item.close, 101) }));
  const result = assessZones(input({ bars: untested }))!;
  assert.equal(result.zones[0].reaction, "NOT_TESTED");
  assert.equal(result.zones[0].status, "WAIT_CONFIRMATION");
});

test("closing below the zone after touching it is not a hold", () => {
  const broke = [...heldBars.slice(0, 6), bar(18, 93, 94), bar(19, 95, 99), bar(20, 99, 101)];
  assert.equal(zoneReaction(broke, zone).reaction, "NOT_TESTED");
});

test("a recent split is explained with the adjustment factor", () => {
  const result = assessZones(input({ splits: [{ date: "2026-11-20T14:30:00.000Z", numerator: 8, denominator: 1, ratio: "8:1" }] }))!;
  assert.ok(result.notes.some((line) => line.includes("8:1") && line.includes("หาร")));
});

test("earnings inside the warning window make every zone wait", () => {
  const soon: EarningsOutlook = { ...clearEarnings, level: "SOON", daysUntil: 6, message: "งบจะออกใน 6 วัน" };
  const result = assessZones(input({ earnings: soon }))!;
  assert.equal(result.overall, "WAIT_CONFIRMATION");
  assert.ok(result.cautions.includes("งบจะออกใน 6 วัน"));
  assert.equal(assessZones(input({ earnings: null }))!.overall, "WAIT_CONFIRMATION");
});

test("Halal blockers say whether a criterion failed or an SEC fact is missing", () => {
  const review = assessZones(input({ halal: { ready: false, status: "REVIEW_REQUIRED", failed: [], missing: ["Interest-bearing Securities"], source: "SEC EDGAR", currentPeriod: null, manual: null } }))!;
  assert.ok(review.blockers.some((line) => line.includes("Interest-bearing Securities") && line.includes("ไม่ได้แปลว่าไม่ผ่าน")));
  const fail = assessZones(input({ halal: { ready: false, status: "FAIL", failed: ["Debt"], missing: [], source: "SEC EDGAR", currentPeriod: null, manual: null } }))!;
  assert.ok(fail.blockers.some((line) => line.includes("ไม่ผ่านเกณฑ์: Debt")));
});

test("intraday mode treats zones more than 5% away as irrelevant", () => {
  const swing = assessZones(input())!;
  assert.notEqual(swing.zones[0].status, "STUDY_ONLY");
  const far = { status: "ready" as const, referencePrice: 103, asOf: heldBars.at(-1)!.date, atr: 1, trend: "UP" as const, supports: [{ center: 96.5, low: 95, high: 97, touches: 2, evidence: [] }], resistances: [], invalidation: null, method: "test" };
  const day = assessZones(input({ mode: "day", zones: far }))!;
  assert.equal(day.zones[0].status, "STUDY_ONLY");
  assert.ok(day.zones[0].reasons.some((line) => line.includes("ระหว่างวัน")));
});

test("a blocked stock lists what has to happen first, starting with the trend", () => {
  const falling = stage({ label: "TRANSITION", stage: 4, confirmed: false, transition: { from: 3, to: 4 }, posture: "BLOCK", ma30: 187.64 });
  const result = assessZones(input({ stage: falling, halal: { ready: false, status: "REVIEW_REQUIRED", failed: [], missing: ["Interest-bearing Securities"], source: "SEC", currentPeriod: null, manual: null } }))!;
  assert.match(result.waitFor[0], /ขาลงจบก่อน.*\$187\.64/);
  assert.ok(result.waitFor.some((line) => line.includes("ตรวจ Halal เอง")));
});

test("a passing checklist has nothing left to wait for", () => {
  assert.deepEqual(assessZones(input())!.waitFor, []);
});

test("an expired or conflicting manual Halal review is explained, not silently used", () => {
  const manual = { verdict: "PASS" as const, reviewedAt: "2026-06-01T00:00:00Z", source: "10-Q", impureIncomePct: null, stale: true, staleReason: "งบงวดใหม่ออกแล้ว", conflict: false };
  const stale = assessZones(input({ halal: { ready: false, status: "REVIEW_REQUIRED", failed: [], missing: [], source: "SEC", currentPeriod: "Q2", manual } }))!;
  assert.ok(stale.blockers.some((line) => line.includes("หมดอายุ")));
  assert.ok(stale.waitFor.some((line) => line.includes("ตรวจทาน Halal อีกครั้ง")));
  const conflict = assessZones(input({ halal: { ready: false, status: "FAIL", failed: ["Debt"], missing: [], source: "SEC", currentPeriod: "Q2", manual: { ...manual, stale: false, conflict: true } } }))!;
  assert.ok(conflict.blockers.some((line) => line.includes("ขัดกับตัวเลขจาก SEC")));
});

test("an FOMC announcement within three days makes zones wait; further out it is only a note", () => {
  const imminent = assessZones(input({ fed: { level: "IMMINENT", message: "ประชุม Fed 8–9 ธ.ค. อีก 2 วัน", nextEnd: "2026-12-09" } }))!;
  assert.equal(imminent.overall, "WAIT_CONFIRMATION");
  assert.ok(imminent.waitFor.some((line) => line.includes("Fed") && line.includes("2026-12-09")));
  const clear = assessZones(input({ fed: { level: "CLEAR", message: "ประชุม Fed อีก 12 วัน", nextEnd: "2026-12-09" } }))!;
  assert.equal(clear.overall, "PLAN_ELIGIBLE");
  assert.ok(clear.notes.includes("ประชุม Fed อีก 12 วัน"));
  assert.ok(assessZones(input({ fed: null }))!.notes.some((line) => line.includes("ตรวจวันประชุม Fed ไม่ได้")));
});
