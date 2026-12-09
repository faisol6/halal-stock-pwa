"use client";
import { useCallback, useEffect, useState } from "react";
import type { Returns, StrengthRankRow } from "../../lib/relative-strength";
import { useLocalData } from "./use-portfolio";

interface Response { rows: StrengthRankRow[]; spy: Returns | null; skipped: string[]; truncated: boolean }
const pct = (value: number | undefined | null) => value === undefined || value === null ? <span className="text-slate-600">—</span> : <span className={value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-slate-300"}>{value > 0 ? "+" : ""}{value.toFixed(1)}%</span>;
const TREND = { RISING: <span className="text-emerald-300">↗</span>, FALLING: <span className="text-rose-300">↘</span>, FLAT: <span className="text-slate-400">→</span> } as const;

async function fetchRanking(tickersKey: string): Promise<Response> {
  const query = new URLSearchParams({ view: "ranking", ...(tickersKey ? { tickers: tickersKey } : {}) });
  const r = await fetch(`/api/live/strength?${query.toString()}`);
  const body = await r.json();
  if (!r.ok) throw new Error(body?.message ?? "โหลดไม่สำเร็จ");
  return body;
}
const message = (e: unknown) => e instanceof Error ? e.message : "โหลดไม่สำเร็จ";

/** Ranks the browser-stored Watchlist stocks by how much each beat SPY over 3 months. */
export function StrengthRanking({ onSelect }: { onSelect: (ticker: string) => void }) {
  const local = useLocalData();
  const tickersKey = local.watchlist.slice(0, 40).join(",");
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!tickersKey) {
      setData({ rows: [], spy: null, skipped: [], truncated: false });
      return;
    }
    setLoading(true); setError(null);
    try { setData(await fetchRanking(tickersKey)); } catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, [tickersKey]);

  useEffect(() => {
    if (!tickersKey) return;
    let alive = true;
    fetchRanking(tickersKey).then((d) => { if (alive) setData(d); }).catch((e) => { if (alive) setError(message(e)); });
    return () => { alive = false; };
  }, [tickersKey]);

  if (!local.watchlist.length) return <p className="text-sm text-slate-400">ยังไม่มีหุ้นใน Watchlist — เพิ่มหุ้นก่อนเพื่อเทียบความแข็งแกร่งกับ SPY</p>;
  if (error) return <p className="text-sm text-amber-300">{error} <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>;
  if (!data) return <p className="text-sm text-slate-400">กำลังคำนวณจากราคาย้อนหลัง 1 ปีของหุ้นใน Watchlist…</p>;
  if (!data.spy) return <p className="text-sm text-amber-300">ไม่มีราคา SPY จริง — จัดอันดับไม่ได้</p>;

  const max = Math.max(5, ...data.rows.map((r) => Math.abs(r.vsSpy3M ?? 0)));
  return <div className="space-y-2 text-xs">
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
      <span>SPY: 1 เดือน {pct(data.spy["1M"])} · 3 เดือน {pct(data.spy["3M"])}</span>
      <button type="button" disabled={loading} onClick={() => void load()} className="ml-auto rounded-md border border-white/10 px-2 py-1 text-slate-300 disabled:opacity-50">{loading ? "กำลังโหลด…" : "รีเฟรช"}</button>
    </div>
    {data.rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[540px]">
      <thead><tr className="text-left text-[11px] text-slate-500"><th className="py-1 font-normal">#</th><th className="font-normal">หุ้น</th><th className="text-right font-normal">1 สัปดาห์</th><th className="text-right font-normal">1 เดือน</th><th className="text-right font-normal">3 เดือน</th><th className="text-right font-normal">6 เดือน</th><th className="pl-4 font-normal">เทียบ SPY (3 เดือน)</th><th className="font-normal">RS</th></tr></thead>
      <tbody>{data.rows.map((row, i) => {
        const d = row.vsSpy3M ?? 0, width = Math.min(50, Math.abs(d) / max * 50);
        return <tr key={row.ticker} className="border-t border-white/5 hover:bg-white/[.03]">
          <td className="py-1.5 text-slate-500">{i + 1}</td>
          <td><button type="button" onClick={() => onSelect(row.ticker)} className="font-bold text-sky-200 hover:underline">{row.ticker}</button></td>
          <td className="text-right font-mono">{pct(row.returns["1W"])}</td><td className="text-right font-mono">{pct(row.returns["1M"])}</td><td className="text-right font-mono">{pct(row.returns["3M"])}</td><td className="text-right font-mono">{pct(row.returns["6M"])}</td>
          <td className="pl-4"><div className="flex items-center gap-2"><div className="relative h-2 w-24 rounded bg-white/5 sm:w-28"><span className="absolute top-0 h-2 w-px bg-slate-500" style={{ left: "50%" }} /><span className={`absolute top-0 h-2 rounded ${d >= 0 ? "bg-emerald-400" : "bg-rose-400"}`} style={{ left: d >= 0 ? "50%" : `${50 - width}%`, width: `${width}%` }} /></div><span className="font-mono">{pct(row.vsSpy3M)}</span></div></td>
          <td>{row.rsTrend ? TREND[row.rsTrend] : "—"}</td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="text-sm text-slate-400">ยังไม่มีข้อมูลเปรียบเทียบ</p>}
    {data.skipped.length ? <p className="text-[11px] text-slate-500">ไม่มีราคาจริงพอ: {data.skipped.join(", ")}</p> : null}
    {data.truncated ? <p className="text-[11px] text-slate-500">แสดง 40 ตัวแรกใน Watchlist</p> : null}
    <p className="text-[10px] leading-4 text-slate-500">เรียงจากหุ้นที่ทำได้ดีกว่า SPY มากที่สุดในรอบ 3 เดือน · RS ↗ = เดือนล่าสุดวิ่งนำตลาด · ↘ = วิ่งตามหลัง · ราคาปิดรายวัน ไม่รวมปันผล</p>
  </div>;
}
