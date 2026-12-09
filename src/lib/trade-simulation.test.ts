import assert from "node:assert/strict";
import test from "node:test";
import { simulateTrades, summarizeStrategies } from "./trade-simulation.ts";
import type { OhlcvBar } from "../types/market.ts";

function daily(closes: number[]) {
  const bars: OhlcvBar[] = [];
  closes.forEach((close, week) => {
    for (let day = 0; day < 5; day++) {
      const c = close * (1 + [0, -0.02, 0.01, -0.01, 0][day]);
      bars.push({ date: new Date(Date.UTC(2025, 0, 6 + week * 7 + day, 14, 30)).toISOString(), open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1_000_000 });
    }
  });
  return bars;
}

test("a rise then a collapse: trades open in Stage 2, close on the stop or the 30-week line, and never overlap", () => {
  const up = Array.from({ length: 60 }, (_, i) => 50 + i * 1.2 - (i % 6 === 5 ? 4 : 0));
  const down = Array.from({ length: 20 }, (_, i) => 120 - i * 5);
  const trades = simulateTrades("TEST", daily([...up, ...down]));
  assert.ok(trades.length > 0);
  for (const t of trades) {
    assert.ok(t.entry > t.stop, "stop sits below entry");
    assert.ok(["STOP", "BELOW_MA30", "MAX_HOLD", "END_OF_DATA"].includes(t.reason));
    if (t.reason === "STOP") assert.ok(t.exit <= t.stop + 1e-9);
  }
  for (const strategy of ["ZONE_TIGHT", "ZONE_WIDE", "ANY_STAGE2"] as const) {
    const list = trades.filter((t) => t.strategy === strategy);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].entryDate > list[i - 1].exitDate, `${strategy} positions do not overlap`);
  }
  const summary = summarizeStrategies(trades);
  assert.ok(summary.every((s) => s.trades > 0 && s.winRatePct >= 0 && s.winRatePct <= 100));
});

test("a stock that only falls is never bought", () => {
  assert.deepEqual(simulateTrades("DOWN", daily(Array.from({ length: 70 }, (_, i) => 200 - i * 2))), []);
});
