import assert from "node:assert/strict";
import test from "node:test";

import type { OhlcvBar } from "../types/market.ts";
import {
  buildTechnicalSnapshot,
  calculateAtr,
  calculateEma,
  calculateMacd,
  calculateRsi,
  calculateSupportResistance,
  calculateVwap,
} from "./indicators.ts";

function bar(
  date: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number,
): OhlcvBar {
  return { date, open, high, low, close, volume };
}

test("EMA uses the first close as its seed", () => {
  const result = calculateEma([10, 11, 12, 13, 14], 3);

  assert.deepEqual(result, { status: "ready", value: 13.0625 });
});

test("EMA rejects periods below one", () => {
  assert.throws(() => calculateEma([10], 0), RangeError);
});

test("EMA reports insufficient history for empty, short, or non-finite input", () => {
  assert.deepEqual(calculateEma([], 3), { status: "insufficient" });
  assert.deepEqual(calculateEma([10, 11], 3), { status: "insufficient" });
  assert.deepEqual(calculateEma([10, Number.NaN, 12], 3), {
    status: "insufficient",
  });
});

test("RSI returns 100 for an uninterrupted fourteen-period gain", () => {
  const result = calculateRsi(Array.from({ length: 16 }, (_, index) => index + 1));

  assert.deepEqual(result, { status: "ready", value: 100 });
  assert.deepEqual(calculateRsi([1, 2, 3]), { status: "insufficient" });
});

test("MACD applies 12, 26, and 9 period exponential averages", () => {
  const result = calculateMacd(Array.from({ length: 40 }, (_, index) => index + 1));

  assert.equal(result.status, "ready");
  if (result.status === "ready") {
    assert.ok(Math.abs(result.macd - 6.386727317589834) < 1e-9);
    assert.ok(Math.abs(result.signal - 6.114555740619211) < 1e-9);
    assert.ok(Math.abs(result.histogram - 0.27217157697062344) < 1e-9);
  }
  assert.deepEqual(calculateMacd([1, 2, 3]), { status: "insufficient" });
});

test("VWAP weights typical price by volume and rejects zero volume", () => {
  const bars = [
    bar("2026-01-01", 10, 11, 9, 10, 100),
    bar("2026-01-02", 12, 13, 11, 12, 300),
  ];

  assert.deepEqual(calculateVwap(bars), { status: "ready", value: 11.5 });
  assert.deepEqual(
    calculateVwap(bars.map((item) => ({ ...item, volume: 0 }))),
    { status: "insufficient" },
  );
});

test("ATR uses smoothed true range", () => {
  const bars = [
    bar("2026-01-01", 10, 11, 9, 10, 100),
    bar("2026-01-02", 11, 13, 10, 12, 100),
    bar("2026-01-03", 12, 14, 11, 13, 100),
  ];

  assert.deepEqual(calculateAtr(bars, 2), { status: "ready", value: 2.75 });
  assert.deepEqual(calculateAtr(bars.slice(0, 2), 2), {
    status: "insufficient",
  });
});

test("support and resistance use the requested recent window", () => {
  const bars = [
    bar("2026-01-01", 10, 11, 9, 10, 100),
    bar("2026-01-02", 11, 13, 10, 12, 100),
    bar("2026-01-03", 12, 14, 11, 13, 100),
  ];

  assert.deepEqual(calculateSupportResistance(bars, 3), {
    support: { status: "ready", value: 9 },
    resistance: { status: "ready", value: 14 },
  });
  assert.deepEqual(calculateSupportResistance(bars.slice(0, 2), 3), {
    support: { status: "insufficient" },
    resistance: { status: "insufficient" },
  });
});

test("builds one snapshot without producing non-finite values", () => {
  const bars = Array.from({ length: 64 }, (_, index) =>
    bar(
      `2026-02-${String(index + 1).padStart(2, "0")}`,
      100 + index,
      102 + index,
      99 + index,
      101 + index,
      1_000 + index * 10,
    ),
  );
  const snapshot = buildTechnicalSnapshot(bars);

  assert.equal(snapshot.ema9.status, "ready");
  assert.equal(snapshot.ema50.status, "ready");
  assert.equal(snapshot.rsi.status, "ready");
  assert.equal(snapshot.macd.status, "ready");
  assert.equal(snapshot.support.status, "ready");
  assert.equal(snapshot.resistance.status, "ready");
});
