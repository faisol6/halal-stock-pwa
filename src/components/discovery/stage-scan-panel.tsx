"use client";
import { useMemo, useRef, useState } from "react";
import { rankCandidates, STAGE_SCAN_RULES, type StageScanRow } from "../../lib/stage-scan";
import type { StageScanEntry } from "../../server/stage-scan-service";
import { useLocalData } from "../portfolio/use-portfolio";

interface LocalStageScan {
  version: 1;
  runId: string;
  universe: string[];
  cursor: number;
  rows: Record<string, StageScanEntry>;
  updatedAt: string;
}

const STORAGE_KEY = "halal-stock-pwa:stage-scan:v1";
const BATCH_SIZE = 8;

const money = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;
const volume = (v: number | null) => v === null ? "—" : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B/วัน` : `$${(v / 1e6).toFixed(0)}M/วัน`;
const HALAL: Record<string, [string, string]> = {
  PASS: ["Halal ผ่าน", "bg-emerald-400/15 text-emerald-100"],
  REVIEW_REQUIRED: ["Halal ต้องตรวจเอง", "bg-amber-300/15 text-amber-100"],
  UNKNOWN: ["Halal ยังไม่รู้", "bg-white/10 text-slate-300"],
  FAIL: ["Halal ไม่ผ่าน", "bg-rose-400/15 text-rose-100"],
};

function readSaved(): LocalStageScan | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as LocalStageScan | null;
    return parsed?.version === 1 && Array.isArray(parsed.universe) && typeof parsed.rows === "object" ? parsed : null;
  } catch { return null; }
}

function writeSaved(record: LocalStageScan) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); } catch { /* quota */ }
}

function Row({ row, onSelect }: { row: StageScanEntry; onSelect: (t: string) => void }) {
  const halal = HALAL[row.halal ?? "UNKNOWN"];
  return <button type="button" onClick={() => onSelect(row.ticker)} className="grid w-full gap-1 rounded-xl border border-white/10 bg-white/5 p-3 text-left hover:bg-white/10 sm:grid-cols-[90px_1fr_auto] sm:items-center">
    <span className="font-bold text-white">{row.ticker}</span>
    <span className="text-xs leading-5 text-slate-300">
      {row.price !== null ? money(row.price) : "—"} · {row.stage?.confirmed ? "Stage 2 ยืนยันแล้ว" : "Stage 2 ยังไม่ยืนยัน"} · เหนือเส้น 30 สัปดาห์ {row.stage ? `${row.stage.distanceFromMaPct}%` : "—"}
      <br />{row.zone ? <>โซนรับ {money(row.zone.low)}–{money(row.zone.high)} ({row.zone.touches} ครั้งที่เด้ง) · {row.zone.distancePct === 0 ? <strong className="text-sky-200">อยู่ในโซนแล้ว</strong> : <>ห่าง {row.zone.distancePct}%</>}</> : "ยังไม่มีโซนรับที่ชัด"} · {volume(row.dollarVolume20d)}
    </span>
    <span className={`justify-self-start rounded px-2 py-1 text-[11px] sm:justify-self-end ${halal[1]}`}>{row.halal ? halal[0] : "Halal ยังไม่ตรวจ"}</span>
  </button>;
}

/** Stateless client-driven Stage 2 scanner: saves progress & results in browser storage, calls 8-stock batches. */
export function StageScanPanel({ onSelect }: { onSelect: (ticker: string) => void }) {
  const local = useLocalData();
  const [scan, setScan] = useState<LocalStageScan | null>(() => readSaved());
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  const summary = useMemo(() => {
    if (!scan) return null;
    const all = Object.values(scan.rows);
    const counts: Record<StageScanRow["status"], number> = { CANDIDATE: 0, STAGE2_FAR: 0, NOT_STAGE2: 0, ILLIQUID: 0, INSUFFICIENT: 0 };
    for (const r of all) counts[r.status]++;
    const ranked = rankCandidates(all.filter((r) => r.status === "CANDIDATE" && r.halal !== "FAIL")) as StageScanEntry[];
    const hiddenHalalFail = all.filter((r) => r.status === "CANDIDATE" && r.halal === "FAIL").length;
    const far = all.filter((r) => r.status === "STAGE2_FAR").sort((a, b) => (a.zone?.distancePct ?? 999) - (b.zone?.distancePct ?? 999)).slice(0, 20);
    return {
      runId: scan.runId,
      total: scan.universe.length,
      done: scan.cursor,
      finished: scan.cursor >= scan.universe.length,
      updatedAt: scan.updatedAt,
      counts,
      candidates: ranked,
      far,
      hiddenHalalFail,
    };
  }, [scan]);

  const loop = async (fresh: boolean) => {
    runningRef.current = true; setRunning(true); setError(null);
    try {
      let current: LocalStageScan | null = fresh ? null : scan;
      if (!current) {
        const query = local.watchlist.length ? `?${new URLSearchParams({ tickers: local.watchlist.join(",") })}` : "";
        const res = await fetch(`/api/live/stage-scan${query}`);
        if (!res.ok) throw new Error("โหลดรายชื่อหุ้นไม่สำเร็จ");
        const body = (await res.json()) as { universe: string[]; generatedAt: string };
        current = { version: 1, runId: String(Date.now()), universe: body.universe, cursor: 0, rows: {}, updatedAt: body.generatedAt };
        writeSaved(current);
        setScan(current);
      }

      while (runningRef.current && current.cursor < current.universe.length) {
        if (document.visibilityState !== "visible") {
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        const batch = current.universe.slice(current.cursor, current.cursor + BATCH_SIZE);
        const res = await fetch("/api/live/stage-scan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tickers: batch, reviews: local.halalReviews }),
        });
        if (!res.ok) throw new Error("สแกนชุดนี้ไม่สำเร็จ");
        const body = (await res.json()) as { rows: StageScanEntry[]; evaluatedAt: string };
        const nextRows: Record<string, StageScanEntry> = { ...current.rows };
        for (const row of body.rows) nextRows[row.ticker] = row;
        current = {
          ...current,
          cursor: Math.min(current.universe.length, current.cursor + batch.length),
          rows: nextRows,
          updatedAt: body.evaluatedAt,
        };
        writeSaved(current);
        setScan(current);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "สแกนไม่สำเร็จ");
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  const stop = () => { runningRef.current = false; };

  const s = summary;
  const pct = s && s.total ? Math.round(s.done / s.total * 100) : 0;
  return <div className="space-y-3">
    <p className="text-sm leading-6 text-slate-300">หาหุ้นที่อยู่ <strong>Stage 2 (ขาขึ้น)</strong> และราคาย่อลงมาใกล้ <strong>โซนรับ</strong> ไม่เกิน {STAGE_SCAN_RULES.nearZonePct}% · ข้ามหุ้นราคาต่ำกว่า ${STAGE_SCAN_RULES.minPrice} หรือซื้อขายน้อยกว่า $5M/วัน · เรียงจาก Stage 2 ที่ยืนยันแล้วและใกล้โซนที่สุด</p>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {running ? <button type="button" onClick={stop} className="rounded-lg border border-white/15 px-3 py-2 text-slate-100 hover:bg-white/10">หยุดสแกน</button>
        : <>
          <button type="button" onClick={() => void loop(true)} className="rounded-lg bg-sky-500/80 px-3 py-2 font-bold text-white hover:bg-sky-500">{s?.runId ? "เริ่มสแกนใหม่" : "เริ่มสแกน"}</button>
          {s?.runId && !s.finished ? <button type="button" onClick={() => void loop(false)} className="rounded-lg border border-sky-400/40 px-3 py-2 text-sky-100 hover:bg-sky-400/10">สแกนต่อจากเดิม</button> : null}
        </>}
      {s?.runId ? <span className="text-slate-400">สแกนแล้ว {s.done.toLocaleString()}/{s.total.toLocaleString()} ตัว ({pct}%) · พบ {s.counts.CANDIDATE - s.hiddenHalalFail} ตัว{s.hiddenHalalFail ? ` (ซ่อน ${s.hiddenHalalFail} ตัวที่ Halal ไม่ผ่าน)` : ""}{s.updatedAt ? ` · อัปเดต ${new Date(s.updatedAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}` : ""}</span> : <span className="text-slate-400">ยังไม่เคยสแกน</span>}
    </div>
    {s?.runId ? <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-sky-400/70 transition-all" style={{ width: `${pct}%` }} /></div> : null}
    {error ? <p className="text-sm text-amber-300">{error}</p> : null}
    {running ? <p className="text-[11px] text-slate-500">สแกนทีละ {BATCH_SIZE} ตัวขณะเปิดหน้านี้ · ผลเก็บในเครื่องของคุณ กดหยุดแล้วกลับมาสแกนต่อได้</p> : null}

    {s?.candidates.length ? <div className="space-y-2">{s.candidates.map((row) => <Row key={row.ticker} row={row} onSelect={onSelect} />)}</div>
      : s?.runId ? <p className="text-sm text-slate-400">{s.finished ? "ไม่พบหุ้น Stage 2 ที่ใกล้โซนรับในรอบนี้ — ตลาดอาจไม่เอื้อ การไม่ซื้อก็เป็นทางเลือกที่ดี" : "ยังไม่พบ — สแกนต่อเพื่อดูเพิ่ม"}</p> : null}

    {s?.far.length ? <details className="text-xs text-slate-400"><summary className="cursor-pointer text-slate-300">Stage 2 แต่ยังห่างโซนรับ (รอย่อ) · {s.counts.STAGE2_FAR} ตัว</summary>
      <div className="mt-2 flex flex-wrap gap-1">{s.far.map((r) => <button key={r.ticker} type="button" onClick={() => onSelect(r.ticker)} className="rounded bg-white/5 px-2 py-1 hover:bg-white/10">{r.ticker} · ห่าง {r.zone?.distancePct}%</button>)}</div>
    </details> : null}
    <p className="text-[11px] leading-5 text-slate-500">นี่คือรายชื่อให้ไปศึกษาต่อ ไม่ใช่สัญญาณซื้อ · กดชื่อหุ้นเพื่อดูเช็กลิสต์เต็ม (ข่าว งบ Fed Halal และขนาดไม้) · หุ้นที่ Halal ไม่ผ่านถูกซ่อน · ใช้ราคาปิดรายวัน</p>
  </div>;
}
