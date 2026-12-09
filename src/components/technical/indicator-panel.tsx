import type { TechnicalSnapshot } from "../../lib/indicators";
import { explainIndicators, type IndicatorTone } from "../../lib/indicator-explainer";
import { indicatorRows } from "./analysis-model";

const TONE: Record<IndicatorTone, string> = {
  good: "border-emerald-300/25 bg-emerald-300/5",
  warn: "border-amber-300/25 bg-amber-300/5",
  bad: "border-rose-300/25 bg-rose-300/5",
  neutral: "border-white/10 bg-white/[0.025]",
};
const DOT: Record<IndicatorTone, string> = { good: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", neutral: "bg-slate-500" };

export function IndicatorPanel({ snapshot, price, timeframe }: { snapshot: TechnicalSnapshot; price?: number; timeframe?: string }) {
  const cards = price !== undefined ? explainIndicators(snapshot, price) : [];
  return (
    <div>
      <p className="text-sm font-bold text-white">อ่านค่าทางเทคนิคเป็นภาษาคน</p>
      <p className="mt-0.5 text-xs text-slate-400">คำนวณจากกราฟที่เลือกอยู่{timeframe ? ` (${timeframe})` : ""} — เป็นภาพระยะสั้น ใช้ประกอบกับภาพใหญ่และโซนรับด้านบน</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {cards.map((card) => (
          <div key={card.key} className={`rounded-xl border p-3 ${TONE[card.tone]}`}>
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><span className={`h-2 w-2 rounded-full ${DOT[card.tone]}`} />{card.title}</p>
            <p className="mt-1 text-sm font-bold text-white">{card.value}</p>
            <p className="mt-1 text-xs leading-5 text-slate-300">{card.meaning}</p>
          </div>
        ))}
      </div>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer text-slate-400">ตัวเลขดิบ (EMA, RSI, MACD, VWAP, ATR)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {indicatorRows(snapshot).map((row) => (
            <div key={row.label} className="rounded-lg border border-white/7 bg-white/[0.025] p-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-600">{row.label}</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-300">{row.value}</p>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
