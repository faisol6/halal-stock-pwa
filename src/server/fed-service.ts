import { buildFedOutlook, fedReactionStats, parseFomcCalendar, parseFomcStatement, type FedDecision, type FedOutlook, type FomcMeeting, type ReactionStats } from "../lib/fed.ts";
import { loadWithCache } from "./cache/load-with-cache.ts";
import { FileCacheStore } from "./cache/file-cache-store.ts";
import { loadServerConfig } from "./config.ts";
import { SafeDocumentClient } from "./event-watch/safe-document-client.ts";
import { liveTerminalService } from "./terminal-service.ts";
import type { DataSourceMeta } from "../types/data-source.ts";

export const FED_CALENDAR_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const HOST = new Set(["www.federalreserve.gov"]);
const HISTORY_FROM = "2024-01-01";

export interface FedResponse {
  outlook: FedOutlook | null;
  stats: ReactionStats[];
  meta: DataSourceMeta;
  missingStatements: string[];
  sources: { calendar: string; lastStatement: string | null };
}

const isMeetings = (v: unknown): v is FomcMeeting[] => Array.isArray(v) && v.every((m) => typeof m?.start === "string" && typeof m?.end === "string");
const isDecision = (v: unknown): v is FedDecision => typeof v === "object" && v !== null && typeof (v as FedDecision).date === "string" && typeof (v as FedDecision).lower === "number";

const store = new FileCacheStore(loadServerConfig().cacheDirectory);
const documents = new SafeDocumentClient();
const now = () => new Date();
const read = async (url: string) => (await documents.read(new URL(url), { allowedHosts: HOST })).text;
const payload = <T,>(data: T, sourceLabel: string) => ({ data, provider: "Federal Reserve", sourceLabel, marketTime: null, fetchedAt: now().toISOString(), isDelayed: false, warning: null });

async function loadOutlook(): Promise<{ outlook: FedOutlook | null; meta: DataSourceMeta; missing: string[] }> {
  // Official calendar: no mock fallback — an invented meeting date is worse than "unavailable".
  const calendar = await loadWithCache({ cacheKey: "fed:calendar:v1", store, ttlMs: 12 * 3_600_000, validate: isMeetings, now,
    fetchLive: async () => { const meetings = parseFomcCalendar(await read(FED_CALENDAR_URL)); if (!meetings.length) throw new Error("FOMC calendar layout not recognized"); return payload(meetings, "FOMC meeting calendar (federalreserve.gov)"); } });
  const meetings = calendar.data ?? [];
  const today = now().toISOString().slice(0, 10);
  const decisions: FedDecision[] = [], missing: string[] = [];
  // Issued statements never change, so each is cached for 30 days and fetched one at a time.
  for (const meeting of meetings.filter((m) => m.statementId && m.end >= HISTORY_FROM && m.end <= today)) {
    const id = meeting.statementId!;
    const result = await loadWithCache({ cacheKey: `fed:statement:v1:${id}`, store, ttlMs: 30 * 86_400_000, validate: isDecision, now,
      fetchLive: async () => { const parsed = parseFomcStatement(await read(`https://www.federalreserve.gov/newsevents/pressreleases/${id}.htm`), id); if (!parsed) throw new Error("Statement rate sentence not recognized"); return payload(parsed, "FOMC statement (federalreserve.gov)"); } }).catch(() => null);
    if (result?.data) decisions.push(result.data); else missing.push(meeting.end);
  }
  const outlook = meetings.length || decisions.length ? buildFedOutlook(meetings, decisions, now()) : null;
  const meta: DataSourceMeta = { ...calendar.meta, warning: missing.length ? `อ่านแถลงการณ์ไม่ได้ ${missing.length} ครั้ง (${missing.join(", ")})` : calendar.meta.warning };
  return { outlook, meta, missing };
}

let inFlight: Promise<Awaited<ReturnType<typeof loadOutlook>>> | null = null;
/** Calendar + decisions, shared by concurrent callers (the zone checklist calls this for every stock). */
export function getFedOutlook() {
  inFlight ??= loadOutlook().finally(() => { inFlight = null; });
  return inFlight;
}
/** Indirection so callers (and tests) can replace the Fed source without network access. */
export const fedService = { getFedOutlook: () => getFedOutlook() };

export async function loadFed(): Promise<FedResponse> {
  const [{ outlook, meta, missing }, spy, qqq] = await Promise.all([
    fedService.getFedOutlook(),
    liveTerminalService.getHistory("SPY", "1d", "2y").catch(() => null),
    liveTerminalService.getHistory("QQQ", "1d", "2y").catch(() => null),
  ]);
  const real = (m?: DataSourceMeta) => Boolean(m && ["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"].includes(m.status) && !/mock/i.test(m.provider));
  const stats = outlook ? [["SPY", spy], ["QQQ", qqq]].flatMap(([symbol, history]) => {
    const h = history as Awaited<ReturnType<typeof liveTerminalService.getHistory>> | null;
    const s = h?.data && real(h.meta) ? fedReactionStats(symbol as string, h.data, outlook.decisions) : null;
    return s ? [s] : [];
  }) : [];
  return { outlook, stats, meta, missingStatements: missing, sources: { calendar: FED_CALENDAR_URL, lastStatement: outlook?.last?.url ?? null } };
}
