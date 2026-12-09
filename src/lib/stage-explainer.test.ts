import assert from "node:assert/strict";
import test from "node:test";
import { explainStage } from "./stage-explainer.ts";
import type { StageResult } from "./stage-analysis.ts";

// SNDK's real values for the week of 2026-11-16.
const sndk: StageResult = { status: "ready", label: "TRANSITION", stage: 4, confirmed: false, transition: { from: 3, to: 4 }, posture: "BLOCK", asOfWeek: "2026-11-16", lastDailyDate: "2026-11-25", weeklyClose: 79.24, ma30: 187.64, ma30SlopePct: 0.09, distanceFromMaPct: -57.77, ema200: 147.83, sma200: 160.84, high52w: 294.3, low52w: 23.46, fromHighPct: -74.99, weeklyVolumeRatio: 1.2, weeks: 94, history: [{ weekStart: "2026-11-09", close: 110.63, ma30: 189.12, slopePct: 2.3, raw: "CONFLICT" }, { weekStart: "2026-11-16", close: 79.24, ma30: 187.64, slopePct: 0.09, raw: "T34" }], reasons: [], changeConditions: [] };

test("a 3→4 transition is explained in plain words, between steps 3 and 4", () => {
  const plain = explainStage(sndk, { weeks: 13, stockReturnPct: -60.28, benchmarkReturnPct: -9.91 })!;
  assert.equal(plain.headline, "หุ้นกำลังเปลี่ยนจากขาขึ้นเป็นขาลง");
  assert.equal(plain.cyclePosition, 3.5);
  assert.ok(plain.facts.some((fact) => fact.text.includes("ต่ำกว่าราคาเฉลี่ยช่วง 30 สัปดาห์") && fact.text.includes("57.8%")));
  assert.ok(plain.facts.some((fact) => fact.text.includes("แทบไม่ขยับ")));
  assert.ok(plain.facts.some((fact) => fact.text.includes("ไม่ได้แปลว่าใกล้จุดต่ำสุด")));
  assert.ok(plain.facts.some((fact) => fact.text.includes("อ่อนแอกว่าตลาด") && fact.tone === "bad"));
  assert.ok(plain.watch[0].includes("$187.64"));
  assert.deepEqual(plain.weeks.map((week) => week.label), ["หลุดเส้นเฉลี่ย", "เริ่มลง"]);
});

test("a confirmed uptrend says where it would stop being one", () => {
  const plain = explainStage({ ...sndk, label: "STAGE_2", stage: 2, confirmed: true, transition: null, posture: "ALLOW", weeklyClose: 210, distanceFromMaPct: 12, ma30SlopePct: 3, fromHighPct: -4 }, null)!;
  assert.equal(plain.cyclePosition, 2);
  assert.ok(plain.watch[0].includes("เหนือ $187.64"));
  assert.ok(plain.facts.some((fact) => fact.text.includes("ใกล้จุดสูงสุด")));
});

test("unclear and insufficient data are said plainly, not guessed", () => {
  assert.equal(explainStage({ status: "insufficient", reason: "short", weeks: 5 }, null), null);
  const unclear = explainStage({ ...sndk, transition: { from: null, to: null }, stage: null }, null)!;
  assert.equal(unclear.cyclePosition, null);
  assert.match(unclear.headline, /ไม่ชัด/);
});
