"use client";
import { useEffect, useState } from "react";
import type { PriceZonesResponse } from "../../server/price-zones-service";
import type { StageResult, RawStage } from "../../lib/stage-analysis";
import type { NewsRiskStatus, NewsRiskSummary, NewsSignal } from "../../lib/news-risk";
import type { ZoneStatus, ZoneVerdict } from "../../lib/zone-assessment";
import type { EarningsOutlook } from "../../lib/earnings-calendar";
import { explainStage, CYCLE_STEPS } from "../../lib/stage-explainer";
import { SourceMeta } from "../dashboard/source-meta";
import { ZonePositionPlanner } from "./zone-position-planner";
import { HalalReviewForm } from "./halal-review-form";
import { fetchLevels, invalidateLevelsCache, peekLevelsCache } from "../../services/http/levels-cache";

type Tone = "good" | "warn" | "bad" | "neutral";
const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const pct = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const TONE: Record<Tone, string> = {
  good: "border-emerald-300/30 bg-emerald-300/10 text-emerald-100",
  warn: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  bad: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  neutral: "border-white/10 bg-white/5 text-slate-200",
};
const DOT: Record<Tone, string> = { good: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", neutral: "bg-slate-500" };
const STATUS: Record<ZoneStatus, { label: string; short: string; tone: Tone; advice: string }> = {
  STUDY_ONLY: { label: "ศึกษาเท่านั้น", short: "ยังไม่ซื้อ", tone: "bad", advice: "ตอนนี้ไม่ควรวางแผนซื้อ ดูเพื่อเรียนรู้ได้" },
  WAIT_CONFIRMATION: { label: "รอยืนยัน", short: "รอก่อน", tone: "warn", advice: "เฝ้าดูได้ แต่ยังมีเงื่อนไขที่ต้องรอให้ผ่าน" },
  PLAN_ELIGIBLE: { label: "ผ่านเช็กลิสต์", short: "วางแผนได้", tone: "good", advice: "วางแผนต่อได้ — ยังต้องคุมจำนวนหุ้นและจุดตัดขาดทุน" },
};
const RAW: Record<RawStage, string> = { S1: "1 ฐาน", S2: "2 ขึ้น", S3: "3 ยอด", S4: "4 ลง", T12: "1→2", T34: "3→4", RANGE: "ออกข้าง", CONFLICT: "ราคาสวนเส้น" };
const SIGNAL: Record<NewsSignal, { label: string; tone: Tone }> = {
  NEGATIVE_EVENT: { label: "เหตุการณ์ลบ", tone: "bad" }, NEGATIVE_PRICE_ACTION: { label: "ราคาร่วง", tone: "bad" }, NEGATIVE_COMMENTARY: { label: "ความเห็นลบ", tone: "warn" },
  POSITIVE_EVENT: { label: "เหตุการณ์บวก", tone: "good" }, POSITIVE_COMMENTARY: { label: "ความเห็นบวก", tone: "neutral" }, MIXED: { label: "ผสม", tone: "warn" },
  SPLIT: { label: "แตกหุ้น", tone: "neutral" }, UNASSESSED: { label: "ประเมินไม่ได้", tone: "neutral" },
};
const NEWS_STATUS: Record<NewsRiskStatus, { label: string; tone: Tone }> = {
  NEGATIVE_EVENT: { label: "มีเหตุการณ์ลบ", tone: "bad" }, NEGATIVE_PRESSURE: { label: "เอียงลบ", tone: "warn" }, POSITIVE_EVENT: { label: "มีข่าวดี", tone: "good" },
  MIXED: { label: "ผสม", tone: "neutral" }, NO_CLEAR_SIGNAL: { label: "ประเมินไม่ได้", tone: "warn" }, NO_RECENT_NEWS: { label: "ไม่มีข่าว 7 วัน", tone: "neutral" }, UNAVAILABLE: { label: "ดึงไม่ได้", tone: "warn" },
};

function stageTitle(stage: StageResult | null) {
  if (!stage || stage.status !== "ready") return "ประเมินไม่ได้";
  if (stage.label === "TRANSITION") return `กำลังเปลี่ยน ${stage.transition?.from ?? "?"}→${stage.transition?.to ?? "?"}`;
  const names = { 1: "สร้างฐาน", 2: "ขาขึ้น", 3: "ทำยอด", 4: "ขาลง" } as const;
  return `Stage ${stage.stage} ${names[stage.stage!]}${stage.confirmed ? "" : " (รอยืนยัน)"}`;
}
const stageTone = (stage: StageResult | null): Tone => !stage || stage.status !== "ready" ? "warn" : stage.posture === "BLOCK" ? "bad" : stage.posture === "ALLOW" ? "good" : "warn";
function earningsTile(earnings: EarningsOutlook): { value: string; tone: Tone } {
  if (earnings.level === "IMMINENT") return { value: "ออกเร็ว ๆ นี้!", tone: "bad" };
  if (earnings.level === "SOON") return { value: `อีก ${earnings.daysUntil} วัน`, tone: "warn" };
  if (earnings.level === "UNKNOWN") return { value: "ไม่ทราบ", tone: "warn" };
  if (earnings.level === "RECENT") return { value: "เพิ่งออก", tone: "warn" };
  return { value: `อีก ~${earnings.daysUntil} วัน`, tone: "good" };
}
function fedTile(fed: PriceZonesResponse["fed"] | undefined): { value: string; tone: Tone } {
  if (!fed || fed.level === "UNKNOWN") return { value: "ไม่ทราบ", tone: "warn" };
  const days = fed.nextEnd ? Math.round((Date.parse(fed.nextEnd + "T12:00:00Z") - Date.now()) / 86_400_000) : null;
  if (fed.level === "TODAY") return { value: "วันนี้!", tone: "bad" };
  if (fed.level === "IMMINENT") return { value: `อีก ${Math.max(0, days ?? 0)} วัน`, tone: "bad" };
  return { value: days !== null ? `อีก ~${Math.max(0, days)} วัน` : "ไม่ใกล้", tone: fed.level === "SOON" ? "warn" : "good" };
}
function halalTile(halal: PriceZonesResponse["halal"], ready: boolean): { value: string; tone: Tone } {
  if (ready) return { value: "ผ่านเบื้องต้น", tone: "good" };
  if (halal.status === "FAIL") return { value: "ไม่ผ่าน", tone: "bad" };
  if (halal.status === "REVIEW_REQUIRED") return { value: "ต้องตรวจเพิ่ม", tone: "warn" };
  return { value: "ไม่มีผล", tone: "warn" };
}

function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${TONE[tone]}`}><span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />{children}</span>;
}
function Tile({ label, value, tone, hint }: { label: string; value: string; tone: Tone; hint?: string }) {
  return <div className={`rounded-xl border p-3 ${TONE[tone]}`}>
    <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><span className={`h-2 w-2 rounded-full ${DOT[tone]}`} />{label}</p>
    <p className="mt-1 text-sm font-bold leading-5">{value}</p>
    {hint ? <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p> : null}
  </div>;
}

function Verdict({ result }: { result: PriceZonesResponse }) {
  const assessment = result.assessment!;
  const status = STATUS[assessment.overall];
  const news = NEWS_STATUS[result.news.status];
  const earnings = earningsTile(result.earnings);
  const halal = halalTile(result.halal, result.halalReady);
  return <section className={`rounded-2xl border p-4 ${TONE[status.tone]}`}>
    <p className="text-[11px] uppercase tracking-wide text-slate-400">สรุปตอนนี้</p>
    <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1"><p className="text-2xl font-bold text-white">{status.short}</p><Pill tone={status.tone}>{status.label}</Pill></div>
    <p className="mt-1 text-sm text-slate-200">{status.advice}</p>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <Tile label="แนวโน้มหุ้น" value={stageTitle(result.stage)} tone={stageTone(result.stage)} hint="เส้น 30 สัปดาห์" />
      <Tile label="ตลาดรวม SPY" value={stageTitle(result.marketStage)} tone={stageTone(result.marketStage) === "bad" ? "warn" : stageTone(result.marketStage)} />
      <Tile label="ข่าว 7 วัน" value={news.label} tone={news.tone} hint={result.news.directCount ? `${result.news.directCount} ข่าวที่พูดถึงโดยตรง` : undefined} />
      <Tile label="ประกาศงบ" value={earnings.value} tone={earnings.tone} hint={result.earnings.nextDate ? `${result.earnings.status === "SCHEDULED" ? "" : "~"}${result.earnings.nextDate}` : undefined} />
      <Tile label="ประชุม Fed" value={fedTile(result.fed).value} tone={fedTile(result.fed).tone} hint={result.fed?.nextEnd ? `ประกาศ ${result.fed.nextEnd}` : undefined} />
      <Tile label="Halal (SEC)" value={halal.value} tone={halal.tone} hint="ตรวจเองอีกครั้ง" />
    </div>
    {assessment.blockers.length ? <div className="mt-4"><p className="text-sm font-bold text-rose-200">ทำไมยังไม่ควรซื้อ</p><ul className="mt-1 space-y-1 text-sm leading-6 text-rose-50">{assessment.blockers.map((line) => <li key={line}>• {line}</li>)}</ul></div> : null}
    {assessment.cautions.length ? <div className="mt-3"><p className="text-sm font-bold text-amber-200">{assessment.blockers.length ? "และยังต้องระวัง" : "ต้องรอ / ระวัง"}</p><ul className="mt-1 space-y-1 text-sm leading-6 text-amber-50">{assessment.cautions.map((line) => <li key={line}>• {line}</li>)}</ul></div> : null}
    {assessment.waitFor?.length ? <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-3">
      <p className="text-sm font-bold text-white">ก่อนจะพิจารณาซื้อ ต้องรอให้เกิดสิ่งเหล่านี้</p>
      <ol className="mt-2 space-y-1.5">{assessment.waitFor.map((line, index) => <li key={line} className="flex gap-2 text-sm leading-6 text-slate-100"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 text-[11px] text-slate-300">{index + 1}</span>{line}</li>)}</ol>
      <p className="mt-2 text-[11px] text-slate-400">ระบบจะเช็กให้ใหม่ทุกครั้งที่เปิดหน้านี้ — เมื่อข้อไหนผ่าน ข้อนั้นจะหายไปเอง</p>
    </div> : null}
    {assessment.notes.length ? <details className="mt-3 text-xs leading-5 text-slate-300"><summary className="cursor-pointer text-slate-400">ข้อมูลประกอบอื่น ๆ ({assessment.notes.length})</summary>{assessment.notes.map((line) => <p key={line} className="mt-1">• {line}</p>)}</details> : null}
    <p className="mt-3 text-[11px] leading-5 text-slate-400">เครื่องมือการศึกษา ไม่ใช่คำแนะนำลงทุน · “ผ่านเช็กลิสต์” ไม่ได้แปลว่าราคาจะขึ้น · ระบบไม่ส่งคำสั่งซื้อขาย</p>
  </section>;
}

function ZoneCard({ zone, evidence }: { zone: ZoneVerdict; evidence: string[] }) {
  const status = STATUS[zone.status];
  return <div className="rounded-xl border border-sky-300/15 bg-sky-300/5 p-3">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-300">โซนรับ {zone.index}</p><Pill tone={status.tone}>{status.label}</Pill></div>
    <p className="mt-1 text-lg font-bold text-sky-100">{money(zone.low)} – {money(zone.high)}</p>
    <p className="text-xs text-slate-400">ต่ำกว่าราคา {zone.distancePct.toFixed(1)}% · {zone.distanceAtr.toFixed(1)} เท่าของการแกว่งต่อวัน (ATR)</p>
    <p className="mt-2 text-xs text-slate-200">{zone.reactionNote}</p>
    {zone.confluence.length ? <p className="mt-1 text-xs text-sky-200">✓ {zone.confluence.join(" · ")}</p> : null}
    <details className="mt-2 text-[11px] leading-5 text-slate-400"><summary className="cursor-pointer">เหตุผลและราคาต้นทาง</summary>{zone.reasons.map((line) => <p key={line}>• {line}</p>)}<div className="mt-1 border-t border-white/5 pt-1">{evidence.map((text) => <p key={text}>{text}</p>)}</div></details>
  </div>;
}

function CycleStrip({ position }: { position: number | null }) {
  const active = (stage: number) => position !== null && (position === stage || Math.abs(position - stage) === 0.5);
  return <div className="mt-3">
    <div className="grid grid-cols-4 gap-1">{CYCLE_STEPS.map((step) => {
      const here = active(step.stage);
      const tone = step.stage === 2 ? "border-emerald-300/40" : step.stage === 4 ? "border-rose-300/40" : "border-white/15";
      return <div key={step.stage} className={`rounded-lg border p-2 text-center ${here ? `${tone} bg-white/10` : "border-white/5 opacity-50"}`}>
        <p className={`text-lg font-bold ${step.stage === 2 ? "text-emerald-200" : step.stage === 4 ? "text-rose-200" : "text-slate-200"}`}>{step.stage}</p>
        <p className="text-xs font-bold text-slate-100">{step.name}</p>
        <p className="hidden text-[10px] leading-4 text-slate-400 sm:block">{step.hint}</p>
      </div>;
    })}</div>
    {position !== null ? <div className="relative mt-1 h-4"><span className="absolute -translate-x-1/2 text-xs text-white" style={{ left: `${(position - 0.5) * 25}%` }}>▲ อยู่ตรงนี้</span></div> : <p className="mt-1 text-xs text-slate-400">ตำแหน่งยังไม่ชัด</p>}
    <p className="text-[11px] text-slate-500">หุ้นมักวนตามลำดับ 1 → 2 → 3 → 4 แล้วกลับไป 1 ใหม่ แต่ละช่วงยาวไม่เท่ากัน อาจเป็นเดือนหรือเป็นปี</p>
  </div>;
}

function StageDetails({ stage, relative }: { stage: StageResult; relative: PriceZonesResponse["relative"] }) {
  const plain = explainStage(stage, relative);
  return <div className="rounded-xl border border-white/[.08] bg-[#141b26]/60 p-3.5 text-xs">
    <p className="text-[11px] font-semibold text-slate-400">ภาพใหญ่: วงจรหุ้น (รายสัปดาห์)</p>
    {stage.status !== "ready" || !plain ? <p className="mt-1.5 text-amber-200">{stage.status !== "ready" ? stage.reason : "ประเมินไม่ได้"}</p> : <>
      <p className="mt-1 text-sm font-bold text-white">{plain.headline}</p>
      <p className="mt-0.5 text-xs text-slate-400">{plain.meaning}</p>
      <CycleStrip position={plain.cyclePosition} />
      <details className="mt-2.5 border-t border-white/[.06] pt-2 text-slate-400">
        <summary className="cursor-pointer font-medium text-slate-300 hover:text-white">ดูเหตุผล · 8 สัปดาห์ย้อนหลัง · ตัวเลขเทคนิค ▾</summary>
        <p className="mt-2.5 font-bold text-slate-200">ดูจากอะไร</p>
        <ul className="mt-1 space-y-1">{plain.facts.map((fact) => <li key={fact.text} className="flex gap-2 text-xs leading-5 text-slate-200"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[fact.tone]}`} />{fact.text}</li>)}</ul>
        <p className="mt-2.5 font-bold text-slate-200">ต้องดูอะไรต่อ</p>
        <ul className="mt-1 space-y-1 text-xs leading-5 text-slate-300">{plain.watch.map((line) => <li key={line}>• {line}</li>)}</ul>
        <p className="mt-2.5 font-bold text-slate-200">8 สัปดาห์ที่ผ่านมา</p>
        <div className="mt-1 flex flex-wrap gap-1">{plain.weeks.map((week) => <span key={week.weekStart} className={`rounded px-2 py-1 text-[11px] ${TONE[week.tone]}`}>{new Date(week.weekStart + "T12:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short" })} · {week.label}</span>)}</div>
        <p className="mt-3 text-slate-500">สัปดาห์ที่จบแล้วล่าสุด เริ่ม {stage.asOfWeek} · ผลจัดแบบเดิม: {stageTitle(stage)}</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["ปิดรายสัปดาห์", money(stage.weeklyClose)], ["เส้น 30 สัปดาห์", money(stage.ma30)], ["ห่างเส้น", pct(stage.distanceFromMaPct)], ["เส้นเปลี่ยน 4 สัปดาห์", pct(stage.ma30SlopePct)],
            ["EMA200 รายวัน", stage.ema200 === null ? "ข้อมูลไม่พอ" : money(stage.ema200)], ["จากจุดสูง 52 สัปดาห์", pct(stage.fromHighPct)], ["สูง / ต่ำ 52 สัปดาห์", `${money(stage.high52w)} / ${money(stage.low52w)}`],
            ["13 สัปดาห์ หุ้น vs SPY", relative ? `${pct(relative.stockReturnPct)} vs ${pct(relative.benchmarkReturnPct)}` : "—"]].map(([label, value]) => <div key={label} className="rounded-lg bg-white/5 p-2"><p className="text-[11px] text-slate-500">{label}</p><p className="font-bold text-slate-100">{value}</p></div>)}
        </div>
        <p className="mt-2 leading-5">ตามกฎ: {stage.changeConditions.join(" · ")}</p>
        <p className="mt-1 leading-5">สัปดาห์ละเอียด: {stage.history.map((week) => `${week.weekStart.slice(5)} ${RAW[week.raw]} (เส้น ${pct(week.slopePct)})`).join(" · ")}</p>
        {stage.reasons.map((line) => <p key={line} className="leading-5">• {line}</p>)}
      </details>
    </>}
  </div>;
}

