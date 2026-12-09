"use client";
import { useState } from "react";
import type { ChartPattern } from "../../lib/chart-patterns";
import { GUIDE_CATEGORY, PATTERN_GUIDE, type GuideCategory, type PatternGuideEntry } from "../../lib/pattern-guide";
import { PATTERN_TEST_META, PATTERN_TEST_RESULTS } from "../../lib/pattern-backtest-results";
import type { PatternStat } from "../../lib/pattern-backtest";

type Filter = "ALL" | GuideCategory | "FOUND";
const BIAS = {
  UP: { text: "▲", line: "#34d399", chip: "bg-emerald-400/15 text-emerald-200" },
  DOWN: { text: "▼", line: "#fb7185", chip: "bg-rose-400/15 text-rose-200" },
  BOTH: { text: "◆", line: "#a78bfa", chip: "bg-violet-400/15 text-violet-200" },
} as const;

/** Test results for the direction(s) the textbook expects: up, down, or both for two-way patterns. */
function statsFor(entry: PatternGuideEntry): PatternStat[] {
  if (!entry.detect) return [];
  return PATTERN_TEST_RESULTS.filter((s) => s.kind === entry.detect && (entry.bias === "BOTH" || s.direction === entry.bias));
}
const MIN_SIGNALS = 30;

function StatBar({ stat, showDirection }: { stat: PatternStat; showDirection: boolean }) {
  const edge = stat.hitPct - stat.baselinePct;
  const color = stat.signals < MIN_SIGNALS ? "bg-slate-500" : edge >= 3 ? "bg-emerald-400" : edge <= -3 ? "bg-rose-400" : "bg-amber-300";
  return <div className="mt-1.5">
    <div className="flex justify-between text-[10px] text-slate-500"><span>{showDirection ? (stat.direction === "UP" ? "ทะลุขึ้น · " : "หลุดลง · ") : ""}ทดสอบ {stat.signals} ครั้ง</span><span className="font-bold text-slate-200">{stat.hitPct}%</span></div>
    <div className="relative mt-0.5 h-1.5 rounded-full bg-white/10">
      <span className={`absolute left-0 top-0 h-1.5 rounded-full ${color}`} style={{ width: `${stat.hitPct}%` }} />
      <span className="absolute -top-0.5 h-2.5 w-0.5 bg-white" style={{ left: `${stat.baselinePct}%` }} title={`เข้าแบบสุ่ม ${stat.baselinePct}%`} />
    </div>
  </div>;
}

function Sketch({ entry }: { entry: PatternGuideEntry }) {
  const color = BIAS[entry.bias].line;
  const id = `arrow-${entry.id}`;
  return <svg viewBox="0 0 120 80" className="h-24 w-full" aria-hidden>
    <defs><marker id={id} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill={color} /></marker></defs>
    {entry.sketch.guides.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#a78bfa" strokeWidth="1.2" strokeDasharray="3 3" />)}
    <polyline points={entry.sketch.path.map((p) => p.join(",")).join(" ")} fill="none" stroke="#e2e8f0" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    {entry.sketch.arrows.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth="2.4" strokeLinecap="round" markerEnd={`url(#${id})`} />)}
  </svg>;
}

