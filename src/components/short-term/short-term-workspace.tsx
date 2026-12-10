"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { encodeManualHalalParam } from "../../lib/client-store";
import {
  buildShortTermPlan,
  SHORT_TERM_RULES,
  type MarketPulseSummary,
  type ShortTermScanStatus,
  type ShortTermSetupKind,
} from "../../lib/short-term";
import type { ShortTermScanEntry, ShortTermSetupResponse } from "../../server/short-term-service";
import { invalidateLevelsCache } from "../../services/http/levels-cache";
import { useFxRate, useLocalData } from "../portfolio/use-portfolio";
import { HalalReviewForm } from "../technical/halal-review-form";
import { Panel } from "../ui/panel";

interface LocalShortScan {
  version: 1;
  runId: string;
  universe: string[];
  cursor: number;
  rows: Record<string, ShortTermScanEntry>;
  updatedAt: string;
}

const SCAN_KEY = "halal-stock-pwa:short-scan:v1";
const BATCH_SIZE = 8;

const money = (v: number | null) => (v === null ? "—" : `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })}`);
const baht = (v: number) => `฿${Math.round(v).toLocaleString("th-TH")}`;
const pct = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
const inputCls = "mt-1 w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white";

const REGIME_STYLE = {
  FAVORABLE: "border-emerald-400/35 bg-emerald-400/10 text-emerald-100",
  MIXED: "border-amber-300/35 bg-amber-300/10 text-amber-100",
  DEFENSIVE: "border-rose-400/40 bg-rose-400/10 text-rose-100",
} as const;

const VERDICT_STYLE = {
  READY_TO_PLAN: { box: "border-emerald-400/35 bg-emerald-400/10 text-emerald-100", label: "วางแผนเล่นสั้นได้" },
  CAUTION: { box: "border-amber-300/35 bg-amber-300/10 text-amber-100", label: "ต้องระวัง / ลดความเสี่ยง" },
  BLOCKED: { box: "border-rose-400/40 bg-rose-400/10 text-rose-100", label: "ยังไม่ควรเข้า (ติดด่านกันพลาด)" },
} as const;

const SETUP_LABEL: Record<ShortTermSetupKind, string> = {
  BREAKOUT: "Breakout 20 วัน",
  NEAR_BREAKOUT: "จ่อ Breakout",
  MOMENTUM_PULLBACK: "พักตัวบน EMA10",
  WATCH: "เฝ้าดู",
};

const HALAL_BADGE: Record<string, [string, string]> = {
  PASS: ["✓ Halal ผ่าน", "bg-emerald-400/15 text-emerald-100"],
  REVIEW_REQUIRED: ["⚠ ตรวจ Halal เอง", "bg-amber-300/15 text-amber-100"],
  UNKNOWN: ["⚠ ตรวจ Halal เอง", "bg-white/10 text-slate-300"],
  FAIL: ["⛔ ไม่ผ่าน Halal", "border border-rose-400/40 bg-rose-400/20 text-rose-100"],
};

function readSavedScan(): LocalShortScan | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(SCAN_KEY) ?? "null") as LocalShortScan | null;
    return parsed?.version === 1 && Array.isArray(parsed.universe) && typeof parsed.rows === "object" ? parsed : null;
  } catch { return null; }
}

function writeSavedScan(scan: LocalShortScan) {
  try { localStorage.setItem(SCAN_KEY, JSON.stringify(scan)); } catch { /* quota */ }
}

