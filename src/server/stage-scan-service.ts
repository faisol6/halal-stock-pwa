import { evaluateStageCandidate, rankCandidates, type StageScanRow } from "../lib/stage-scan.ts";
import { resolveHalal } from "../lib/halal-resolution.ts";
import type { HalalReview } from "../types/portfolio.ts";
import { liveTerminalService } from "./terminal-service.ts";
import { listDiscoveryUniverse } from "./personal-data-services.ts";

export type ScanHalal = "PASS" | "FAIL" | "REVIEW_REQUIRED" | "UNKNOWN";
export type StageScanEntry = StageScanRow & { halal: ScanHalal | null };

const MAX_UNIVERSE = 1500;
const MAX_BATCH = 8;
const real = (status: string) => ["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"].includes(status);

export async function loadStageScanUniverse(priorityTickers: string[] = []): Promise<string[]> {
  const discovered = await listDiscoveryUniverse().catch(() => [] as string[]);
  return [...new Set([...priorityTickers, ...discovered])].slice(0, MAX_UNIVERSE);
}

async function scanOne(ticker: string, review: HalalReview | null, now: Date): Promise<StageScanEntry> {
  try {
    const history = await liveTerminalService.getHistory(ticker, "1d", "2y");
    const bars = history.data && real(history.meta.status) ? history.data : [];
    const row = evaluateStageCandidate(ticker, bars, now);
    if (row.status !== "CANDIDATE") return { ...row, halal: null };
    const sec = await liveTerminalService.getFundamentals(ticker).catch(() => null);
    const check = resolveHalal({ ticker, sec: sec?.data ?? null, secMeta: sec?.meta ?? null, review, now });
    const halal: ScanHalal = check.ready ? "PASS" : check.status === "FAIL" ? "FAIL" : check.status === "REVIEW_REQUIRED" ? "REVIEW_REQUIRED" : "UNKNOWN";
    return { ...row, halal };
  } catch {
    return { ticker, status: "INSUFFICIENT", price: null, dollarVolume20d: null, stage: null, zone: null, lastDate: null, checkedAt: now.toISOString(), note: "ดึงราคาไม่สำเร็จ", halal: null };
  }
}

export async function evaluateStageScanBatch(
  tickersInput: string[],
  reviews: Record<string, HalalReview | undefined> = {},
  now = new Date(),
): Promise<StageScanEntry[]> {
  const batch = [...new Set(tickersInput)].slice(0, MAX_BATCH);
  const results = new Array<StageScanEntry>(batch.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, batch.length) }, async () => {
      while (cursor < batch.length) {
        const index = cursor++;
        const ticker = batch[index]!;
        results[index] = await scanOne(ticker, reviews[ticker] ?? null, now);
      }
    }),
  );
  return results;
}

export { rankCandidates };
