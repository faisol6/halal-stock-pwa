import {companyExclusion} from "../../lib/company-exclusions";
import type { Quote } from "../../types/market";
import type { DisplayPrice } from "../../lib/price-source-arbiter";
import { StatusBadge } from "../ui/status-badge";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

export function StockSnapshot({ quote, displayPrice }: { quote: Quote; displayPrice?: DisplayPrice }) {
  const exclusion = companyExclusion(quote.ticker);
  const positive = quote.changePercent >= 0;
  const shownPrice = displayPrice?.chosen?.price ?? quote.price;
  const sourceLabel = displayPrice?.chosen?.label ?? `SOURCE · ${quote.source}`;
  const ext = quote.extendedHours ?? null;
  const extPositive = ext !== null && ext.change >= 0;
  return (
    <div>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-black text-white">{quote.ticker}</h2>
            <StatusBadge tone="info">{quote.sector}</StatusBadge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{quote.name}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-3xl font-black tracking-tight text-white">${shownPrice.toFixed(2)}</p>
          <p className="mt-1 text-[10px] font-bold tracking-wide text-sky-300">{sourceLabel}</p>
          <p className={`mt-1 text-sm font-bold tabular-nums ${positive ? "text-emerald-300" : "text-rose-300"}`}>
            {positive ? "+" : ""}${quote.change.toFixed(2)} · {positive ? "+" : ""}{quote.changePercent.toFixed(2)}%
          </p>
          {ext ? (
            <div className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-violet-400/30 bg-violet-400/10 px-2.5 py-1 text-xs">
              <span className="font-semibold text-violet-200">
                {ext.session === "POST" ? "หลังตลาดปิด (AH)" : "ก่อนตลาดเปิด (PM)"}
              </span>
              <span className="font-bold tabular-nums text-white">${ext.price.toFixed(ext.price < 1 ? 4 : 2)}</span>
              <span className={`font-semibold tabular-nums ${extPositive ? "text-emerald-300" : "text-rose-300"}`}>
                {extPositive ? "+" : ""}${ext.change.toFixed(2)} ({extPositive ? "+" : ""}{ext.changePercent.toFixed(2)}%)
              </span>
              {ext.asOf ? (
                <span className="text-[10px] text-slate-400">
                  {new Date(ext.asOf).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {exclusion ? <p className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs leading-6 text-amber-200">หุ้นนี้ถูกตัดจากรายการคัดเลือกตามตัวกรองประเทศ · {exclusion.reason} · <a href={exclusion.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">หลักฐาน SEC</a></p> : null}
      {displayPrice?.alternate ? <p className="mt-3 text-[10px] text-slate-500">อ้างอิงอีกแหล่ง: ${displayPrice.alternate.price.toFixed(2)} · {displayPrice.alternate.label} · {new Date(displayPrice.alternate.eventTime).toLocaleString("th-TH")}</p> : null}
      <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/7 pt-5 sm:grid-cols-4">
        {[
          ["Previous Close", `$${quote.previousClose.toFixed(2)}`],
          ["Volume", compact.format(quote.volume)],
          ["Market Cap", quote.marketCap === null ? "— / ไม่มีข้อมูล" : `$${compact.format(quote.marketCap)}`],
          ["Data Source", quote.source],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-[10px] uppercase tracking-[0.16em] text-slate-600">{label}</p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-300">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
