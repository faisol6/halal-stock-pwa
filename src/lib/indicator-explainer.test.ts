import assert from "node:assert/strict";
import test from "node:test";
import { explainIndicators } from "./indicator-explainer.ts";
import type { TechnicalSnapshot } from "./indicators.ts";

const value = (v: number) => ({ status: "ready" as const, value: v });
// SNDK's 5-day/5-minute numbers from the screenshot on 2026-11-27.
const sndk: TechnicalSnapshot = { ema9: value(72.98), ema20: value(72.71), ema50: value(72.15), rsi: value(63.3), macd: { status: "ready", macd: 0.36, signal: 0.38, histogram: -0.02 }, vwap: value(81.21), atr: value(0.59), support: value(71.78), resistance: value(73.77) };

test("each number becomes a plain Thai sentence with what it was measured on", () => {
  const cards = explainIndicators(sndk, 73.61);
  const byKey = Object.fromEntries(cards.map((card) => [card.key, card]));
  assert.equal(byKey.ema.value, "อยู่เหนือ 3 จาก 3 เส้น");
  assert.equal(byKey.ema.tone, "good");
  assert.match(byKey.rsi.meaning, /ยังไม่ร้อนแรงเกินไป/);
  assert.equal(byKey.macd.value, "แรงส่งขาลง");
  assert.match(byKey.vwap.value, /ต่ำกว่า 9\.4%/);
  assert.match(byKey.vwap.meaning, /ยังขาดทุน/);
  assert.match(byKey.atr.meaning, /ไม่ใช่ต่อวันเสมอไป/);
  assert.match(byKey.range.meaning, /ไม่ใช่โซนรับหลัก/);
});

test("extreme RSI values warn instead of encouraging a chase or a catch", () => {
  assert.match(explainIndicators({ ...sndk, rsi: value(78) }, 73.61).find((c) => c.key === "rsi")!.meaning, /ไม่ควรไล่ราคา/);
  assert.match(explainIndicators({ ...sndk, rsi: value(22) }, 73.61).find((c) => c.key === "rsi")!.meaning, /เด้งแล้วลงต่อ/);
});

test("missing indicators are left out rather than shown as zero", () => {
  const cards = explainIndicators({ ...sndk, rsi: { status: "insufficient" }, macd: { status: "insufficient" } }, 73.61);
  assert.ok(!cards.some((card) => card.key === "rsi" || card.key === "macd"));
});