function MarketPulseBox() {
  const [pulse, setPulse] = useState<MarketPulseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/live/short-term/pulse");
      const body = (await res.json()) as MarketPulseSummary & { message?: string };
      if (!res.ok) throw new Error(body.message ?? "โหลดข้อมูลตลาดไม่สำเร็จ");
      setPulse(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/live/short-term/pulse")
      .then(async (res) => {
        const body = (await res.json()) as MarketPulseSummary & { message?: string };
        if (!res.ok) throw new Error(body.message ?? "โหลดข้อมูลตลาดไม่สำเร็จ");
        return body;
      })
      .then((body) => { if (alive) { setPulse(body); setError(null); } })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  if (loading && !pulse) return <p className="text-sm text-slate-400">กำลังเช็กทิศทาง SPY / QQQ และกลุ่มอุตสาหกรรมวันนี้…</p>;
  if (error && !pulse) return <p className="text-sm text-amber-300">{error} <button type="button" onClick={() => void refresh()} className="underline">ลองใหม่</button></p>;
  if (!pulse) return null;

  return (
    <div className="space-y-3">
      <div className={`rounded-xl border p-3.5 ${REGIME_STYLE[pulse.regime]}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">{pulse.headline}</p>
          <button type="button" disabled={loading} onClick={() => void refresh()} className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-slate-100 hover:bg-white/10 disabled:opacity-50">
            {loading ? "กำลังอัปเดต…" : "↻ รีเฟรช"}
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 opacity-90">{pulse.advice}</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {pulse.indices.map((idx) => {
          const pos = (idx.changePercent ?? 0) >= 0;
          return (
            <div key={idx.symbol} className="rounded-xl border border-white/10 bg-white/[.03] p-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-white">{idx.symbol}</span>
                {idx.aboveEma20 !== null ? (
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${idx.aboveEma20 ? "bg-emerald-400/15 text-emerald-200" : "bg-rose-400/15 text-rose-200"}`}>
                    {idx.aboveEma20 ? "เหนือ EMA20" : "ใต้ EMA20"}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">{idx.label}</p>
              <p className={`mt-1 text-sm font-bold tabular-nums ${idx.changePercent === null ? "text-slate-500" : pos ? "text-emerald-300" : "text-rose-300"}`}>
                {pct(idx.changePercent)}
              </p>
            </div>
          );
        })}
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-300">กลุ่มอุตสาหกรรมวันนี้ (เรียงจากแข็งสุดลงมา)</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {pulse.sectors.map((sec) => {
            const pos = (sec.changePercent ?? 0) >= 0;
            return (
              <div key={sec.symbol} className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${sec.changePercent === null ? "border-white/8 bg-white/[.02]" : pos ? "border-emerald-400/20 bg-emerald-400/[.06]" : "border-rose-400/20 bg-rose-400/[.06]"}`}>
                <span className="min-w-0">
                  <span className="block font-bold text-white">{sec.symbol}</span>
                  <span className="block truncate text-[10px] text-slate-400">{sec.label}</span>
                </span>
                <span className={`shrink-0 font-mono font-bold ${sec.changePercent === null ? "text-slate-500" : pos ? "text-emerald-300" : "text-rose-300"}`}>
                  {pct(sec.changePercent)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ShortTermSetupBox({
  symbol,
  onSelectSymbol,
  onOpenFullChart,
}: {
  symbol: string | null;
  onSelectSymbol: (ticker: string) => void;
  onOpenFullChart: (ticker: string) => void;
}) {
  const local = useLocalData();
  const fx = useFxRate();
  const [typed, setTyped] = useState("");
  const [setup, setSetup] = useState<ShortTermSetupResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const [capitalThb, setCapitalThb] = useState(() => String(local.settings.capitalThb ?? 30_000));
  const [usdThbRate, setUsdThbRate] = useState(() => String(local.settings.usdThbRate || fx.rate || 34));
  const [riskPercent, setRiskPercent] = useState<number>(0.5);
  const [entryEdit, setEntryEdit] = useState<string | null>(null);
  const [stopEdit, setStopEdit] = useState<string | null>(null);

  const review = symbol ? local.halalReviews.find((r) => r.ticker === symbol) ?? null : null;
  const reviewParam = encodeManualHalalParam(review);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    let alive = true;
    const run = async () => {
      setLoading(true);
      setError(null);
      setEntryEdit(null);
      setStopEdit(null);
      try {
        const q = new URLSearchParams({ symbol, ...(reviewParam ? { review: reviewParam } : {}) });
        const res = await fetch(`/api/live/short-term/setup?${q.toString()}`, { signal: controller.signal });
        const body = (await res.json()) as ShortTermSetupResponse & { message?: string };
        if (!res.ok) throw new Error(body.message ?? "โหลดข้อมูลเล่นสั้นไม่สำเร็จ");
        if (alive) setSetup(body);
      } catch (e) {
        if (!controller.signal.aborted && alive) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => { alive = false; controller.abort(); };
  }, [symbol, reviewParam, revision]);

  const entryVal = entryEdit ?? (setup?.suggestedEntry ? String(setup.suggestedEntry) : "");
  const stopVal = stopEdit ?? (setup?.suggestedStop ? String(setup.suggestedStop) : "");

  const plan = useMemo(() => {
    if (!setup || !entryVal || !stopVal) return null;
    return buildShortTermPlan({
      capitalThb: Number(capitalThb),
      usdThbRate: Number(usdThbRate),
      riskPercent,
      entry: Number(entryVal),
      stop: Number(stopVal),
      adrPct: setup.metrics?.adrPct ?? null,
      atr14: setup.metrics?.atr14 ?? 0,
      nearestResistance: setup.nearestResistance,
    });
  }, [setup, capitalThb, usdThbRate, riskPercent, entryVal, stopVal]);

  const submitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typed.trim().toUpperCase();
    if (/^[A-Z][A-Z0-9.-]{0,9}$/.test(clean)) {
      onSelectSymbol(clean);
      setTyped("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={submitTyped} className="flex flex-1 gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="พิมพ์ชื่อหุ้นที่อยากดูแผนเล่นสั้น เช่น NVDA, MU…"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-600"
          />
          <button type="submit" className="shrink-0 rounded-lg bg-amber-300 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-200">
            วิเคราะห์
          </button>
        </form>
        {symbol ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setRevision((v) => v + 1)} disabled={loading} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200">
              {loading ? "กำลังโหลด…" : "↻ อัปเดต"}
            </button>
            <button type="button" onClick={() => onOpenFullChart(symbol)} className="rounded-lg border border-sky-400/35 bg-sky-400/10 px-3 py-2 text-xs font-semibold text-sky-100">
              เปิดกราฟ &amp; Halal เต็ม ↗
            </button>
          </div>
        ) : null}
      </div>

      {local.watchlist.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] text-slate-500">เลือกเร็วจาก Watchlist:</span>
          {local.watchlist.slice(0, 10).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onSelectSymbol(t)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${t === symbol ? "border-amber-300/60 bg-amber-300/15 text-amber-100" : "border-white/10 text-slate-300 hover:bg-white/5"}`}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}

      {!symbol ? (
        <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-sm text-slate-400">
          พิมพ์ชื่อหุ้นด้านบน เลือกจาก Watchlist หรือกดชื่อหุ้นจากผลสแกนด้านล่างเพื่อดูแผนเล่นสั้น
        </p>
      ) : loading && (!setup || setup.ticker !== symbol) ? (
        <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">กำลังคำนวณ ADR%, RVOL, ORB 15 นาที, VWAP และด่านกันพลาดของ {symbol}…</p>
      ) : error ? (
        <p className="text-sm text-amber-300">{error}</p>
      ) : setup && setup.ticker === symbol ? (
        <>
          {/* Guardrails Verdict */}
          <div className={`rounded-xl border p-4 ${VERDICT_STYLE[setup.guardrails.verdict].box}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-75">ด่านกันพลาดเล่นสั้น · {setup.ticker}</p>
                <p className="mt-0.5 text-lg font-bold text-white">
                  {VERDICT_STYLE[setup.guardrails.verdict].label}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xl font-black tabular-nums text-white">{money(setup.price)}</p>
                {setup.extendedHours ? (
                  <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-violet-200">
                    {setup.extendedHours.session === "POST" ? "หลังตลาดปิด (AH)" : "ก่อนตลาดเปิด (PM)"} {money(setup.extendedHours.price)}{" "}
                    <span className={setup.extendedHours.changePercent >= 0 ? "text-emerald-300" : "text-rose-300"}>
                      ({pct(setup.extendedHours.changePercent)})
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
            {setup.guardrails.blockers.length ? (
              <ul className="mt-2.5 space-y-1 text-xs leading-5 text-rose-100">
                {setup.guardrails.blockers.map((line) => <li key={line}>⛔ {line}</li>)}
              </ul>
            ) : null}
            {setup.guardrails.cautions.length ? (
              <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-100">
                {setup.guardrails.cautions.map((line) => <li key={line}>⚠ {line}</li>)}
              </ul>
            ) : null}
            {setup.guardrails.passed.length ? (
              <p className="mt-2 text-[11px] text-emerald-200/90">✓ {setup.guardrails.passed.join(" · ")}</p>
            ) : null}
          </div>

          {/* Non-blocking Halal Status Strip + Quick Zoya / Musaffa Check + Inline Save */}
          {(() => {
            const encoded = encodeURIComponent(setup.ticker);
            const isPass = setup.halalReady;
            const isFail = !isPass && setup.halalStatus === "FAIL";
            const boxStyle = isPass
              ? "border-emerald-400/30 bg-emerald-400/[.07]"
              : isFail
                ? "border-rose-400/40 bg-rose-400/10"
                : "border-amber-300/30 bg-amber-300/[.07]";
            const pillStyle = isPass
              ? "bg-emerald-400/20 text-emerald-100"
              : isFail
                ? "bg-rose-400/25 text-rose-100"
                : "bg-amber-300/20 text-amber-100";
            const pillText = isPass
              ? "✓ Halal ผ่าน"
              : isFail
                ? "⛔ สถานะ: ไม่ผ่าน Halal"
                : "⚠ สถานะ: ตรวจ Halal เอง";
            const detailText = isPass
              ? (setup.halal?.manual?.verdict === "PASS"
                  ? `ผ่านเกณฑ์ (ยืนยันเอง ${setup.halal.manual.reviewedAt.slice(0, 10)})`
                  : "ผ่านเกณฑ์ SEC และยืนยันครบแล้ว")
              : isFail
                ? `ไม่ผ่านเบื้องต้น${setup.halal?.failed.length ? ` (${setup.halal.failed.join(", ")})` : ""} — ไม่บล็อกการดูแผน แต่ขึ้นเตือนชัดเจน`
                : `ข้อมูลอัตโนมัติยังไม่ครบ${setup.halal?.missing.length ? ` (${setup.halal.missing.slice(0, 2).join(", ")})` : ""} — ไม่บล็อกการเล่นสั้น แตะเช็กและบันทึกผลเองได้ด้านล่าง`;

            return (
              <div className={`space-y-2.5 rounded-xl border p-3.5 ${boxStyle}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${pillStyle}`}>
                      {pillText}
                    </span>
                    <span className="text-xs text-slate-200">{detailText}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={`https://zoya.finance/stocks/${encoded.toLowerCase()}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-400/20"
                    >
                      Zoya ↗
                    </a>
                    <a
                      href={`https://musaffa.com/stock/${encoded}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 whitespace-nowrap rounded-lg border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-400/20"
                    >
                      Musaffa ↗
                    </a>
                  </div>
                </div>
                {setup.halal ? (
                  <HalalReviewForm
                    key={setup.ticker}
                    ticker={setup.ticker}
                    halal={setup.halal}
                    defaultOpen={false}
                    onSaved={() => {
                      invalidateLevelsCache(setup.ticker);
                      setRevision((v) => v + 1);
                    }}
                  />
                ) : null}
              </div>
            );
          })()}

          {/* 4 Key Short-Term Metrics */}
          {setup.metrics ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                <p className="text-[11px] text-slate-400">ADR% (14 วัน)</p>
                <p className={`mt-1 text-lg font-bold ${setup.metrics.adrPct >= SHORT_TERM_RULES.minAdrPct ? "text-emerald-200" : "text-amber-200"}`}>{setup.metrics.adrPct}% / วัน</p>
                <p className="text-[10px] text-slate-500">ATR ≈ {money(setup.metrics.atr14)}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                <p className="text-[11px] text-slate-400">RVOL (เทียบ 20 วัน)</p>
                <p className={`mt-1 text-lg font-bold ${(setup.metrics.rvol ?? 0) >= 1.5 ? "text-emerald-200" : "text-white"}`}>{setup.metrics.rvol === null ? "—" : `${setup.metrics.rvol}×`}</p>
                <p className="text-[10px] text-slate-500">≥ 1.5× = เงินเข้าชัด</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                <p className="text-[11px] text-slate-400">เทียบ High 20 วัน</p>
                <p className="mt-1 text-lg font-bold text-white">{pct(setup.metrics.distToHigh20Pct)}</p>
                <p className="text-[10px] text-slate-500">High 20d: {money(setup.metrics.high20)}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                <p className="text-[11px] text-slate-400">ระยะห่าง EMA10</p>
                <p className={`mt-1 text-lg font-bold ${setup.metrics.extended ? "text-rose-300" : "text-white"}`}>{setup.metrics.ema10ExtensionAtr > 0 ? "+" : ""}{setup.metrics.ema10ExtensionAtr}× ATR</p>
                <p className="text-[10px] text-slate-500">EMA10: {money(setup.metrics.ema10)}</p>
              </div>
            </div>
          ) : null}

          {/* Intraday Levels (5m) */}
          <div className="rounded-xl border border-white/10 bg-white/[.02] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-white">ระดับราคาเล่นสั้น (PDH / PDL / ORB 15 นาที / VWAP)</p>
              {setup.intraday.sessionDate ? <span className="text-[10px] text-slate-500">รอบตลาดนิวยอร์ก {setup.intraday.sessionDate}</span> : null}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
              <div className="rounded-lg bg-white/5 p-2.5">
                <p className="text-[10px] text-slate-400">PDH / PDL (เมื่อวาน)</p>
                <p className="mt-0.5 font-bold text-white">{money(setup.intraday.pdh)} / {money(setup.intraday.pdl)}</p>
              </div>
              <div className="rounded-lg bg-white/5 p-2.5">
                <p className="text-[10px] text-slate-400">ORB 15 นาทีแรก</p>
                <p className="mt-0.5 font-bold text-white">{money(setup.intraday.orb15Low)} – {money(setup.intraday.orb15High)}</p>
                <p className="text-[10px] text-slate-400">{setup.intraday.priceVsOrb === "ABOVE_ORB" ? "เหนือกรอบ ORB (ฝั่งซื้อคุม)" : setup.intraday.priceVsOrb === "BELOW_ORB" ? "หลุดกรอบ ORB (ฝั่งขายคุม)" : "อยู่ในกรอบ ORB"}</p>
              </div>
              <div className="rounded-lg bg-white/5 p-2.5">
                <p className="text-[10px] text-slate-400">VWAP ระหว่างวัน</p>
                <p className="mt-0.5 font-bold text-white">{money(setup.intraday.vwap)}</p>
                <p className={`text-[10px] ${setup.intraday.priceVsVwap === "ABOVE" ? "text-emerald-300" : setup.intraday.priceVsVwap === "BELOW" ? "text-rose-300" : "text-slate-500"}`}>
                  {setup.intraday.priceVsVwap === "ABOVE" ? "ราคาอยู่เหนือ VWAP" : setup.intraday.priceVsVwap === "BELOW" ? "ราคาอยู่ใต้ VWAP" : "—"}
                </p>
              </div>
              <div className="rounded-lg bg-white/5 p-2.5">
                <p className="text-[10px] text-slate-400">แนวต้านใกล้สุด / วันงบ</p>
                <p className="mt-0.5 font-bold text-white">{money(setup.nearestResistance)}</p>
                <p className="text-[10px] text-slate-400">{setup.earningsDate ? `งบ ~${setup.earningsDate}` : "ไม่ทราบวันงบ"}</p>
              </div>
            </div>
          </div>

          {/* Partial Take Profit Planner */}
          <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.03] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-amber-100">แผนเล่นสั้น + แบ่งขายทำกำไร (Partial Take Profit)</p>
              {(entryEdit !== null || stopEdit !== null) ? (
                <button type="button" onClick={() => { setEntryEdit(null); setStopEdit(null); }} className="text-[11px] text-sky-300 hover:underline">
                  รีเซ็ตเป็นค่าแนะนำ
                </button>
              ) : null}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <label className="text-xs text-slate-400">ราคาเข้า ($)<input className={inputCls} inputMode="decimal" value={entryVal} onChange={(e) => setEntryEdit(e.target.value)} /></label>
              <label className="text-xs text-slate-400">จุดตัดแคบ ($)<input className={inputCls} inputMode="decimal" value={stopVal} onChange={(e) => setStopEdit(e.target.value)} /></label>
              <label className="text-xs text-slate-400">งบลงทุน (บาท)<input className={inputCls} inputMode="decimal" value={capitalThb} onChange={(e) => setCapitalThb(e.target.value)} /></label>
              <label className="text-xs text-slate-400">
                <span className="flex items-center justify-between"><span>USD/THB</span>{fx.rate ? <button type="button" onClick={() => setUsdThbRate(String(fx.rate))} className="text-[10px] text-sky-300 hover:underline">฿{fx.rate.toFixed(2)}</button> : null}</span>
                <input className={inputCls} inputMode="decimal" value={usdThbRate} onChange={(e) => setUsdThbRate(e.target.value)} />
              </label>
              <label className="col-span-2 text-xs text-slate-400 sm:col-span-1">
                ยอมเสียต่อไม้
                <select className={inputCls} value={riskPercent} onChange={(e) => setRiskPercent(Number(e.target.value))}>
                  {SHORT_TERM_RULES.riskChoices.map((r) => <option key={r} value={r}>{r}% {r === 0.5 ? "(แนะนำ)" : ""}</option>)}
                </select>
              </label>
            </div>

            {!plan ? null : plan.status === "blocked" ? (
              <p className="mt-3 text-sm text-amber-200">{plan.reason}</p>
            ) : (
              <>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-white/5 p-3">
                    <p className="text-[11px] text-slate-400">จำนวนหุ้นที่วางแผนได้</p>
                    <p className="text-xl font-bold text-white">{plan.shares.toLocaleString()} หุ้น</p>
                    <p className="text-[11px] text-slate-400">ใช้เงิน {money(plan.positionUsd)} (≈ {baht(plan.positionThb)} · {plan.positionPct}%)</p>
                  </div>
                  <div className="rounded-lg bg-rose-400/10 p-3">
                    <p className="text-[11px] text-rose-200">จุดตัด −{plan.stopDistancePct}% {plan.stopInAdr !== null ? `(${plan.stopInAdr}× ADR)` : ""}</p>
                    <p className="text-xl font-bold text-rose-100">เสีย {money(plan.lossAtStopUsd)}</p>
                    <p className="text-[11px] text-rose-200">≈ {baht(plan.lossAtStopThb)} · ถ้า Gap ลง {money(plan.gapPrice)} เสีย ≈ {baht(plan.gapLossThb)}</p>
                  </div>
                  <div className="rounded-lg bg-emerald-400/10 p-3">
                    <p className="text-[11px] text-emerald-200">ถ้าถึงทั้ง 2 เป้า (เฉลี่ย +{plan.blendedR}R)</p>
                    <p className="text-xl font-bold text-emerald-100">+{money(plan.blendedProfitUsd)}</p>
                    <p className="text-[11px] text-emerald-200">≈ +{baht(plan.blendedProfitThb)} (ก่อนค่าคอม/ภาษี)</p>
                  </div>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/5 p-3">
                    <p className="font-bold text-emerald-200">เป้า 1 (+1.5R) · {money(plan.tp1.price)} (+{plan.tp1.gainPct}%)</p>
                    <p className="mt-1 text-slate-200">{plan.tp1.action}</p>
                    <p className="mt-0.5 text-slate-400">ล็อกกำไร +{money(plan.tp1.profitUsd)} ≈ +{baht(plan.tp1.profitThb)}</p>
                  </div>
                  <div className="rounded-lg border border-sky-400/25 bg-sky-400/5 p-3">
                    <p className="font-bold text-sky-200">เป้า 2 (+3.0R) · {money(plan.tp2.price)} (+{plan.tp2.gainPct}%)</p>
                    <p className="mt-1 text-slate-200">{plan.tp2.action}</p>
                    <p className="mt-0.5 text-slate-400">กำไรส่วนที่เหลือ +{money(plan.tp2.profitUsd)} ≈ +{baht(plan.tp2.profitThb)}</p>
                  </div>
                </div>

                {plan.warnings.length ? (
                  <ul className="mt-3 space-y-1 text-xs text-amber-200">
                    {plan.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
                  </ul>
                ) : null}
              </>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function ShortTermScannerBox({
  onInspect,
  onAddWatchlist,
  savedTickers,
}: {
  onInspect: (ticker: string) => void;
  onAddWatchlist: (ticker: string) => void;
  savedTickers: ReadonlySet<string>;
}) {
  const local = useLocalData();
  const [scan, setScan] = useState<LocalShortScan | null>(() => readSavedScan());
  const [halalFilter, setHalalFilter] = useState<"ALL" | "HIDE_FAIL" | "PASS_ONLY">("ALL");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  const summary = useMemo(() => {
    if (!scan) return null;
    const reviewMap = new Map(local.halalReviews.map((r) => [r.ticker, r]));
    const all = Object.values(scan.rows);
    const counts: Record<ShortTermScanStatus, number> = { CANDIDATE: 0, EXTENDED: 0, WEAK: 0, ILLIQUID: 0, INSUFFICIENT: 0 };
    for (const r of all) counts[r.status]++;

    const allCandidates = all
      .filter((r) => r.status === "CANDIDATE")
      .map((r) => {
        const manual = reviewMap.get(r.ticker);
        const effectiveHalal =
          manual?.verdict === "FAIL"
            ? "FAIL"
            : manual?.verdict === "PASS" && r.halal !== "FAIL"
              ? "PASS"
              : r.halal;
        return { ...r, halal: effectiveHalal };
      })
      .sort((a, b) => b.score - a.score || (b.rvol ?? 0) - (a.rvol ?? 0));

    const failCount = allCandidates.filter((r) => r.halal === "FAIL").length;
    const passCount = allCandidates.filter((r) => r.halal === "PASS").length;
    const candidates = allCandidates.filter((r) => {
      if (halalFilter === "HIDE_FAIL") return r.halal !== "FAIL";
      if (halalFilter === "PASS_ONLY") return r.halal === "PASS";
      return true;
    });

    const extended = all
      .filter((r) => r.status === "EXTENDED")
      .sort((a, b) => (b.todayChangePct ?? 0) - (a.todayChangePct ?? 0))
      .slice(0, 15);
    return {
      total: scan.universe.length,
      done: scan.cursor,
      finished: scan.cursor >= scan.universe.length,
      updatedAt: scan.updatedAt,
      allCount: allCandidates.length,
      failCount,
      passCount,
      candidates,
      extended,
      counts,
    };
  }, [scan, local.halalReviews, halalFilter]);

  const loop = async (fresh: boolean) => {
    runningRef.current = true;
    setRunning(true);
    setError(null);
    try {
      let current: LocalShortScan | null = fresh ? null : scan;
      if (!current) {
        const q = local.watchlist.length ? `?${new URLSearchParams({ tickers: local.watchlist.join(",") })}` : "";
        const res = await fetch(`/api/live/short-term/scan${q}`);
        if (!res.ok) throw new Error("โหลดรายชื่อหุ้นไม่สำเร็จ");
        const body = (await res.json()) as { universe: string[]; generatedAt: string };
        current = { version: 1, runId: String(Date.now()), universe: body.universe, cursor: 0, rows: {}, updatedAt: body.generatedAt };
        writeSavedScan(current);
        setScan(current);
      }

      while (runningRef.current && current.cursor < current.universe.length) {
        if (document.visibilityState !== "visible") {
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        const batch = current.universe.slice(current.cursor, current.cursor + BATCH_SIZE);
        const res = await fetch("/api/live/short-term/scan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tickers: batch, reviews: local.halalReviews }),
        });
        if (!res.ok) throw new Error("สแกนชุดนี้ไม่สำเร็จ");
        const body = (await res.json()) as { rows: ShortTermScanEntry[]; evaluatedAt: string };
        const nextRows: Record<string, ShortTermScanEntry> = { ...current.rows };
        for (const row of body.rows) nextRows[row.ticker] = row;
        current = {
          ...current,
          cursor: Math.min(current.universe.length, current.cursor + batch.length),
          rows: nextRows,
          updatedAt: body.evaluatedAt,
        };
        writeSavedScan(current);
        setScan(current);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "สแกนไม่สำเร็จ");
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  const pctDone = summary && summary.total ? Math.round((summary.done / summary.total) * 100) : 0;

  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-slate-300">
        คัดเฉพาะหุ้นสภาพคล่องสูง (&ge; $10M/วัน, ราคา &ge; $5) ที่ <strong>ADR &ge; {SHORT_TERM_RULES.minAdrPct}%/วัน</strong> + ยืนเหนือ EMA20 + จ่อ/ทะลุ High 20 วัน หรือ Volume เข้า · <strong>แยกหุ้นที่วิ่งไกลเกิน (Extended) ออกเพื่อกันไล่ราคา</strong> · ไม่บล็อกตาม Halal แต่ติดป้ายสถานะกำกับทุกตัวชัดเจน
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {running ? (
          <button type="button" onClick={() => { runningRef.current = false; }} className="rounded-lg border border-rose-300/40 px-3 py-2 text-rose-200">หยุดสแกน</button>
        ) : (
          <>
            <button type="button" onClick={() => void loop(true)} className="rounded-lg bg-amber-300 px-3 py-2 font-bold text-slate-950 hover:bg-amber-200">
              {scan ? "เริ่มสแกนเล่นสั้นใหม่" : "เริ่มสแกนหุ้นเล่นสั้น"}
            </button>
            {summary && !summary.finished ? (
              <button type="button" onClick={() => void loop(false)} className="rounded-lg border border-amber-300/40 px-3 py-2 text-amber-100">สแกนต่อจากเดิม</button>
            ) : null}
          </>
        )}
        {summary ? (
          <span className="text-slate-400">
            สแกนแล้ว {summary.done.toLocaleString()}/{summary.total.toLocaleString()} ({pctDone}%) · พบ {summary.allCount} ตัว
          </span>
        ) : null}
      </div>
      {summary ? <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-amber-300/80 transition-all" style={{ width: `${pctDone}%` }} /></div> : null}
      {summary && summary.allCount > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {([
            ["ALL", `ทั้งหมด (${summary.allCount})`],
            ["HIDE_FAIL", `ซ่อนไม่ผ่าน Halal (${summary.allCount - summary.failCount})`],
            ["PASS_ONLY", `เฉพาะ Halal ผ่าน (${summary.passCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setHalalFilter(key)}
              className={`rounded-full border px-2.5 py-1 font-medium transition ${
                halalFilter === key
                  ? "border-amber-300/60 bg-amber-300/15 text-amber-100"
                  : "border-white/10 text-slate-400 hover:bg-white/5 hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p className="text-sm text-amber-300">{error}</p> : null}

      {summary?.candidates.length ? (
        <div className="space-y-2">
          {summary.candidates.slice(0, 30).map((row) => {
            const halal = HALAL_BADGE[row.halal ?? "UNKNOWN"];
            const inWatch = savedTickers.has(row.ticker);
            const isFail = row.halal === "FAIL";
            return (
              <div key={row.ticker} className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${isFail ? "border-rose-400/30 bg-rose-400/[.05]" : "border-white/10 bg-white/[.03]"}`}>
                <button type="button" onClick={() => onInspect(row.ticker)} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{row.ticker}</span>
                    <span className="text-xs font-semibold tabular-nums text-slate-200">{money(row.price)}</span>
                    <span className={`text-xs font-mono ${(row.todayChangePct ?? 0) >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{pct(row.todayChangePct)}</span>
                    {row.setupKind ? <span className="rounded bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">{SETUP_LABEL[row.setupKind]}</span> : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    ADR {row.adrPct}% · RVOL {row.rvol ?? "—"}× · เทียบ High 20d {pct(row.distToHigh20Pct)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{row.reasons.join(" · ")}</p>
                </button>
                <div className="flex items-center gap-2">
                  <span className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[10px] font-semibold ${halal[1]}`}>{halal[0]}</span>
                  <button
                    type="button"
                    disabled={inWatch}
                    onClick={() => onAddWatchlist(row.ticker)}
                    className="shrink-0 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:opacity-40"
                  >
                    {inWatch ? "ใน Watchlist" : "+ Watchlist"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : summary ? (
        <p className="text-sm text-slate-400">{summary.finished ? "ยังไม่พบหุ้นที่ตรงตัวกรองในรอบนี้" : "ยังไม่พบ — สแกนต่อเพื่อดูเพิ่ม"}</p>
      ) : null}

      {summary?.extended.length ? (
        <details className="rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-slate-300">
          <summary className="cursor-pointer font-semibold text-rose-200">วิ่งไกลเกินไป · ห้ามไล่ราคา ({summary.extended.length} ตัว — รอย่อค่อยดู)</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {summary.extended.map((r) => (
              <button key={r.ticker} type="button" onClick={() => onInspect(r.ticker)} className="rounded-lg border border-rose-400/20 bg-slate-950/50 px-2.5 py-1 text-rose-100 hover:bg-white/10">
                {r.ticker} {pct(r.todayChangePct)} (ADR {r.adrPct}%)
              </button>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** Fully isolated Short-Term / Short-Swing workspace so high-risk short-term setups never pollute the Stage 2 core system. */
export function ShortTermWorkspace({
  activeTicker,
  savedTickers,
  onOpenFullStock,
  onAddWatchlist,
}: {
  activeTicker: string | null;
  savedTickers: ReadonlySet<string>;
  onOpenFullStock: (ticker: string) => void;
  onAddWatchlist: (ticker: string) => void;
}) {
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const symbol = selectedTicker ?? activeTicker;

  const inspectTicker = (ticker: string) => {
    setSelectedTicker(ticker);
    requestAnimationFrame(() => document.getElementById("short-term-setup")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4 text-xs leading-6 text-amber-100">
        <p className="text-sm font-bold text-white">⚡ โหมดเล่นสั้น (Short-Swing 1–5 วัน) · ความเสี่ยงสูง</p>
        <p className="mt-1">
          แยกออกจากระบบหลัก (Stage 2) อย่างสมบูรณ์เพื่อไม่ให้สับสนกฎ · ใช้คัดหุ้นที่แกว่งแรงพอ + Volume เข้า + <strong>ด่านกันพลาด (ห้ามไล่ราคา, ห้ามถือข้ามงบ, เช็ก Halal, คุม Stop แคบ ≤ 1× ADR)</strong> · ราคาจากแหล่งฟรีอาจล่าช้า โปรดตรวจราคาสดและส่งคำสั่งในแอปโบรกเกอร์จริงเสมอ
        </p>
      </div>

      <Panel id="short-term-pulse" title="1. ตลาดและกลุ่มนำวันนี้ (Market & Sector Pulse)" subtitle="เช็ก 5 วินาทีก่อนเล่นสั้น: วันนี้ตลาดเอื้อไหม และเงินเข้ากลุ่มไหน">
        <MarketPulseBox />
      </Panel>

      <div id="short-term-setup" className="scroll-mt-16">
        <Panel title={symbol ? `2. แผนเล่นสั้น · ${symbol}` : "2. วิเคราะห์จังหวะเล่นสั้น + แผนแบ่งขาย"} subtitle="ด่านกันพลาด · ADR% / RVOL · PDH / PDL / ORB 15m / VWAP · แบ่งขาย +1.5R / +3R">
          <ShortTermSetupBox symbol={symbol} onSelectSymbol={setSelectedTicker} onOpenFullChart={onOpenFullStock} />
        </Panel>
      </div>

      <Panel id="short-term-scan" title="3. สแกนหุ้นเล่นสั้น (ADR สูง · Volume เข้า · Breakout)" subtitle="แยกจาก Stage 2 Scanner เดิม · แยกหุ้นไล่ราคา (Extended) ออกให้ชัดเจน">
        <ShortTermScannerBox onInspect={inspectTicker} onAddWatchlist={onAddWatchlist} savedTickers={savedTickers} />
      </Panel>
    </div>
  );
}
