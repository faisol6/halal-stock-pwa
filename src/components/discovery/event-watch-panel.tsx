"use client";
import { useMemo, useRef, useState } from "react";
import { companyExclusion, type CompanyExclusion } from "../../lib/company-exclusions";
import { selectEventCards } from "../../lib/event-watch/event-ranking";
import type { CompactEventRecord } from "../../server/event-watch/event-watch-runtime";
import type { TerminalApiClient } from "../../services/http/terminal-api-client";
import type { EventCard, EventView, EventWatchResult, PriceBand } from "../../types/event-watch";
import type { UniverseSecurity } from "../../types/universe";
import { CountryFilterNotice } from "./country-filter-notice";
import { EventResults } from "./event-results";
import { displayEventTime, eventFailureLabel, eventViewDescriptions } from "./event-watch-model";

interface LocalEventScan {
  version: 1;
  runId: string;
  universe: UniverseSecurity[];
  cursor: number;
  items: Record<string, CompactEventRecord>;
  failures: Record<string, string>;
  updatedAt: string;
}

const STORAGE_KEY = "halal-stock-pwa:event-watch:v1";
const BATCH_SIZE = 5;

const views: { value: EventView; label: string }[] = [
  { value: "DAILY", label: "เด่นวันนี้ · 24 ชั่วโมง" },
  { value: "WEEKLY", label: "เด่นสัปดาห์นี้ · 7 วัน" },
  { value: "UPCOMING", label: "รอเหตุการณ์" },
  { value: "EARLY_VOLUME", label: "เริ่มมีแรงซื้อ" },
  { value: "CONFIRMED", label: "ข่าวยืนยันแล้ว" },
  { value: "REVIEW", label: "ต้องตรวจเพิ่ม" },
];
const bands: { value: PriceBand; label: string }[] = [
  { value: "ALL", label: "ทุกระดับราคา" },
  { value: "LT1", label: "ต่ำกว่า $1" },
  { value: "1TO5", label: "$1–ต่ำกว่า $5" },
  { value: "5TO10", label: "$5–ต่ำกว่า $10" },
  { value: "GTE10", label: "ตั้งแต่ $10" },
];

function readSaved(): LocalEventScan | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as LocalEventScan | null;
    return parsed?.version === 1 && Array.isArray(parsed.universe) && typeof parsed.items === "object" ? parsed : null;
  } catch { return null; }
}

function writeSaved(scan: LocalEventScan) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(scan)); } catch { /* quota */ }
}

function buildViewResult(scan: LocalEventScan | null, view: EventView, band: PriceBand, running: boolean): EventWatchResult {
  const now = new Date();
  if (!scan) {
    return {
      progress: { runId: "", state: "IDLE", total: 0, cursor: 0, scanned: 0, eligible: 0, review: 0, failed: 0, updatedAt: now.toISOString(), failures: {} },
      cards: [],
      historicalCards: [],
      coverage: { excludedCompanies: [], companies: 0, officialSources: 0, documents: 0, errors: [] },
    };
  }
  const records = Object.values(scan.items);
  const excludedCompanies: CompanyExclusion[] = [];
  const activeRecords: CompactEventRecord[] = [];
  for (const rec of records) {
    const excl = rec.exclusion ?? companyExclusion(rec.ticker);
    if (excl) excludedCompanies.push(excl);
    else if (rec.card) activeRecords.push(rec);
  }
  const allCards = activeRecords.map((r) => r.card!).filter((c): c is EventCard => Boolean(c));
  const current = allCards.filter((c) => !c.historical);
  const historicalCards = selectEventCards(allCards.filter((c) => c.historical).map((c) => ({ ...c, views: ["REVIEW" as const] })), "REVIEW", band, now);
  const candidates = view === "DAILY"
    ? activeRecords.map((r) => r.daily).filter((c): c is EventCard => Boolean(c))
    : view === "WEEKLY"
      ? activeRecords.map((r) => r.weekly).filter((c): c is EventCard => Boolean(c))
      : current;
  const cards = selectEventCards(candidates, view, band, now);
  const failures = Object.fromEntries(Object.entries(scan.failures).filter(([t]) => !companyExclusion(t)));
  const state = running ? "RUNNING" : scan.cursor >= scan.universe.length && scan.universe.length > 0 ? "COMPLETED" : scan.cursor > 0 ? "PAUSED" : "IDLE";

  return {
    progress: {
      runId: scan.runId,
      state,
      total: scan.universe.length,
      cursor: scan.cursor,
      scanned: records.length,
      eligible: current.filter((c) => c.views.some((v) => v !== "REVIEW")).length,
      review: allCards.filter((c) => c.views.includes("REVIEW")).length,
      failed: Object.keys(failures).length,
      updatedAt: scan.updatedAt,
      failures,
    },
    cards,
    historicalCards,
    coverage: {
      excludedCompanies,
      companies: records.length,
      officialSources: activeRecords.filter((r) => r.documentsChecked > 0).length,
      documents: activeRecords.reduce((n, r) => n + r.documentsChecked, 0),
      errors: [...new Set([...Object.values(failures), ...activeRecords.flatMap((r) => r.errors)])],
    },
  };
}

