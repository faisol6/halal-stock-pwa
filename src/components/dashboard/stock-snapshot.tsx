import { companyExclusion } from "../../lib/company-exclusions";
import type { Quote } from "../../types/market";
import type { DisplayPrice } from "../../lib/price-source-arbiter";
import { StatusBadge } from "../ui/status-badge";
import { googleFinanceUrl } from "./external-comparison-model";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

export function StockSnapshot({ quote, displayPrice }: { quote: Quote; displayPrice?: DisplayPrice }) {
  const exclusion = companyExclusion(quote.ticker);
  const positive = quote.changePercent >= 0;
  const shownPrice = displayPrice?.chosen?.price ?? quote.price;
  const ext = quote.extendedHours ?? null;
  const extPositive = ext !== null && ext.change >= 0;
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-black tracking-tight text-white">{quote.ticker}</h2>
            {quote.sector && quote.sector !== "Unknown" ? <StatusBadge tone="neutral">{quote.sector}</StatusBadge> : null}
            <a
              href={googleFinanceUrl(quote.ticker)}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-400 hover:border-white/20 hover:text-slate-200"
            >
              Google Finance ↗
            </a>
          </div>
          <p className="mt-1 truncate text-sm text-slate-400">{quote.name}</p>
        </div>
        <div className="sm:text-right">
          <div className="flex flex-wrap items-baseline gap-2.5 sm:justify-end">
            <p className="text-3xl font-black tracking-tight tabular-nums text-white">${shownPrice.toFixed(2)}</p>
            <p className={`text-sm font-bold tabular-nums ${positive ? "text-emerald-400" : "text-rose-400"}`}>
              {positive ? "+" : ""}${quote.change.toFixed(2)} ({positive ? "+" : ""}{quote.changePercent.toFixed(2)}%)
            </p>
          </div>
          {ext ? (
            <div className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-white/10 bg-[#141b26] px-2.5 py-1 text-xs">
              <span className="font-semibold text-slate-300">
                {ext.session === "POST" ? "หลังตลาดปิด (AH)" : "ก่อนตลาดเปิด (PM)"}
              </span>
              <span className="font-bold tabular-nums text-white">${ext.price.toFixed(ext.price < 1 ? 4 : 2)}</span>
              <span className={`font-semibold tabular-nums ${extPositive ? "text-emerald-400" : "text-rose-400"}`}>
                {extPositive ? "+" : ""}${ext.change.toFixed(2)} ({extPositive ? "+" : ""}{ext.changePercent.toFixed(2)}%)
              </span>
              {ext.asOf ? (
                <span className="text-[10px] text-slate-500">
                  {new Date(ext.asOf).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {exclusion ? (
        <p className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[.06] p-3 text-xs leading-5 text-amber-200">
          หุ้นนี้ถูกตัดจากรายการคัดเลือกตามตัวกรองประเทศ · {exclusion.reason} ·{" "}
          <a href={exclusion.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">หลักฐาน SEC</a>
        </p>
      ) : null}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[.07] pt-3.5">
        {[
          ["ปิดก่อนหน้า", `$${quote.previousClose.toFixed(2)}`],
          ["ปริมาณซื้อขาย", compact.format(quote.volume)],
          ["มูลค่าตลาด", quote.marketCap === null ? "—" : `$${compact.format(quote.marketCap)}`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-[#141b26]/70 px-3 py-2">
            <p className="text-[10px] text-slate-500">{label}</p>
            <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-slate-200">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