/** Beginner guide to classic chart patterns; marks the ones the chart above shows right now. */
export function PatternGuide({ found, ticker }: { found: ChartPattern[]; ticker: string | null }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [open, setOpen] = useState<string | null>(null);
  const foundByKind = new Map(found.map((p) => [p.kind, p]));
  const isFound = (entry: PatternGuideEntry) => entry.detect !== undefined && foundByKind.has(entry.detect);
  const list = PATTERN_GUIDE.filter((e) => filter === "ALL" || (filter === "FOUND" ? isFound(e) : e.category === filter));
  const counts = { REVERSAL: 0, CONTINUATION: 0, BILATERAL: 0 } as Record<GuideCategory, number>;
  PATTERN_GUIDE.forEach((e) => { counts[e.category] += 1; });
  const foundCount = PATTERN_GUIDE.filter(isFound).length;
  const selected = PATTERN_GUIDE.find((e) => e.id === open) ?? null;
  const tabs: { key: Filter; label: string; count?: number }[] = [
    { key: "ALL", label: "ทั้งหมด" }, { key: "REVERSAL", label: "กลับตัว" }, { key: "CONTINUATION", label: "ไปต่อ" }, { key: "BILATERAL", label: "สองทาง" }, { key: "FOUND", label: "เจอตอนนี้", count: foundCount },
  ];

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <p className="flex-1 text-xs leading-5 text-slate-400">รูปทรงราคาคลาสสิกที่เทรดเดอร์ทั่วโลกใช้ พร้อมภาพร่าง ความหมาย และวิธีวางแผนตามตำรา · กดการ์ดเพื่อดูรายละเอียด{ticker ? ` · ป้าย “เจอตอนนี้” มาจากกราฟ ${ticker} ด้านบนตามช่วงเวลาที่เลือก` : ""}</p>
      <div className="flex gap-2 text-center">
        {(Object.keys(counts) as GuideCategory[]).map((c) => <div key={c} className="rounded-lg border border-white/8 px-3 py-1.5"><p className="text-lg font-bold text-white">{counts[c]}</p><p className="text-[10px] text-slate-500">{GUIDE_CATEGORY[c]}</p></div>)}
        <div className="rounded-lg border border-emerald-300/30 bg-emerald-400/5 px-3 py-1.5"><p className="text-lg font-bold text-emerald-200">{foundCount}</p><p className="text-[10px] text-emerald-300/80">เจอตอนนี้</p></div>
      </div>
    </div>
    <div className="flex flex-wrap gap-1 rounded-xl border border-white/8 p-1 text-xs" role="group" aria-label="กรองรูปแบบกราฟ">
      {tabs.map((tab) => <button key={tab.key} type="button" aria-pressed={filter === tab.key} onClick={() => setFilter(tab.key)} className={`rounded-lg px-3 py-1.5 ${filter === tab.key ? "bg-amber-300 font-bold text-slate-950" : "text-slate-400 hover:bg-white/5"}`}>
        {tab.label}{tab.count !== undefined ? <span className="ml-1 rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-white">{tab.count}</span> : null}
      </button>)}
    </div>

    {selected ? <div className="grid gap-4 rounded-xl border border-amber-300/30 bg-amber-300/5 p-4 md:grid-cols-[200px_minmax(0,1fr)]">
      <div className="rounded-lg bg-[#0b0f16] p-2"><Sketch entry={selected} /></div>
      <div className="space-y-2 text-xs leading-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-base font-bold text-white">{selected.name}</p><span className="text-slate-500">{selected.english}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${BIAS[selected.bias].chip}`}>{GUIDE_CATEGORY[selected.category]} {BIAS[selected.bias].text}</span>
          <button type="button" onClick={() => setOpen(null)} className="ml-auto rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-slate-300">ปิด</button>
        </div>
        <p className="text-slate-200">{selected.summary}</p>
        <p><strong className="text-sky-300">วางแผนตามตำรา:</strong> <span className="text-slate-300">{selected.plan}</span></p>
        <p><strong className="text-amber-300">ระวัง:</strong> <span className="text-slate-300">{selected.watch}</span></p>
        {statsFor(selected).length ? <div className="rounded-lg border border-white/8 p-2">
          <p className="font-bold text-slate-200">ผลทดสอบย้อนหลัง ({PATTERN_TEST_META.stocks} หุ้น · {PATTERN_TEST_META.range})</p>
          {statsFor(selected).map((stat) => <p key={stat.direction} className="text-slate-300">{stat.direction === "UP" ? "ทะลุขึ้น" : "หลุดลง"}: {stat.signals} ครั้ง · ราคาไปถึง 1R ก่อนโดนจุดตัด <strong className="text-white">{stat.hitPct}%</strong> เทียบเข้าแบบสุ่ม {stat.baselinePct}% → <span className={stat.hitPct - stat.baselinePct >= 3 ? "text-emerald-300" : stat.hitPct - stat.baselinePct <= -3 ? "text-rose-300" : "text-amber-200"}>{stat.hitPct - stat.baselinePct >= 3 ? "ดีกว่าสุ่ม" : stat.hitPct - stat.baselinePct <= -3 ? "แย่กว่าสุ่ม" : "พอ ๆ กับสุ่ม"} {(stat.hitPct - stat.baselinePct).toFixed(1)} จุด</span>{stat.signals < MIN_SIGNALS ? " · สัญญาณน้อย เชื่อถือได้น้อย" : ""}</p>)}
        </div> : null}
        {selected.detect && foundByKind.has(selected.detect) ? <p className="rounded-lg bg-emerald-400/10 p-2 text-emerald-200">เจอในกราฟ {ticker ?? ""} ตอนนี้ · {foundByKind.get(selected.detect)!.statusText}</p>
          : selected.detect ? <p className="text-slate-500">ระบบตรวจหารูปแบบนี้อัตโนมัติได้ · ตอนนี้ยังไม่พบในกราฟด้านบน</p>
            : <p className="text-slate-500">รูปแบบนี้ระบบยังไม่ตรวจอัตโนมัติ — ใช้ภาพร่างนี้เทียบกับกราฟด้วยตาเอง</p>}
      </div>
    </div> : null}

    {list.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {list.map((entry) => {
        const hit = isFound(entry);
        return <button key={entry.id} type="button" onClick={() => setOpen(open === entry.id ? null : entry.id)} aria-expanded={open === entry.id}
          className={`relative rounded-xl border p-3 text-left transition hover:border-white/25 ${open === entry.id ? "border-amber-300/50" : hit ? "border-emerald-300/40" : "border-white/8"} bg-white/[.02]`}>
          {hit ? <span className="absolute right-2 top-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">● เจอตอนนี้</span> : null}
          <div className="rounded-lg bg-[#0b0f16] p-1"><Sketch entry={entry} /></div>
          <p className="mt-2 text-sm font-bold text-white"><span className="mr-1 text-xs text-slate-500">{PATTERN_GUIDE.indexOf(entry) + 1}</span>{entry.name}</p>
          <p className="text-[11px] text-slate-500">{entry.english}</p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${BIAS[entry.bias].chip}`}>{GUIDE_CATEGORY[entry.category]} {BIAS[entry.bias].text}</span>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-400">{entry.summary}</p>
          {statsFor(entry).map((stat) => <StatBar key={stat.direction} stat={stat} showDirection={entry.bias === "BOTH"} />)}
          {entry.detect && !statsFor(entry).length && PATTERN_TEST_RESULTS.length ? <p className="mt-1.5 text-[10px] text-slate-600">ทดสอบแล้วสัญญาณไม่พอ</p> : null}
        </button>;
      })}
    </div> : <p className="text-sm text-slate-400">ตอนนี้ยังไม่พบรูปแบบในกราฟด้านบน — ลองเปลี่ยนช่วงเวลาเป็น 3 หรือ 6 เดือน</p>}
    <p className="text-[11px] leading-5 text-slate-500">{PATTERN_TEST_RESULTS.length ? <>แถบผลทดสอบ = % ที่ราคาไปถึงเป้า 1R (= {PATTERN_TEST_META.riskAtr}×ATR14) ก่อนโดนจุดตัด 1R ภายใน {PATTERN_TEST_META.maxBars} วันหลังทะลุ · ขีดขาว = เข้าแบบสุ่มด้วยกติกาเดียวกัน · เขียว = ดีกว่าสุ่ม แดง = แย่กว่า เทา = สัญญาณน้อยกว่า {MIN_SIGNALS} ครั้ง · ทดสอบเฉพาะ 8 แบบที่ระบบตรวจเองได้ บนกราฟรายวัน {PATTERN_TEST_META.stocks} หุ้นย้อนหลัง {PATTERN_TEST_META.range} (รายชื่อเลือกจากวันนี้ จึงมองโลกดีเกินจริง) · </> : "ยังไม่มีผลทดสอบย้อนหลัง · "}รูปแบบกราฟเป็นการตีความ ไม่ได้เป็นไปตามตำราทุกครั้ง · ใช้ประกอบกับ Stage ภาพใหญ่ โซนรับ และจุดตัดขาดทุนเสมอ · ไม่ใช่คำแนะนำการลงทุน</p>
  </div>;
}
