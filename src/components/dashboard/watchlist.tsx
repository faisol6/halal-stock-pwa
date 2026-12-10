"use client";

import { companyExclusion } from "../../lib/company-exclusions";
import { useState } from "react";
import type { StockSummary } from "../../types/market";

interface WatchlistProps {
  stocks: StockSummary[];
  activeTicker: string | null;
  pending: boolean;
  onSelect: (ticker: string) => void;
  onRemove: (ticker: string) => void;
  onMove: (ticker: string, direction: "up" | "down") => void;
}

export function Watchlist({ stocks, activeTicker, pending, onSelect, onRemove, onMove }: WatchlistProps) {
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  if (!stocks.length) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 px-4 py-7 text-center text-sm text-slate-500">
        ยังไม่มีหุ้นใน Watchlist ของคุณ
        <br />
        <span className="text-[11px]">ค้นหาหุ้นด้านบนแล้วกด “+ เพิ่ม” ได้สูงสุด 100 ตัว (เก็บในอุปกรณ์นี้)</span>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {stocks.map((stock, index) => {
        const exclusion = companyExclusion(stock.ticker);
        const active = stock.ticker === activeTicker;
        const positive = stock.changePercent !== null && stock.changePercent >= 0;
        const confirming = confirmRemove === stock.ticker;
        return (
          <div
            key={stock.ticker}
            className={`grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border px-3 py-2.5 transition ${
              active ? "border-emerald-400/35 bg-emerald-400/8" : "border-transparent hover:border-white/8 hover:bg-white/[0.025]"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(stock.ticker)}
              aria-pressed={active}
              className="grid min-w-0 grid-cols-[1fr_auto] gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/50"
            >
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-100">{stock.ticker}</span>
                <span className="block truncate text-[11px] text-slate-500">{stock.name}</span>
                {exclusion ? <span className="block text-[10px] text-amber-200">ตัดจากรายการคัดเลือก · Israel</span> : null}
              </span>
              <span className="text-right">
                <span className="block text-sm font-semibold tabular-nums text-white">
                  {stock.price === null ? "—" : `$${stock.price.toFixed(2)}`}
                </span>
                <span className={`block text-[11px] font-medium tabular-nums ${stock.changePercent === null ? "text-slate-600" : positive ? "text-emerald-400" : "text-rose-400"}`}>
                  {stock.changePercent === null ? "—" : `${positive ? "+" : ""}${stock.changePercent.toFixed(2)}%`}
                </span>
                {stock.extendedHours ? (
                  <span className="mt-0.5 block whitespace-nowrap text-[10px] tabular-nums text-slate-400">
                    {stock.extendedHours.session === "POST" ? "AH" : "PM"} ${stock.extendedHours.price.toFixed(stock.extendedHours.price < 1 ? 4 : 2)}{" "}
                    <span className={stock.extendedHours.changePercent >= 0 ? "text-emerald-400" : "text-rose-400"}>
                      {stock.extendedHours.changePercent >= 0 ? "+" : ""}{stock.extendedHours.changePercent.toFixed(2)}%
                    </span>
                  </span>
                ) : null}
              </span>
            </button>
            <div className="flex items-center gap-1">
              <button type="button" disabled={pending || index === 0} onClick={() => onMove(stock.ticker, "up")} aria-label={`เลื่อน ${stock.ticker} ขึ้น`} className="rounded border border-white/8 px-2 py-1.5 text-[11px] text-slate-400 disabled:opacity-25">↑</button>
              <button type="button" disabled={pending || index === stocks.length - 1} onClick={() => onMove(stock.ticker, "down")} aria-label={`เลื่อน ${stock.ticker} ลง`} className="rounded border border-white/8 px-2 py-1.5 text-[11px] text-slate-400 disabled:opacity-25">↓</button>
              <button
                type="button"
                disabled={pending}
                onClick={() => (confirming ? (onRemove(stock.ticker), setConfirmRemove(null)) : setConfirmRemove(stock.ticker))}
                onBlur={() => setConfirmRemove(null)}
                aria-label={confirming ? `ยืนยันลบ ${stock.ticker}` : `ลบ ${stock.ticker}`}
                className={`rounded border px-2 py-1.5 text-[11px] ${confirming ? "border-rose-300/40 bg-rose-300/10 text-rose-200" : "border-white/8 text-slate-500"}`}
              >
                {confirming ? "ยืนยัน" : "×"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
