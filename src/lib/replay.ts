import type { OhlcvBar } from "../types/market.ts";

export interface ReplayPoint<T> {
  index: number;
  evaluatedAt: string;
  result: T;
}

export type ReplayEvaluator<T> = (
  availableBars: readonly Readonly<OhlcvBar>[],
  index: number,
) => T | null;

export function replayStrategy<T>(
  bars: readonly OhlcvBar[],
  warmupBars: number,
  evaluate: ReplayEvaluator<T>,
): ReplayPoint<T>[] {
  if (!Number.isInteger(warmupBars) || warmupBars < 1) {
    throw new RangeError("Replay warmup must be a positive whole number");
  }
  for (let index = 0; index < bars.length; index += 1) {
    const timestamp = Date.parse(bars[index].date);
    if (!Number.isFinite(timestamp) || (index > 0 && timestamp <= Date.parse(bars[index - 1].date))) {
      throw new RangeError("Replay bars must have valid, strictly increasing timestamps");
    }
  }

  const snapshots = bars.map((bar) => Object.freeze({ ...bar }));
  const points: ReplayPoint<T>[] = [];
  for (let index = warmupBars - 1; index < snapshots.length; index += 1) {
    const available = Object.freeze(snapshots.slice(0, index + 1));
    const result = evaluate(available, index);
    if (result !== null) points.push({ index, evaluatedAt: snapshots[index].date, result });
  }
  return points;
}
