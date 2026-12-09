import { HALAL_LIMITS } from "./halal-thresholds.ts";
import type { HalalReview } from "../types/portfolio.ts";
import type { PreTradeRecord } from "../types/pre-trade.ts";

export interface PwaPlannerSettings {
  capitalThb: number | null;
  usdThbRate: number;
  riskPercent: number;
}

export interface PwaLocalData {
  version: 1;
  watchlist: string[];
  halalReviews: HalalReview[];
  settings: PwaPlannerSettings;
  checklists: PreTradeRecord[];
  updatedAt: string;
}

export const PWA_STORAGE_KEY = "halal-stock-pwa:data:v1";
export const PWA_DATA_EVENT = "halal-stock-pwa:data-change";
export const MAX_WATCHLIST = 100;
const MAX_CHECKLISTS = 200;
const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

function normalizeTicker(value: string): string {
  const ticker = value.trim().toUpperCase();
  if (!TICKER_PATTERN.test(ticker)) throw new RangeError("ชื่อหุ้นไม่ถูกต้อง");
  return ticker;
}

export function emptyPwaData(now = new Date()): PwaLocalData {
  return {
    version: 1,
    watchlist: [],
    halalReviews: [],
    settings: { capitalThb: 30_000, usdThbRate: 34, riskPercent: 1 },
    checklists: [],
    updatedAt: now.toISOString(),
  };
}

export function parsePwaData(raw: unknown, now = new Date()): PwaLocalData {
  const fallback = emptyPwaData(now);
  if (typeof raw !== "object" || raw === null) return fallback;
  const obj = raw as Record<string, unknown>;
  const watchlist = Array.isArray(obj.watchlist)
    ? [...new Set(obj.watchlist.filter((item): item is string => typeof item === "string" && TICKER_PATTERN.test(item.trim().toUpperCase())).map((item) => item.trim().toUpperCase()))].slice(0, MAX_WATCHLIST)
    : [];
  const halalReviews = Array.isArray(obj.halalReviews)
    ? obj.halalReviews.filter((item): item is HalalReview =>
        typeof item === "object" && item !== null &&
        typeof (item as HalalReview).ticker === "string" &&
        TICKER_PATTERN.test((item as HalalReview).ticker) &&
        ((item as HalalReview).verdict === "PASS" || (item as HalalReview).verdict === "FAIL") &&
        typeof (item as HalalReview).source === "string" &&
        typeof (item as HalalReview).reviewedAt === "string",
      )
    : [];
  const rawSettings = (typeof obj.settings === "object" && obj.settings !== null ? obj.settings : {}) as Record<string, unknown>;
  const capitalThb = typeof rawSettings.capitalThb === "number" && Number.isFinite(rawSettings.capitalThb) && rawSettings.capitalThb > 0 ? rawSettings.capitalThb : fallback.settings.capitalThb;
  const usdThbRate = typeof rawSettings.usdThbRate === "number" && Number.isFinite(rawSettings.usdThbRate) && rawSettings.usdThbRate > 1 && rawSettings.usdThbRate < 1000 ? rawSettings.usdThbRate : fallback.settings.usdThbRate;
  const riskPercent = typeof rawSettings.riskPercent === "number" && [0.5, 1, 2].includes(rawSettings.riskPercent) ? rawSettings.riskPercent : fallback.settings.riskPercent;
  const checklists = Array.isArray(obj.checklists)
    ? obj.checklists.filter((item): item is PreTradeRecord => typeof item === "object" && item !== null && typeof (item as PreTradeRecord).id === "string" && typeof (item as PreTradeRecord).symbol === "string").slice(0, MAX_CHECKLISTS)
    : [];
  return {
    version: 1,
    watchlist,
    halalReviews,
    settings: { capitalThb, usdThbRate, riskPercent },
    checklists,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : now.toISOString(),
  };
}

export function readPwaData(): PwaLocalData {
  if (typeof window === "undefined") return emptyPwaData();
  try {
    const text = localStorage.getItem(PWA_STORAGE_KEY);
    return text ? parsePwaData(JSON.parse(text)) : emptyPwaData();
  } catch {
    return emptyPwaData();
  }
}

function writePwaData(next: PwaLocalData): PwaLocalData {
  const stamped: PwaLocalData = { ...next, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PWA_STORAGE_KEY, JSON.stringify(stamped));
    } catch {
      /* storage quota or private mode */
    }
    window.dispatchEvent(new CustomEvent(PWA_DATA_EVENT, { detail: stamped }));
  }
  return stamped;
}

