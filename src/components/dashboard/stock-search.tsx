"use client";
import { useEffect, useRef, useState } from "react";
import type { UniverseSearchResult } from "../../types/universe";

interface StockSearchProps {
  query: string;
  results: UniverseSearchResult[];
  searching?: boolean;
  savedTickers: ReadonlySet<string>;
  pendingTicker: string | null;
  onQueryChange: (query: string) => void;
  onSelect: (ticker: string) => void;
  onAdd: (ticker: string) => void;
}

export function StockSearch({ query, results, searching = false, savedTickers, pendingTicker, onQueryChange, onSelect, onAdd }: StockSearchProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const showDropdown = open && Boolean(query.trim());

  return (
    <div ref={rootRef} className="relative">
      <label htmlFor="stock-search" className="sr-only">ค้นหาหุ้นด้วย ticker หรือชื่อบริษัท</label>
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0a0d13] px-3.5 py-2.5 focus-within:border-emerald-400/50">
        <span aria-hidden className="text-slate-500">⌕</span>
        <input
          id="stock-search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setOpen(true);
            onQueryChange(event.target.value);
          }}
          placeholder="ค้นหาหุ้น NYSE / Nasdaq เช่น AAPL, NVDA…"
          className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
        />
        {query ? (
          <button
            type="button"
            aria-label="ล้างคำค้นหา"
            onClick={() => { onQueryChange(""); setOpen(false); }}
            className="rounded-md px-2 py-0.5 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        ) : (
          <kbd className="hidden rounded border border-white/10 px-2 py-1 text-[10px] text-slate-500 sm:block">⌘ K</kbd>
        )}
      </div>
      {!query.trim() ? (
        <div className="mt-3 rounded-lg border border-dashed border-white/8 px-3 py-2 text-[11px] leading-5 text-slate-500">
          ค้นหาหุ้นจริงด้วยชื่อหรือ Ticker เช่น AAPL, NVDA, RKLB — ไม่มีข้อจำกัดราคาหุ้น
        </div>
      ) : null}
      {showDropdown ? (
        <div className="absolute inset-x-0 top-[calc(100%+0.5rem)] z-30 max-h-96 overflow-y-auto rounded-xl border border-white/10 bg-[#111722] shadow-2xl">
          {searching ? (
            <p className="px-4 py-5 text-center text-sm text-slate-400">กำลังค้นหา…</p>
          ) : results.length ? (
            results.map((stock) => {
              const saved = savedTickers.has(stock.ticker);
              const pending = pendingTicker === stock.ticker;
              return (
                <div key={stock.ticker} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-white/6 px-3 py-3 last:border-0">
                  <button
                    type="button"
                    onClick={() => { setOpen(false); onSelect(stock.ticker); }}
                    className="min-w-0 text-left hover:text-emerald-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/50"
                  >
                    <span className="flex flex-wrap items-baseline gap-2">
                      <strong className="text-sm text-white">{stock.ticker}</strong>
                      <span className="truncate text-xs text-slate-400">{stock.name}</span>
                    </span>
                    <span className="mt-1 block text-[10px] uppercase tracking-wide text-slate-500">
                      {stock.exchange} · {stock.catalogSource === "SEC" ? "SEC catalog" : "Partial Yahoo result"} · {stock.eligibility}
                    </span>
                  </button>
                  <div className="text-right">
                    <span className="mb-1 block text-xs font-semibold tabular-nums text-slate-300">
                      {stock.price === null ? "—" : `$${stock.price.toFixed(2)}`}
                    </span>
                    <button
                      type="button"
                      disabled={saved || pending}
                      onClick={() => { onAdd(stock.ticker); setOpen(false); onQueryChange(""); }}
                      className="rounded-lg border border-emerald-300/25 px-2.5 py-1 text-[10px] font-bold text-emerald-300 disabled:cursor-not-allowed disabled:border-white/8 disabled:text-slate-600"
                    >
                      {saved ? "เพิ่มแล้ว" : pending ? "กำลังเพิ่ม…" : "+ เพิ่ม"}
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="px-4 py-5 text-center text-sm text-slate-500">ไม่พบหุ้น / No results</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