export function EventWatchPanel({ onSelect, onAdd }: { client?: TerminalApiClient; onSelect: (ticker: string) => void; onAdd: (ticker: string) => void | Promise<void> }) {
  const [view, setView] = useState<EventView>("DAILY");
  const [band, setBand] = useState<PriceBand>("ALL");
  const [scan, setScan] = useState<LocalEventScan | null>(() => readSaved());
  const [busy, setBusy] = useState(false);
  const [autoLeft, setAutoLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);

  const result = useMemo(() => buildViewResult(scan, view, band, busy || autoLeft > 0), [scan, view, band, busy, autoLeft]);
  const progress = result.progress;
  const scanning = busy || autoLeft > 0;

  const ensureUniverse = async (fresh: boolean): Promise<LocalEventScan> => {
    if (!fresh && scan && scan.universe.length) return scan;
    const res = await fetch("/api/live/discovery/events");
    const body = (await res.json()) as { universe?: UniverseSecurity[]; generatedAt?: string; message?: string };
    if (!res.ok || !body.universe?.length) throw new Error(body.message ?? "โหลดรายชื่อบริษัทไม่สำเร็จ");
    const next: LocalEventScan = {
      version: 1,
      runId: String(Date.now()),
      universe: body.universe,
      cursor: 0,
      items: {},
      failures: {},
      updatedAt: body.generatedAt ?? new Date().toISOString(),
    };
    writeSaved(next);
    setScan(next);
    return next;
  };

  const runBatches = async (batches: number, mode: "next" | "fresh" | "retry") => {
    if (scanning) return;
    stopRef.current = false;
    setBusy(true);
    setError(null);
    try {
      let current = await ensureUniverse(mode === "fresh");
      const companyMap = new Map(current.universe.map((c) => [c.ticker, c]));

      for (let i = 0; i < batches; i++) {
        if (stopRef.current) break;
        setAutoLeft(batches > 1 ? batches - i : 0);
        const batch = mode === "retry"
          ? Object.keys(current.failures).map((t) => companyMap.get(t)).filter((c): c is UniverseSecurity => Boolean(c)).slice(0, BATCH_SIZE)
          : current.universe.slice(current.cursor, current.cursor + BATCH_SIZE);
        if (!batch.length) break;

        const res = await fetch("/api/live/discovery/events/run", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ companies: batch }),
        });
        const body = (await res.json()) as { items?: CompactEventRecord[]; failures?: Record<string, string>; evaluatedAt?: string; message?: string };
        if (!res.ok || !body.items) throw new Error(body.message ?? "สแกนชุดนี้ไม่สำเร็จ");

        const nextItems = { ...current.items };
        const nextFailures = { ...current.failures };
        for (const company of batch) delete nextFailures[company.ticker];
        for (const item of body.items) nextItems[item.ticker] = item;
        Object.assign(nextFailures, body.failures ?? {});

        current = {
          ...current,
          cursor: mode === "retry" ? current.cursor : Math.min(current.universe.length, current.cursor + batch.length),
          items: nextItems,
          failures: nextFailures,
          updatedAt: body.evaluatedAt ?? new Date().toISOString(),
        };
        writeSaved(current);
        setScan(current);
        if (mode === "retry") break;
        if (i + 1 < batches && !stopRef.current) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "สแกนไม่สำเร็จ ผลเดิมยังอยู่");
    } finally {
      setBusy(false);
      setAutoLeft(0);
    }
  };

  const pause = () => { stopRef.current = true; };
  const failureGroups = Object.entries(progress.failures).reduce<Record<string, string[]>>((groups, [ticker, message]) => {
    const label = eventFailureLabel(message);
    (groups[label] ??= []).push(ticker);
    return groups;
  }, {});

  return <div>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-base font-bold text-emerald-200">หุ้นเด่น · Daily &amp; Weekly</h3>
        <p className="mt-1 text-xs tracking-wide text-sky-200/80">Market Event Watch · หุ้นที่มีเหตุให้ติดตาม</p>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">ข่าว + โครงสร้างราคา + แรงซื้อ · คัดนอก Watchlist สูงสุด 20 ตัวต่อแท็บรายวัน/สัปดาห์ พร้อมโซนเฝ้าเข้าให้ศึกษาก่อนตัดสินใจ</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">ใช้ข้อมูลปิดวัน ไม่ใช่ราคาสด · ผลเก็บในอุปกรณ์ของคุณ · ตรวจ Halal ด้วยตนเอง</p>
      </div>
      <select aria-label="ช่วงราคาหุ้น" disabled={scanning} value={band} onChange={(e) => setBand(e.target.value as PriceBand)} className="rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs">
        {bands.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
      </select>
    </div>

    <div className="mt-4 grid gap-2 sm:grid-cols-3">
      {views.filter((v) => ["DAILY", "WEEKLY", "REVIEW"].includes(v.value)).map((v) => (
        <button key={v.value} type="button" disabled={scanning} aria-pressed={view === v.value} onClick={() => setView(v.value)} className={`rounded-xl border p-3.5 text-left text-sm font-semibold transition-colors disabled:opacity-50 ${view === v.value ? "border-emerald-300/50 bg-emerald-300/10 text-emerald-100" : "border-white/10 text-slate-300 hover:bg-white/5"}`}>
          {v.label}
          <span className="mt-1 block text-xs font-normal text-slate-400">{v.value === "REVIEW" ? "ข้อมูลยังไม่ครบ ไม่ใช่หุ้นเด่น" : v.value === "DAILY" ? "ข่าวใหม่ที่ควรศึกษา พร้อมโซนรายวัน" : "ข่าวและกำหนดการที่ควรติดตาม พร้อมโซนรายวัน"}</span>
        </button>
      ))}
    </div>

    <CountryFilterNotice exclusions={result.coverage.excludedCompanies} />

    <details className="mt-4 text-xs text-slate-400">
      <summary className="cursor-pointer">ตัวกรองเพิ่มเติม · รอเหตุการณ์ / แรงซื้อ / ข่าวยืนยัน</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        {views.filter((v) => !["DAILY", "WEEKLY", "REVIEW"].includes(v.value)).map((v) => (
          <button key={v.value} type="button" disabled={scanning} aria-pressed={view === v.value} onClick={() => setView(v.value)} className={`rounded-full border px-3 py-2 text-xs ${view === v.value ? "border-emerald-300/50 bg-emerald-300/10 text-emerald-200" : "border-white/10 text-slate-400"}`}>{v.label}</button>
        ))}
      </div>
    </details>

    <p className="mt-3 rounded-xl bg-sky-300/5 p-3.5 text-sm leading-6 text-slate-300">{eventViewDescriptions[view]}</p>

    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 text-xs leading-6 text-slate-300">
        <p>ตรวจไปแล้ว <strong className="text-white">{progress.cursor.toLocaleString()}</strong> จาก {progress.total.toLocaleString()} บริษัท ({progress.total ? (progress.cursor / progress.total * 100).toFixed(1) : "0"}%) · เจอในหมวดนี้ {result.cards.length} · ต้องตรวจเพิ่ม {progress.review} · ดึงไม่ได้ {progress.failed}</p>
        <div className="mt-1 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/10"><div className="h-full bg-emerald-300" style={{ width: `${progress.total ? Math.min(100, progress.cursor / progress.total * 100) : 0}%` }} /></div>
        <p className="text-[10px] text-slate-500">อัปเดต {displayEventTime(scan?.updatedAt ?? null)} · ตรวจหุ้นที่มีข่าวก่อน</p>
        <p className="text-xs text-slate-400">{autoLeft ? `กำลังสแกนต่อเนื่อง · เหลืออีก ${autoLeft} ชุด` : busy ? "กำลังตรวจชุดนี้ (5 บริษัท)…" : "กดค้นครั้งละ 5 ตัว หรือสแกนต่อเนื่อง ~50 ตัว"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {scanning ? (
          <button type="button" onClick={pause} className="rounded-lg border border-rose-300/40 px-3 py-2 text-xs text-rose-200">หยุดสแกน</button>
        ) : (
          <>
            <button type="button" onClick={() => void runBatches(1, progress.state === "IDLE" || progress.state === "COMPLETED" ? "fresh" : "next")} className="rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-black">
              {progress.state === "IDLE" ? "ค้นหาชุดแรก" : progress.state === "COMPLETED" ? "เริ่มค้นรอบใหม่" : "ค้นหาชุดถัดไป · 5 ตัว"}
            </button>
            <button type="button" onClick={() => void runBatches(10, progress.state === "IDLE" || progress.state === "COMPLETED" ? "fresh" : "next")} className="rounded-lg border border-emerald-300/40 px-3 py-2 text-xs text-emerald-200">
              สแกนต่อเนื่อง · ~50 ตัว
            </button>
            {scan ? <button type="button" onClick={() => void runBatches(1, "fresh")} className="rounded-lg border border-white/15 px-3 py-2 text-xs">เริ่มรอบใหม่</button> : null}
            {progress.failed ? <button type="button" onClick={() => void runBatches(1, "retry")} className="rounded-lg border border-amber-300/30 px-3 py-2 text-xs text-amber-200">ลองข้อมูลที่ขาด</button> : null}
          </>
        )}
      </div>
    </div>

    {error ? <div role="alert" className="mt-3 rounded-lg border border-rose-300/25 p-3 text-sm text-rose-200">{eventFailureLabel(error)}</div> : null}

    <EventResults result={result} view={view} busy={scanning} onReview={() => setView("REVIEW")} onSelect={onSelect} onAdd={onAdd} onScanMore={() => void runBatches(10, "next")} onWeekly={() => setView("WEEKLY")} />

    <details className="mt-4 text-xs text-slate-400">
      <summary className="cursor-pointer">ความครอบคลุม / เหตุผลที่ดึงไม่ได้</summary>
      <p className="mt-2">อ่านเอกสาร {result.coverage.documents} ฉบับ จาก {result.coverage.officialSources} บริษัท · ยังไม่ใช่การตรวจครบทั้งตลาด</p>
      {Object.entries(failureGroups).map(([label, tickers]) => (
        <div key={label} className="mt-3 rounded-lg border border-white/10 p-3">
          <p className="text-amber-200">{label} · {tickers.length} ตัว</p>
          <p className="mt-2 break-words leading-6">{tickers.join(", ")}</p>
        </div>
      ))}
    </details>
    <p className="mt-4 text-xs leading-6 text-slate-400">Event Watch ช่วยหาหุ้นศึกษา · โซนราคาช่วยดูบริเวณเฝ้ารอ · ตรวจข่าว ความเสี่ยง และ Halal ด้วยตนเองก่อนตัดสินใจ · <a href="https://www.fda.gov/advisory-committees/advisory-committee-calendar" target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">ปฏิทินประชุม FDA</a></p>
  </div>;
}
