import path from "node:path";
import { companyExclusion, type CompanyExclusion } from "../../lib/company-exclusions.ts";
import { evaluateEventEvidence } from "../../lib/event-watch/event-ranking.ts";
import { buildShortlistCard } from "../../lib/event-watch/daily-weekly.ts";
import type { EventCard, EventEvidence } from "../../types/event-watch.ts";
import type { UniverseSecurity } from "../../types/universe.ts";
import { loadResearchHistory } from "./research-history.ts";
import { universeService, marketNewsService } from "../personal-data-services.ts";
import { liveTerminalService } from "../terminal-service.ts";
import { loadServerConfig } from "../config.ts";
import { SecProvider } from "../providers/sec/sec-provider.ts";
import { ProviderHttpClient } from "../providers/http-client.ts";
import { FileCacheStore } from "../cache/file-cache-store.ts";
import { OfficialEventProvider } from "./event-providers.ts";
import { SafeDocumentClient } from "./safe-document-client.ts";
import { FileEventStore } from "./file-event-store.ts";
import { EventWatchService } from "./event-watch-service.ts";
import type { DataEnvelope } from "../../types/data-source.ts";

const config = loadServerConfig();
const sec = new SecProvider(new ProviderHttpClient({ timeoutMs: 5000, retryCount: 0 }), config.secUserAgent);
const provider = new OfficialEventProvider({
  store: new FileCacheStore(config.cacheDirectory),
  getSubmissions: (cik) => sec.getSubmissions(cik),
  documentClient: new SafeDocumentClient(),
  userAgent: config.secUserAgent,
});

function missing<T>(): DataEnvelope<T> {
  return {
    data: null,
    meta: {
      provider: "unavailable",
      sourceLabel: "Provider unavailable",
      marketTime: null,
      fetchedAt: new Date().toISOString(),
      cacheAgeMs: 0,
      isDelayed: true,
      status: "UNAVAILABLE",
      warning: null,
      errorReason: "Provider unavailable or request timed out",
    },
  };
}

async function bounded<T>(task: Promise<DataEnvelope<T>>, signal: AbortSignal): Promise<DataEnvelope<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: () => void = () => {};
  try {
    return await Promise.race([
      task.catch(() => missing<T>()),
      new Promise<DataEnvelope<T>>((resolve) => {
        onAbort = () => resolve(missing<T>());
        signal.addEventListener("abort", onAbort, { once: true });
        timer = setTimeout(onAbort, 18_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

async function loadCompanyEvidence(company: UniverseSecurity, signal: AbortSignal): Promise<EventEvidence> {
  const [events, quote, history, news] = await Promise.all([
    provider.load(company, false, signal).catch(() => ({
      events: [],
      meta: missing().meta,
      documentsChecked: 0,
      errors: ["Official documents unavailable"],
      coverageLimited: true,
    })),
    bounded(liveTerminalService.getQuote(company.ticker), signal),
    bounded(loadResearchHistory(company.ticker, (ticker, interval, range) => liveTerminalService.getHistory(ticker, interval, range)), signal),
    bounded(liveTerminalService.listCatalysts(company.ticker), signal),
  ]);
  return {
    ticker: company.ticker,
    events,
    quote,
    history,
    halal: {
      data: null,
      meta: { ...missing().meta, provider: "local", sourceLabel: "Manual Halal screening", errorReason: null },
    },
    news,
    evaluatedAt: new Date().toISOString(),
  };
}

export interface CompactEventRecord {
  ticker: string;
  card: EventCard | null;
  daily: EventCard | null;
  weekly: EventCard | null;
  documentsChecked: number;
  errors: string[];
  exclusion: CompanyExclusion | null;
  evaluatedAt: string;
}

export async function listEventWatchUniverse(): Promise<UniverseSecurity[]> {
  const [catalogResult, newsResult] = await Promise.all([
    universeService.catalog(),
    marketNewsService.load().catch(() => null),
  ]);
  const catalog = catalogResult.data ?? [];
  if (!catalog.length) throw new Error("Company catalog unavailable");
  const priority = newsResult && ["LIVE", "DELAYED", "FRESH_CACHE"].includes(newsResult.meta.status)
    ? [...new Set((newsResult.data ?? []).flatMap((n) => n.tickers))]
    : [];
  const prioritySet = new Set(priority);
  return catalog
    .filter((c) => c.eligibility !== "EXCLUDED" && !companyExclusion(c.ticker, c.cik))
    .sort((a, b) =>
      Number(prioritySet.has(b.ticker)) - Number(prioritySet.has(a.ticker)) ||
      (prioritySet.has(a.ticker) && prioritySet.has(b.ticker) ? priority.indexOf(a.ticker) - priority.indexOf(b.ticker) : a.ticker.localeCompare(b.ticker)),
    );
}

/** Evaluates a small batch (up to 5 companies) statelessly and returns compact cards for client-side storage. */
export async function evaluateEventWatchBatch(companies: UniverseSecurity[]): Promise<{
  items: CompactEventRecord[];
  failures: Record<string, string>;
  evaluatedAt: string;
}> {
  const batch = companies.slice(0, 5);
  const now = new Date();
  const items: CompactEventRecord[] = [];
  const failures: Record<string, string> = {};

  await Promise.all(
    batch.map(async (company) => {
      const staticExcl = companyExclusion(company.ticker, company.cik);
      if (staticExcl) {
        items.push({
          ticker: company.ticker,
          card: null,
          daily: null,
          weekly: null,
          documentsChecked: 0,
          errors: [],
          exclusion: staticExcl,
          evaluatedAt: now.toISOString(),
        });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22_000);
      try {
        const evidence = await loadCompanyEvidence(company, controller.signal);
        const exclusion = companyExclusion(company.ticker, company.cik, evidence.events.companyExclusion);
        const card = evaluateEventEvidence(evidence, now);
        const daily = exclusion ? null : buildShortlistCard(evidence, card, "DAILY", now);
        const weekly = exclusion ? null : buildShortlistCard(evidence, card, "WEEKLY", now);
        const errors = exclusion
          ? []
          : [
              ...evidence.events.errors,
              ...[evidence.quote, evidence.history, evidence.news].flatMap((v) =>
                !v.data || ["UNAVAILABLE", "CONFIGURATION_REQUIRED", "MOCK_FALLBACK", "STALE_CACHE"].includes(v.meta.status)
                  ? [v.meta.errorReason ?? v.meta.status]
                  : [],
              ),
            ];
        if (errors.length) failures[company.ticker] = [...new Set(errors)].join(" · ").slice(0, 320);
        items.push({
          ticker: company.ticker,
          card,
          daily,
          weekly,
          documentsChecked: evidence.events.documentsChecked,
          errors,
          exclusion,
          evaluatedAt: now.toISOString(),
        });
      } catch {
        failures[company.ticker] = "ดึงข้อมูลบางส่วนไม่ได้หรือเกินเวลา กดลองตัวที่ล้มเหลวใหม่";
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
    }),
  );

  return { items, failures, evaluatedAt: now.toISOString() };
}

export const eventWatchService = new EventWatchService({
  store: new FileEventStore(path.resolve(config.discoveryDirectory)),
  listUniverse: listEventWatchUniverse,
  priorityTickers: async () => {
    const result = await marketNewsService.load();
    return ["LIVE", "DELAYED", "FRESH_CACHE"].includes(result.meta.status)
      ? [...new Set((result.data ?? []).flatMap((n) => n.tickers))]
      : [];
  },
  loadEvidence: loadCompanyEvidence,
});
