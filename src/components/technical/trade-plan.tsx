import type { TechnicalSnapshot } from "../../lib/indicators";
import type { Quote } from "../../types/market";
import { buildTradePlan } from "./analysis-model";

export interface TradePlanProps {
  quote: Quote;
  snapshot: TechnicalSnapshot;
}

export function TradePlan({ quote, snapshot }: TradePlanProps) {
  const plan = buildTradePlan(quote, snapshot);
  if (plan.status === "insufficient") {
    return <p className="text-sm text-slate-600">Insufficient data / ข้อมูลไม่เพียงพอ</p>;
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Trade Plan</p>
        <span className="text-[10px] text-amber-300">MOCK ESTIMATE</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <LevelGroup label="Entry" values={plan.entries} tone="text-sky-300" />
        <LevelGroup label="Stop Loss" values={[plan.stopLoss]} tone="text-rose-300" />
        <LevelGroup label="Target" values={plan.targets} tone="text-emerald-300" />
        <div className="rounded-xl border border-white/7 bg-white/[0.025] p-3">
          <p className="text-[10px] uppercase tracking-[0.15em] text-slate-600">Risk Unit</p>
          <p className="mt-2 text-sm font-bold text-amber-300">ATR-based</p>
          <p className="mt-1 text-[10px] text-slate-600">ไม่รวม slippage</p>
        </div>
      </div>
    </div>
  );
}

function LevelGroup({ label, values, tone }: { label: string; values: number[]; tone: string }) {
  return (
    <div className="rounded-xl border border-white/7 bg-white/[0.025] p-3">
      <p className="text-[10px] uppercase tracking-[0.15em] text-slate-600">{label}</p>
      <div className="mt-2 space-y-1">
        {values.map((value, index) => (
          <p key={`${label}-${value}-${index}`} className={`text-sm font-bold tabular-nums ${tone}`}>
            {values.length > 1 && <span className="mr-1 text-[9px] text-slate-600">{index + 1}</span>}
            ${value.toFixed(2)}
          </p>
        ))}
      </div>
    </div>
  );
}