function NewsDetails({ news }: { news: NewsRiskSummary }) {
  const status = NEWS_STATUS[news.status];
  return <details className="rounded-xl border border-white/10 p-3 text-xs">
    <summary className="cursor-pointer text-sm font-bold text-white">ข่าว 7 วัน · {status.label}</summary>
    <p className="mt-2 text-slate-200">{news.summary}</p>
    {news.mentionCount ? <p className="mt-1 text-slate-500">ไม่นับ {news.mentionCount} ข่าวที่แค่กล่าวถึงร่วมกับบริษัทอื่น</p> : null}
    <ul className="mt-2 space-y-2">{news.items.map((item) => <li key={item.sourceUrl + item.headline} className="rounded-lg bg-white/5 p-2">
      <div className="flex flex-wrap items-center gap-2"><Pill tone={SIGNAL[item.signal].tone}>{SIGNAL[item.signal].label}</Pill><span className="text-slate-500">{item.direct ? "" : "กล่าวถึงร่วม · "}{item.source} · {new Date(item.publishedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}</span></div>
      <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-sm text-emerald-300 underline-offset-2 hover:underline">{item.headline}</a>
      <p className="mt-0.5 text-slate-400">{item.note}{item.matched.length ? ` · พบคำว่า: ${item.matched.join(", ")}` : ""}</p>
    </li>)}</ul>
    <p className="mt-2 leading-5 text-slate-500">อ่านเฉพาะพาดหัว ไม่ใช่ AI แหล่งข่าวฟรีครอบคลุมไม่ครบ — “ไม่พบข่าวลบ” ไม่ได้แปลว่าไม่มีข่าวลบ</p>
  </details>;
}

export function PriceZonesPanel({
  ticker,
  embedded = false,
  onLevelsLoaded,
}: {
  ticker: string;
  embedded?: boolean;
  onLevelsLoaded?: (data: PriceZonesResponse | null) => void;
}) {
  const [mode, setMode] = useState<"day" | "swing">("swing"); const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PriceZonesResponse | null>(() => (typeof window === "undefined" ? null : peekLevelsCache(ticker, "swing")));
  const [loading, setLoading] = useState(() => (typeof window === "undefined" ? true : !peekLevelsCache(ticker, "swing")));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const force = revision > 0;
    fetchLevels(ticker, mode, { force, signal: controller.signal })
      .then((data) => { setResult(data); setError(null); onLevelsLoaded?.(data); })
      .catch((e) => { if (e.name !== "AbortError") setError("แหล่งข้อมูลยังไม่พร้อม กรุณาลองใหม่"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [ticker, mode, revision, onLevelsLoaded]);
  const zones = result?.zones; const assessment = result?.assessment;
  const verdicts = new Map(assessment?.zones.map((zone) => [zone.index, zone]));
  const reload = (next?: "day" | "swing") => {
    const nextMode = next ?? mode;
    if (next) {
      const cached = peekLevelsCache(ticker, nextMode);
      setMode(next); setError(null); setResult(cached); setLoading(!cached);
    } else {
      invalidateLevelsCache(ticker);
      setLoading(true); setError(null); setResult(null); setRevision((n) => n + 1);
    }
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-slate-400">{ticker} · {mode === "swing" ? "ถือหลายวัน (กราฟวัน)" : "ระหว่างวัน (กราฟ 5 นาที)"}</p>
      <div className="flex gap-1.5">
        {(["swing", "day"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => { if (mode !== value) reload(value); }}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${mode === value ? "border-emerald-400/45 bg-emerald-400/15 text-emerald-100" : "border-white/10 text-slate-400 hover:text-slate-200"}`}
          >
            {value === "swing" ? "ถือหลายวัน" : "ระหว่างวัน"}
          </button>
        ))}
        <button type="button" onClick={() => reload()} disabled={loading} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-50">
          ↻
        </button>
      </div>
    </div>
    {loading ? <p className="rounded-xl border border-white/[.08] p-5 text-sm text-slate-400">กำลังตรวจ Stage, ตลาด, ข่าว, วันงบ และคำนวณโซน…</p> : error ? <p className="text-sm text-amber-300">{error}</p> : null}

    {/* Support & Resistance Zones come first right underneath the Chart so users compare chart & zones directly */}
    {zones?.status === "insufficient" ? <p className="text-amber-200">{zones.reason}</p> : zones?.status === "ready" && result ? (
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-bold text-white">โซนรับและแนวต้านจากกราฟ</p>
          <p className="text-xs text-slate-400">ราคาอ้างอิง <strong className="text-slate-100">{money(zones.referencePrice)}</strong> · ATR {money(zones.atr)} ({(zones.atr / zones.referencePrice * 100).toFixed(1)}%)</p>
        </div>
        {result.meta.status === "STALE_CACHE" ? <p className="text-xs text-rose-300">ข้อมูลเก่า — แสดงย้อนหลังเท่านั้น</p> : null}
        <div className="grid gap-2.5 md:grid-cols-3">
          {zones.supports.length ? zones.supports.map((zone, index) => {
            const verdict = verdicts.get(index + 1);
            return verdict ? <ZoneCard key={index} zone={verdict} evidence={zone.evidence} /> : null;
          }) : <p className="text-xs text-slate-400">ยังไม่พบโซนรับที่แยกชัดเจนใต้ราคาปัจจุบัน</p>}
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {zones.resistances.length ? zones.resistances.map((zone, index) => (
            <span key={index} className="rounded-lg border border-emerald-400/20 bg-emerald-400/[.06] px-2.5 py-1 text-emerald-100">
              แนวต้าน {index + 1}: {money(zone.low)}–{money(zone.high)} <span className="text-slate-400">(+{((zone.low - zones.referencePrice) / zones.referencePrice * 100).toFixed(1)}%)</span>
            </span>
          )) : <span className="text-slate-400">ราคาอยู่เหนือแนวต้านที่พบในข้อมูลชุดนี้</span>}
        </div>
        <p className="text-xs text-rose-300/90">จุดโครงสร้างเสีย: {zones.invalidation ? `ต่ำกว่า ${money(zones.invalidation)}` : "ไม่มีระดับภายใน 20% ใต้ราคา"}</p>
      </section>
    ) : null}

    {result && assessment ? <Verdict result={result} /> : null}
    {!embedded && result ? <HalalReviewForm key={ticker} ticker={ticker} halal={result.halal} onSaved={() => { invalidateLevelsCache(ticker); setRevision((n) => n + 1); }} /> : null}
    {zones?.status === "ready" && result && assessment?.zones.length ? <ZonePositionPlanner ticker={ticker} mode={mode} zones={zones} verdicts={assessment.zones} stageText={stageTitle(result.stage)} overall={assessment.overall} /> : null}
    {result ? <StageDetails stage={result.stage} relative={result.relative} /> : null}
    {!embedded && result ? <NewsDetails news={result.news} /> : null}
    {zones?.status === "ready" ? (
      <details className="rounded-xl border border-white/[.07] p-3 text-xs leading-5 text-slate-400">
        <summary className="cursor-pointer text-slate-400 hover:text-slate-200">สูตรหาโซนและสถานะทำงานอย่างไร ▾</summary>
        <p className="mt-2">โซนรับมาจากจุดต่ำเฉพาะบริเวณ (ต่ำกว่า 2 แท่งซ้ายและขวา) และจุดต่ำสุด 20/60 แท่ง รวมระดับที่ใกล้กันเป็นช่วงด้วย ATR ไม่ใช่ราคาเป้าหมายของนักวิเคราะห์</p>
        <p className="mt-1">{zones.method}</p>
      </details>
    ) : null}
    {result ? <SourceMeta meta={result.meta} /> : null}
  </div>;
}
