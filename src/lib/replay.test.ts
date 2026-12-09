import assert from "node:assert/strict";
import test from "node:test";

import type { OhlcvBar } from "../types/market.ts";
import { replayStrategy } from "./replay.ts";

const bars: OhlcvBar[] = Array.from({ length: 6 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
  open: 100 + index, high: 101 + index, low: 99 + index,
  close: 100.5 + index, volume: 1000 + index,
}));

test("replay exposes only the prefix available at each historical moment", () => {
  const seenLengths: number[] = [];
  const points = replayStrategy(bars, 3, (available, index) => {
    seenLengths.push(available.length);
    assert.equal(index, available.length - 1);
    assert.equal(available.at(-1)?.date, bars[index].date);
    assert.ok(!available.some((item) => Date.parse(item.date) > Date.parse(bars[index].date)));
    return available.at(-1)!.close;
  });
  assert.deepEqual(seenLengths, [3, 4, 5, 6]);
  assert.deepEqual(points.map((item) => item.evaluatedAt), bars.slice(2).map((item) => item.date));
});

test("replay skips null evaluations and does not mutate source bars", () => {
  const original = structuredClone(bars);
  const points = replayStrategy(bars, 2, (available, index) => {
    assert.ok(Object.isFrozen(available));
    assert.ok(Object.isFrozen(available[0]));
    return index % 2 ? { close: available.at(-1)!.close } : null;
  });
  assert.deepEqual(bars, original);
  assert.deepEqual(points.map((item) => item.index), [1, 3, 5]);
});

test("replay rejects invalid warmup and non-increasing timestamps", () => {
  assert.throws(() => replayStrategy(bars, 0, () => null), RangeError);
  assert.throws(() => replayStrategy([bars[1], bars[0]], 1, () => null), RangeError);
});
