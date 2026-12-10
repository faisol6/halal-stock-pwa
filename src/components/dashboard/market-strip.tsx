"use client";
import { useEffect, useState } from "react";
import type { MarketPulseSummary } from "../../lib/short-term";

const pct = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);

const REGIME_PILL = {
  FAVORABLE: { label: "ตลาดเอื้อ", dot: "bg-emerald-400", text: "text-emerald-300" },
  MIXED: { label: "ก้ำกึ่ง", dot: "bg-amber-300", text: "text-amber-200" },
  DEFENSIVE: { label: "ระวัง (Risk-Off)", dot: "bg-rose-400", text: "text-rose-300" },
} as const;

/** Compact 1-row market pulse strip for the Home tab (SPY · QQQ · IWM + regime indicator). */
export function MarketStrip({ onOpenShortTerm }: { onOpenShortTerm: () => void }) {
  const [pulse, setPulse] = useState<MarketPulseSummary | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/live/short-term/pulse")
      .then((r) => (r.ok ? (r.json() as Promise<MarketPulseSummary>) : null))
      .then((data) => { if (alive && data) setPulse(data); })
      .catch(() => { /* silent optional strip */ });
    return () => { alive = false; };
  }, []);

  if (!pulse) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-white/[.08] bg-[#0e131c] px-4 py-3 text-xs text-slate-500">
        <span>กำลังเช็กทิศทางตลาดสหรัฐฯ (SPY · QQQ · IWM)…</span>
      </div>
    );
  }

  const regime = REGIME_PILL[pulse.regime];
  return (
    <button
      type="button"
      onClick={onOpenShortTerm}
      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[.08] bg-[#0e131c] px-4 py-3 text-left transition hover:border-emerald-400/25"
    >
      <div className="flex items-center gap-2 text-xs">
        <span className={`h-2 w-2 shrink-0 rounded-full ${regime.dot}`} />
        <span className={`font-semibold ${regime.text}`}>{regime.label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
        {pulse.indices.map((idx) => {
          const pos = (idx.changePercent ?? 0) >= 0;
          return (
            <span key={idx.symbol} className="flex items-center gap-1">
              <span className="font-semibold text-slate-300">{idx.symbol}</span>
              <span className={idx.changePercent === null ? "text-slate-500" : pos ? "text-emerald-400" : "text-rose-400"}>
                {pct(idx.changePercent)}
              </span>
            </span>
          );
        })}
        <span className="text-[11px] text-slate-500">กลุ่มนำ →</span>
      </div>
    </button>
  );
}
