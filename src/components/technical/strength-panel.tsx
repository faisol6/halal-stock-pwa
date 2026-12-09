"use client";
import { useEffect, useState } from "react";
import { HORIZONS, STRENGTH_VERDICT, type Returns, type StrengthView } from "../../lib/relative-strength";

interface Response { view: StrengthView | null; sector: { symbol: string; label: string } | null; message: string | null }
const TONE = { STRONGER: "bg-emerald-400/15 text-emerald-200", WEAKER: "bg-rose-400/15 text-rose-200", INLINE: "bg-white/10 text-slate-200", UNKNOWN: "bg-white/10 text-slate-400" } as const;
const cell = (value: number | undefined) => value === undefined ? <span className="text-slate-600">—</span> : <span className={value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-slate-300"}>{value > 0 ? "+" : ""}{value.toFixed(1)}%</span>;

function RsSparkline({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value), min = Math.min(...values, 100), max = Math.max(...values, 100);
  const x = (i: number) => (i / (points.length - 1)) * 300, y = (v: number) => 70 - ((v - min) / (max - min || 1)) * 64;
  const last = points.at(-1)!.value;
  return <svg viewBox="0 0 300 76" className="h-20 w-full" preserveAspectRatio="none" role="img" aria-label="เส้น RS เทียบ SPY">
    <line x1="0" x2="300" y1={y(100)} y2={y(100)} stroke="#475569" strokeDasharray="4 4" strokeWidth="1" />
    <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke={last >= 100 ? "#34d399" : "#fb7185"} strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}

/** One stock against SPY, QQQ and its sector ETF over 1 week to 1 year. */
export function StrengthPanel({ ticker }: { ticker: string }) {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/live/strength?${new URLSearchParams({ symbol: ticker })}`, { signal: controller.signal })
      .then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body?.message ?? "โหลดไม่สำเร็จ"); setData(body); })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => controller.abort();
  }, [ticker]);
  if (error) return <p className="text-sm text-amber-300">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">กำลังเทียบกับ SPY และกลุ่มอุตสาหกรรม…</p>;
  const v = data.view;
  if (!v) return <p className="text-sm text-amber-300">{data.message}</p>;
  const rows: { label: string; returns: Returns; strong?: boolean }[] = [{ label: v.ticker, returns: v.stock, strong: true }, ...v.benchmarks.map((b) => ({ label: b.label, returns: b.returns }))];
  const spy = v.benchmarks.find((b) => b.symbol === "SPY")?.returns ?? {};
  return <div className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${TONE[v.verdict]}`}>{STRENGTH_VERDICT[v.verdict]}</span>
      <span className="text-[11px] text-slate-500">ตัดสินจาก 3 และ 6 เดือนเทียบ SPY (ต่างเกิน 5 จุด)</span>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-xs">
      <thead><tr className="text-left text-[11px] text-slate-500"><th className="py-1 font-normal">เทียบกับ</th>{HORIZONS.map((h) => <th key={h.key} className="py-1 text-right font-normal">{h.label}</th>)}</tr></thead>
      <tbody>
        {rows.map((row) => <tr key={row.label} className={`border-t border-white/5 ${row.strong ? "font-bold" : ""}`}><td className="py-1.5 text-slate-200">{row.label}</td>{HORIZONS.map((h) => <td key={h.key} className="py-1.5 text-right font-mono">{cell(row.returns[h.key])}</td>)}</tr>)}
        <tr className="border-t border-white/10 bg-white/[.03]"><td className="py-1.5 text-slate-300">ส่วนต่าง vs SPY</td>{HORIZONS.map((h) => <td key={h.key} className="py-1.5 text-right font-mono">{cell(v.stock[h.key] !== undefined && spy[h.key] !== undefined ? v.stock[h.key]! - spy[h.key]! : undefined)}</td>)}</tr>
      </tbody>
    </table></div>
    <div className="rounded-lg border border-white/8 p-2">
      <p className="text-[11px] text-slate-400">เส้น RS (ราคา {v.ticker} ÷ SPY) 6 เดือน · เส้นประ = เท่าตลาด · เหนือเส้นประ = ทำได้ดีกว่าตลาดนับจากต้นช่วง{v.rsTrend ? ` · เดือนล่าสุด ${v.rsTrend === "RISING" ? "ชันขึ้น ↗" : v.rsTrend === "FALLING" ? "ลง ↘" : "ทรงตัว →"}` : ""}</p>
      <RsSparkline points={v.rsLine} />
    </div>
    <ul className="space-y-1 text-xs leading-5 text-slate-300">{v.reading.map((line) => <li key={line}>• {line}</li>)}</ul>
    {data.message ? <p className="text-[11px] text-amber-300">{data.message}</p> : null}
    <p className="text-[10px] text-slate-500">ผลตอบแทนจากราคาปิดรายวัน (ไม่รวมปันผล) · กลุ่มอุตสาหกรรมเดาจากรหัส SIC ของ SEC อาจไม่ตรงกับที่ตลาดจัดกลุ่ม · ข้อมูลในอดีต ไม่ใช่คำแนะนำการลงทุน</p>
  </div>;
}
