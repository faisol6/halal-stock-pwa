import type { StockSummary } from "../../types/market";
import type { Catalyst } from "../../types/news";
import { composeOpportunitySignals } from "./opportunity-model";

export function OpportunityStrip({ stocks, catalysts, onSelect }: { stocks: StockSummary[]; catalysts: Catalyst[]; onSelect: (ticker: string) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {composeOpportunitySignals(stocks, catalysts).map((stock, index) => (
        <button
          type="button"
          key={stock.ticker}
          onClick={() => onSelect(stock.ticker)}
          className="group rounded-xl border border-white/7 bg-white/[0.025] p-4 text-left transition hover:-translate-y-0.5 hover:border-emerald-400/30 hover:bg-emerald-400/[0.045]"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-600">Signal 0{index + 1}</span>
            <span className="text-xs font-bold text-emerald-300">+{stock.changePercent.toFixed(2)}%</span>
          </div>
          <p className="mt-3 text-lg font-black text-white">{stock.ticker}</p>
          <p className="truncate text-xs text-slate-500">{stock.name}</p>
          <div className="mt-3 space-y-1.5 border-t border-white/6 pt-3 text-[10px]">
            <p className={stock.halalStatus === "PASS" ? "text-emerald-300" : stock.halalStatus === "FAIL" ? "text-rose-300" : "text-amber-300"}>{stock.halalLabel}</p>
            <p className="text-slate-500">{stock.setupLabel}</p>
            <p className="line-clamp-2 min-h-8 leading-relaxed text-slate-400">{stock.catalystHeadline}</p>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="text-slate-400">${stock.price.toFixed(2)}</span>
            <span className="text-slate-600 group-hover:text-emerald-300">Open →</span>
          </div>
          <p className="mt-2 text-[9px] text-slate-700">{stock.disclaimer}</p>
        </button>
      ))}
    </div>
  );
}
