import assert from "node:assert/strict";
import test from "node:test";
import { buildTodayBrief } from "./today-brief.ts";
import type { Alert } from "./alerts.ts";
import type { CalendarEvent } from "./event-calendar.ts";

const alert = (type: Alert["type"], ticker: string): Alert => ({ id: `${type}-${ticker}`, ticker, type, level: "warn", title: `${ticker} ${type}`, detail: "" });
const event = (over: Partial<CalendarEvent>): CalendarEvent => ({ id: Math.random().toString(), kind: "FED", date: "2026-12-09", endDate: null, releaseAt: null, title: "", detail: "", ticker: null, held: false, estimated: false, daysUntil: 9, impact: "HIGH", ...over });

test("urgent things first, and the headline counts only what needs action", () => {
  const brief = buildTodayBrief(
    [alert("NEAR_ZONE", "BB"), alert("STOP_BROKEN", "AXTI"), alert("IN_ZONE", "WDC")],
    [event({ kind: "FED", daysUntil: 9 }), event({ kind: "EARNINGS", ticker: "SNDK", held: true, daysUntil: 2 })],
  );
  assert.equal(brief.headline, "วันนี้มี 3 เรื่องต้องดู");
  assert.deepEqual(brief.items.map((i) => i.tone), ["bad", "warn", "good", "info", "info"]);
  assert.equal(brief.items[1].text, "SNDK ประกาศงบ (ถืออยู่) อีก 2 วัน");
  assert.ok(brief.items.some((i) => i.text === "Fed ประกาศดอกเบี้ย อีก 9 วัน"));
});

test("far or guessed dates are left out, and an empty day says so", () => {
  const brief = buildTodayBrief([], [event({ kind: "FED", daysUntil: 30 }), event({ kind: "EARNINGS", ticker: "X", held: true, estimated: true, daysUntil: 4 })]);
  assert.equal(brief.items.length, 0);
  assert.equal(brief.headline, "วันนี้ไม่มีเรื่องเร่งด่วน");
  assert.equal(buildTodayBrief(null, null).ready, false);
});
