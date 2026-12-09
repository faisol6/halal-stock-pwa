"use client";
import { useMemo, useState } from "react";
import { sortOverview, summarizeLevels, type Light, type OverviewRow, type Tone } from "../../lib/levels-summary";
import type { ZoneStatus } from "../../lib/zone-assessment";
import { useLevelsBatch } from "./use-portfolio";

const AUTO_LIMIT = 15;
const DOT: Record<Tone, string> = { good: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", neutral: "bg-slate-500" };
const STATUS: Record<ZoneStatus, { label: string; tone: string }> = {
  PLAN_ELIGIBLE: { label: "วางแผนได้", tone: "border-emerald-300/40 bg-emerald-300/15 text-emerald-100" },
  WAIT_CONFIRMATION: { label: "รอก่อน", tone: "border-amber-300/40 bg-amber-300/10 text-amber-100" },
  STUDY_ONLY: { label: "ยังไม่ซื้อ", tone: "border-rose-300/40 bg-rose-300/10 text-rose-100" },
};
const money = (value: number | null) => value === null ? "—" : `$${value.toFixed(value < 1 ? 4 : 2)}`;

function Dot({ light }: { light: Light }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-200"><span className={`h-2 w-2 shrink-0 rounded-full ${DOT[light.tone]}`} />{light.label}</span>;
}
function Status({ status }: { status: ZoneStatus | null }) {
  if (!status) return <span className="text-xs text-slate-500">—</span>;
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS[status].tone}`}>{STATUS[status].label}</span>;
}
function Zone({ row }: { row: OverviewRow }) {
  if (!row.nearestZone) return <span className="text-xs text-slate-500">ไม่มีโซนใกล้</span>;
  return <span className="text-xs text-slate-300">โซน {row.nearestZone.index} {money(row.nearestZone.low)}–{money(row.nearestZone.high)} <span className="text-slate-500">(−{row.nearestZone.distancePct.toFixed(1)}%{row.nearestZone.held ? " · ยืนได้แล้ว" : ""})</span></span>;
}
function Wait({ row }: { row: OverviewRow }) {
  if (!row.waitFor.length) return <span className="text-xs text-emerald-300">ไม่มีเงื่อนไขค้าง</span>;
  return <details className="text-xs text-slate-300"><summary className="cursor-pointer">รออีก {row.waitFor.length} ข้อ</summary><ol className="mt-1 list-decimal space-y-1 pl-4 text-slate-400">{row.waitFor.map((line) => <li key={line}>{line}</li>)}</ol></details>;
}

export function WatchlistOverview({ tickers, onSelect }: { tickers: string[]; onSelect: (ticker: string) => void }) {
  const [started, setStarted] = useState(false);
  const [revision, setRevision] = useState(0);
  const active = started || tickers.length <= AUTO_LIMIT;
  const states = useLevelsBatch(active ? tickers : [], revision);
  const rows = useMemo(() => sortOverview(tickers.flatMap((ticker) => { const state = states[ticker]; return state?.status === "ready" ? [summarizeLevels(ticker, state.data)] : []; })), [tickers, states]);
  const pending = tickers.filter((ticker) => states[ticker]?.status === "loading");
  const failed = tickers.filter((ticker) => states[ticker]?.status === "error");
  const counts = { PLAN_ELIGIBLE: 0, WAIT_CONFIRMATION: 0, STUDY_ONLY: 0 } as Record<ZoneStatus, number>;
  for (const row of rows) if (row.overall) counts[row.overall]++;

  if (!tickers.length) return <p className="text-sm text-slate-400">ยังไม่มีหุ้นใน Watchlist — ค้นหาหุ้นด้านซ้ายแล้วกด + เพื่อเพิ่ม</p>;
  if (!active) return <div className="rounded-xl border border-white/10 p-4 text-sm text-slate-300"><p>Watchlist มี {tickers.length} ตัว — การตรวจทั้งหมดใช้ข้อมูลหลายแหล่งต่อหุ้น จึงรอให้คุณกดเริ่ม</p><button onClick={() => setStarted(true)} className="mt-3 rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-black">ตรวจทั้ง {tickers.length} ตัว</button></div>;

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-slate-300">
        <span className="text-emerald-200">วางแผนได้ {counts.PLAN_ELIGIBLE}</span> · <span className="text-amber-200">รอก่อน {counts.WAIT_CONFIRMATION}</span> · <span className="text-rose-200">ยังไม่ซื้อ {counts.STUDY_ONLY}</span>
        {pending.length ? <span className="text-slate-500"> · กำลังตรวจอีก {pending.length} ตัว…</span> : null}
      </p>
      <button disabled={pending.length > 0} onClick={() => setRevision((n) => n + 1)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-50">ตรวจใหม่ทั้งหมด</button>
    </div>
    <p className="text-xs text-slate-500">เรียงจากตัวที่ใกล้ “วางแผนได้” ที่สุด · ใช้เช็กลิสต์เดียวกับหน้าหุ้น (กราฟรายวัน) · กดชื่อหุ้นเพื่อเปิดดูละเอียด</p>
    <div className="hidden overflow-x-auto rounded-xl border border-white/10 md:block">
      <table className="w-full min-w-[860px] text-left">
        <thead className="bg-white/5 text-[11px] text-slate-400"><tr>{["หุ้น", "สรุป", "แนวโน้มใหญ่", "ตลาด", "ข่าว 7 วัน", "งบ", "Halal", "โซนรับใกล้สุด", "เงื่อนไขที่รอ"].map((head) => <th key={head} className="px-3 py-2 font-medium">{head}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.ticker} className="border-t border-white/5 align-top">
          <td className="px-3 py-2"><button onClick={() => onSelect(row.ticker)} className="text-left"><span className="font-bold text-sky-200 hover:underline">{row.ticker}</span><span className="block text-xs text-slate-400">{money(row.price)}</span></button></td>
          <td className="px-3 py-2"><Status status={row.overall} /></td>
          <td className="px-3 py-2"><Dot light={row.stage} /></td>
          <td className="px-3 py-2"><Dot light={row.market} /></td>
          <td className="px-3 py-2"><Dot light={row.news} /></td>
          <td className="px-3 py-2"><Dot light={row.earnings} /></td>
          <td className="px-3 py-2"><Dot light={row.halal} /></td>
          <td className="px-3 py-2"><Zone row={row} /></td>
          <td className="px-3 py-2"><Wait row={row} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="space-y-2 md:hidden">{rows.map((row) => <div key={row.ticker} className="rounded-xl border border-white/10 p-3">
      <div className="flex items-center justify-between gap-2"><button onClick={() => onSelect(row.ticker)} className="font-bold text-sky-200">{row.ticker} <span className="text-xs font-normal text-slate-400">{money(row.price)}</span></button><Status status={row.overall} /></div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1"><Dot light={row.stage} /><Dot light={row.news} /><Dot light={row.earnings} /><Dot light={row.halal} /></div>
      <div className="mt-2"><Zone row={row} /></div>
      <div className="mt-1"><Wait row={row} /></div>
    </div>)}</div>
    {failed.length ? <p className="text-xs text-amber-300">ตรวจไม่สำเร็จ: {failed.join(", ")} — กด “ตรวจใหม่ทั้งหมด” อีกครั้ง</p> : null}
  </div>;
}