export const clientStore = {
  read: readPwaData,

  addWatchlist(tickerInput: string): PwaLocalData {
    const ticker = normalizeTicker(tickerInput);
    const current = readPwaData();
    if (current.watchlist.includes(ticker)) return current;
    if (current.watchlist.length >= MAX_WATCHLIST) throw new RangeError(`Watchlist เก็บได้สูงสุด ${MAX_WATCHLIST} ตัว`);
    return writePwaData({ ...current, watchlist: [...current.watchlist, ticker] });
  },

  removeWatchlist(tickerInput: string): PwaLocalData {
    const ticker = normalizeTicker(tickerInput);
    const current = readPwaData();
    return writePwaData({ ...current, watchlist: current.watchlist.filter((item) => item !== ticker) });
  },

  reorderWatchlist(tickers: string[]): PwaLocalData {
    const clean = [...new Set(tickers.map(normalizeTicker))].slice(0, MAX_WATCHLIST);
    const current = readPwaData();
    return writePwaData({ ...current, watchlist: clean });
  },

  saveHalalReview(input: { ticker: string; verdict: "PASS" | "FAIL"; impureIncomePct: number | null; source: string; note?: string; secPeriodAtReview: string | null }): PwaLocalData {
    const ticker = normalizeTicker(input.ticker);
    const source = input.source.trim().slice(0, 300);
    if (source.length < 5) throw new RangeError("ระบุแหล่งที่ใช้ตรวจอย่างน้อย 5 ตัวอักษร (เช่น Zoya, Musaffa หรือ 10-Q)");
    const impure = input.impureIncomePct;
    if (impure !== null && !(Number.isFinite(impure) && impure >= 0 && impure <= 100)) throw new RangeError("% รายได้ที่ไม่ Halal ต้องอยู่ระหว่าง 0–100");
    if (input.verdict === "PASS" && impure === null) throw new RangeError("บันทึกว่า “ผ่าน” ต้องระบุ % รายได้ที่ไม่ Halal (ใส่ 0 ถ้าไม่มี)");
    if (input.verdict === "PASS" && impure !== null && impure > HALAL_LIMITS.impermissibleIncomePct) {
      throw new RangeError(`รายได้ที่ไม่ Halal ${impure}% เกินเกณฑ์ ${HALAL_LIMITS.impermissibleIncomePct}%`);
    }
    const review: HalalReview = {
      ticker,
      verdict: input.verdict,
      impureIncomePct: impure,
      source,
      note: (input.note ?? "").trim().slice(0, 500),
      reviewedAt: new Date().toISOString(),
      secPeriodAtReview: input.secPeriodAtReview,
    };
    const current = readPwaData();
    return writePwaData({
      ...current,
      halalReviews: [...current.halalReviews.filter((item) => item.ticker !== ticker), review],
    });
  },

  removeHalalReview(tickerInput: string): PwaLocalData {
    const ticker = normalizeTicker(tickerInput);
    const current = readPwaData();
    return writePwaData({
      ...current,
      halalReviews: current.halalReviews.filter((item) => item.ticker !== ticker),
    });
  },

  saveSettings(settings: Partial<PwaPlannerSettings>): PwaLocalData {
    const current = readPwaData();
    return writePwaData({
      ...current,
      settings: { ...current.settings, ...settings },
    });
  },

  addChecklist(record: PreTradeRecord): PwaLocalData {
    const current = readPwaData();
    return writePwaData({
      ...current,
      checklists: [record, ...current.checklists].slice(0, MAX_CHECKLISTS),
    });
  },

  exportJson(): string {
    return JSON.stringify(readPwaData(), null, 2);
  },

  importJson(rawJson: string): PwaLocalData {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new RangeError("ไฟล์นี้อ่านไม่ได้ (ไม่ใช่ JSON)");
    }
    if (typeof parsed !== "object" || parsed === null) throw new RangeError("รูปแบบไฟล์สำรองไม่ถูกต้อง");
    const obj = parsed as Record<string, unknown>;
    // Also support importing Watchlist + Halal reviews exported from the desktop Halal Stock Terminal backup!
    if (obj.files && typeof obj.files === "object") {
      const files = obj.files as Record<string, unknown>;
      const deskWatchlist = (files.watchlist as { tickers?: unknown } | undefined)?.tickers;
      const deskPortfolio = files.portfolio as { halalReviews?: unknown; settings?: unknown } | undefined;
      const converted = parsePwaData({
        version: 1,
        watchlist: deskWatchlist,
        halalReviews: deskPortfolio?.halalReviews,
        settings: deskPortfolio?.settings,
        checklists: files.checklists,
      });
      return writePwaData(converted);
    }
    return writePwaData(parsePwaData(parsed));
  },
};

/** Compact base64-safe URL query serialization for sending one ticker's local Halal review to /api/live/levels. */
export function encodeManualHalalParam(review: HalalReview | null): string | null {
  if (!review) return null;
  return JSON.stringify({
    v: review.verdict,
    i: review.impureIncomePct,
    s: review.source.slice(0, 120),
    r: review.reviewedAt,
    p: review.secPeriodAtReview,
  });
}

export function decodeManualHalalParam(ticker: string, raw: string | null): HalalReview | null {
  if (!raw || raw.length > 600) return null;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (obj.v !== "PASS" && obj.v !== "FAIL") return null;
    const impure = obj.i === null || obj.i === undefined ? null : Number(obj.i);
    if (impure !== null && !(Number.isFinite(impure) && impure >= 0 && impure <= 100)) return null;
    if (typeof obj.s !== "string" || typeof obj.r !== "string" || !Number.isFinite(Date.parse(obj.r))) return null;
    return {
      ticker,
      verdict: obj.v,
      impureIncomePct: impure,
      source: obj.s.slice(0, 120),
      note: "",
      reviewedAt: obj.r,
      secPeriodAtReview: typeof obj.p === "string" ? obj.p.slice(0, 80) : null,
    };
  } catch {
    return null;
  }
}
