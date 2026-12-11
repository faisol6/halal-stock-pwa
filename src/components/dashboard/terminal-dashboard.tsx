"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { HalalAssessment } from "../../lib/halal";
import { buildTechnicalSnapshot } from "../../lib/indicators";
import { clientStore } from "../../lib/client-store";
import { chooseDisplayPrice } from "../../lib/price-source-arbiter";
import { terminalApiClient, type TerminalApiClient } from "../../services/http/terminal-api-client";
import type { DataEnvelope, DataSourceMeta } from "../../types/data-source";
import type { OhlcvBar, Quote } from "../../types/market";
import type { Catalyst } from "../../types/news";
import type { UniverseSearchResult } from "../../types/universe";
import { ProfitCalculator } from "../calculator/profit-calculator";
import { HalalStatusPanel } from "../halal/halal-status-panel";
import { CatalystFeed } from "../news/catalyst-feed";
import type { CatalystShortcut } from "../news/catalyst-model";
import { IndicatorPanel } from "../technical/indicator-panel";
import { PriceChart } from "../technical/price-chart";
import { PatternGuide } from "../technical/pattern-guide";
import { StrengthPanel } from "../technical/strength-panel";
import { StrengthRanking } from "../portfolio/strength-ranking";
import { EventCalendar } from "../portfolio/event-calendar";
import { TodayBriefCard } from "./today-brief";
import { useAutoRefresh } from "./use-auto-refresh";
import { AUTO_REFRESH, watchlistIntervalMs } from "../../lib/auto-refresh";
import type { Alert } from "../../lib/alerts";
import type { CalendarEvent } from "../../lib/event-calendar";
import type { ChartPattern } from "../../lib/chart-patterns";
import { chartRequestFor, CHART_VIEW_LABEL } from "../technical/chart-range";
import { Panel } from "../ui/panel";
import { DataHealthBanner } from "./data-health-banner";
import { createInitialDashboardState, hydrateDashboard, selectDashboardTicker } from "./dashboard-model";
import { beginChartRequest, beginLiveRequest, canAnalyzeChart, createInitialLiveDashboardState, failChartRequest, failLivePanel, resolveChartRequest, resolveLivePanel, worstDataStatus, type LivePanelKey } from "./live-dashboard-model";
import { PriceZonesPanel } from "../technical/price-zones-panel";
import { HalalReviewForm } from "../technical/halal-review-form";
import { invalidateLevelsCache } from "../../services/http/levels-cache";
import type { PriceZonesResponse } from "../../server/price-zones-service";
import { PanelEmpty, PanelError, PanelLoading } from "./panel-state";
import { SourceMeta } from "./source-meta";
import { MarketStrip } from "./market-strip";
import { StockSearch } from "./stock-search";
import { StockSnapshot } from "./stock-snapshot";
import { TerminalHeader } from "./terminal-header";
import { Watchlist } from "./watchlist";
import { WatchlistOverview } from "../portfolio/watchlist-overview";
import { FedPanel } from "../portfolio/fed-panel";
import { MacroPanel } from "../portfolio/macro-panel";
import { AlertCenter } from "../portfolio/alert-center";
import { useLocalData } from "../portfolio/use-portfolio";
import { StageScanPanel } from "../discovery/stage-scan-panel";
import { DashboardTabs, MobileBottomNav, useDashboardTab } from "./dashboard-tabs";
import { moveWatchlistTicker } from "./watchlist-model";
import { DiscoveryPanel } from "../discovery/discovery-panel";
import { PwaInstallBanner } from "../pwa/pwa-install";
import { DataSyncPanel } from "../pwa/data-sync-panel";
import { ShortTermWorkspace } from "../short-term/short-term-workspace";
import { QuickTargetAlertForm, TargetPriceAlertsCard } from "../alerts/target-price-alerts";

const asEnvelope = <T,>(value: DataEnvelope<unknown> | null) => value as DataEnvelope<T> | null;

export function TerminalDashboard({ client = terminalApiClient }: { client?: TerminalApiClient }) {
  const local = useLocalData();
  const savedTickersKey = local.watchlist.join(",");
  const [state, setState] = useState(createInitialDashboardState);
  const [live, setLive] = useState(createInitialLiveDashboardState);
  const [watchMeta, setWatchMeta] = useState<DataSourceMeta | null>(null);
  const [searchMeta, setSearchMeta] = useState<DataSourceMeta | null>(null);
  const [searchResults, setSearchResults] = useState<UniverseSearchResult[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [pendingTicker, setPendingTicker] = useState<string | null>(null);
  const [watchlistPending, setWatchlistPending] = useState(false);
  const [filter, setFilter] = useState<CatalystShortcut>("all");
  const [refresh, setRefresh] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const generation = useRef(0);
  const chartGeneration = useRef(0);
  const forceWatchRefresh = useRef(false);
  const forceAnalysisRefresh = useRef(false);
  const forceChartRefresh = useRef(false);

  const refreshNow = () => {
    forceWatchRefresh.current = true;
    forceAnalysisRefresh.current = true;
    forceChartRefresh.current = true;
    setRefresh((v) => v + 1);
  };

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  // Hydrate browser-stored Watchlist tickers with live/delayed quotes statelessly.
  useEffect(() => {
    const tickers = savedTickersKey ? savedTickersKey.split(",") : [];
    const controller = new AbortController();
    const force = forceWatchRefresh.current;
    forceWatchRefresh.current = false;
    client
      .getWatchlistForTickers(tickers, controller.signal, force)
      .then((result) => {
        setWatchMeta(result.meta);
        setState((s) => hydrateDashboard(s, result.data ?? []));
      })
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setState((s) => ({ ...s, loading: false, error: "โหลดราคา Watchlist ไม่สำเร็จ" }));
        }
      });
    return () => controller.abort();
  }, [client, savedTickersKey, refresh]);

  useEffect(() => {
    if (!state.query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchLoading(true);
      client
        .searchUniverse(state.query, controller.signal)
        .then((result) => {
          setSearchResults(result.data ?? []);
          setSearchMeta(result.meta);
        })
        .catch((error) => {
          if (error?.name !== "AbortError") {
            setSearchResults([]);
            setSearchMeta(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, state.query]);

  useEffect(() => {
    const ticker = state.activeTicker;
    if (!ticker) return;
    const controller = new AbortController();
    const next = ++generation.current;
    const force = forceAnalysisRefresh.current;
    forceAnalysisRefresh.current = false;
    setLive((current) => ({ ...beginLiveRequest(current, { ticker, includeAnalysis: false }), generation: next }));
    const settle = <T,>(key: LivePanelKey, promise: Promise<DataEnvelope<T>>) =>
      promise
        .then((value) => setLive((current) => resolveLivePanel(current, next, key, value)))
        .catch((error) => {
          if (error?.name !== "AbortError") {
            setLive((current) => failLivePanel(current, next, key, "โหลดข้อมูลไม่สำเร็จ / Data unavailable"));
          }
        });
    void settle("quote", client.getQuote(ticker, controller.signal, force));
    void settle("news", client.listCatalysts(ticker, controller.signal, force));
    void settle("fundamentals", client.getFundamentals(ticker, controller.signal, force));
    return () => controller.abort();
  }, [client, state.activeTicker, refresh]);

  useEffect(() => {
    const ticker = state.activeTicker;
    if (!ticker) return;
    const controller = new AbortController();
    const next = ++chartGeneration.current;
    const force = forceChartRefresh.current;
    forceChartRefresh.current = false;
    const request = chartRequestFor(live.chartView);
    setLive((current) => ({ ...beginChartRequest(current, live.chartView), chartGeneration: next }));
    client
      .getHistory(ticker, request.interval, request.range, controller.signal, force)
      .then((value) => setLive((current) => resolveChartRequest(current, next, value)))
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setLive((current) => failChartRequest(current, next, "โหลดช่วงกราฟไม่สำเร็จ · ยังคงแสดงข้อมูลล่าสุด"));
        }
      });
    return () => controller.abort();
  }, [client, state.activeTicker, live.chartView, refresh]);

  // Automatic price refresh during US market hours while app is visible.
  const freshStatus = (meta: DataSourceMeta) => meta.status === "LIVE" || meta.status === "DELAYED" || meta.status === "FRESH_CACHE";
  const refreshActiveQuote = useCallback(async () => {
    const ticker = state.activeTicker;
    if (!ticker) return true;
    const value = await client.getQuote(ticker);
    setLive((current) =>
      current.ticker === ticker && !current.panels.quote.loading
        ? { ...current, panels: { ...current.panels, quote: { envelope: value, loading: false, error: null } } }
        : current,
    );
    return freshStatus(value.meta);
  }, [client, state.activeTicker]);

  const refreshWatchlistPrices = useCallback(async () => {
    if (watchlistPending || !savedTickersKey) return true;
    const result = await client.getWatchlistForTickers(savedTickersKey.split(","));
    if (result.data) {
      setWatchMeta(result.meta);
      setState((s) => hydrateDashboard(s, result.data ?? []));
    }
    return freshStatus(result.meta);
  }, [client, watchlistPending, savedTickersKey]);

  const quoteAuto = useAutoRefresh(refreshActiveQuote, AUTO_REFRESH.quoteMs);
  useAutoRefresh(refreshWatchlistPrices, watchlistIntervalMs(state.watchlist.length));

  const quoteEnvelope = asEnvelope<Quote>(live.panels.quote.envelope);
  const historyEnvelope = asEnvelope<OhlcvBar[]>(live.panels.history.envelope);
  const newsEnvelope = asEnvelope<Catalyst[]>(live.panels.news.envelope);
  const halalEnvelope = asEnvelope<HalalAssessment>(live.panels.fundamentals.envelope);
  const technical = useMemo(() => (historyEnvelope?.data ? buildTechnicalSnapshot(historyEnvelope.data) : null), [historyEnvelope]);
  const results = searchResults ?? [];
  const savedTickers = useMemo(() => new Set(local.watchlist), [local.watchlist]);
  const watchlistTickers = local.watchlist;
  const metas = [watchMeta, ...Object.values(live.panels).map((panel) => panel.envelope?.meta ?? null)].filter(
    (item): item is DataSourceMeta => Boolean(item),
  );
  const health = worstDataStatus(metas);
  const displayPrice = useMemo(
    () =>
      chooseDisplayPrice({
        iex: null,
        yahoo: quoteEnvelope?.data
          ? { ticker: quoteEnvelope.data.ticker, price: quoteEnvelope.data.price, eventTime: quoteEnvelope.data.asOf, volume: quoteEnvelope.data.volume }
          : null,
        now: clock,
      }),
    [quoteEnvelope, clock],
  );
  const refreshing = state.loading || Object.values(live.panels).some((panel) => panel.loading);

  const selectTicker = (ticker: string) => {
    setLevelsData(null);
    setState((current) => ({ ...selectDashboardTicker(current, ticker), activeTicker: ticker.toUpperCase(), query: "" }));
  };
  const [tab, openTab] = useDashboardTab();
  const [homeSub, setHomeSub] = useState<"calendar" | "fed" | "macro" | "overview" | "strength">("calendar");
  const [stockSub, setStockSub] = useState<"chart" | "halal" | "news">("chart");
  const [findSub, setFindSub] = useState<"stage2" | "radar">("stage2");
  const [shortInitSection, setShortInitSection] = useState<"setup" | "scan" | "pulse">("setup");
  const [showQuickAlert, setShowQuickAlert] = useState(false);
  const [levelsData, setLevelsData] = useState<PriceZonesResponse | null>(null);
  const [zonesRev, setZonesRev] = useState(0);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [foundPatterns, setFoundPatterns] = useState<ChartPattern[]>([]);
  const [briefAlerts, setBriefAlerts] = useState<Alert[] | null>(null);
  const [briefEvents, setBriefEvents] = useState<CalendarEvent[] | null>(null);

  // Open the exact stock when tapped from an iPhone push notification (/?ticker=NVDA#stock).
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("ticker")?.trim().toUpperCase();
    if (!param || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(param)) return;
    const id = requestAnimationFrame(() => {
      setState((current) => ({ ...selectDashboardTicker(current, param), activeTicker: param, query: "" }));
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const openTicker = (ticker: string) => {
    selectTicker(ticker);
    setShowQuickAlert(false);
    setStockSub("chart");
    openTab("stock");
  };

  const openShortTermFor = (ticker: string | null, section: "setup" | "scan" | "pulse" = "setup") => {
    if (ticker) selectTicker(ticker);
    setShortInitSection(section);
    openTab("short-term");
  };

  const addTicker = (ticker: string) => {
    setPendingTicker(ticker);
    setWatchlistPending(true);
    try {
      clientStore.addWatchlist(ticker);
    } catch (e) {
      setState((current) => ({ ...current, error: e instanceof Error ? e.message : "เพิ่มหุ้นไม่สำเร็จ" }));
    } finally {
      setPendingTicker(null);
      setWatchlistPending(false);
    }
  };

  const removeTicker = (ticker: string) => {
    setWatchlistPending(true);
    try {
      clientStore.removeWatchlist(ticker);
    } catch {
      setState((current) => ({ ...current, error: "ลบหุ้นไม่สำเร็จ" }));
    } finally {
      setWatchlistPending(false);
    }
  };

  const moveTicker = (ticker: string, direction: "up" | "down") => {
    const ordered = moveWatchlistTicker(state.watchlist, ticker, direction).map((stock) => stock.ticker);
    setWatchlistPending(true);
    try {
      clientStore.reorderWatchlist(ordered);
    } catch {
      setState((current) => ({ ...current, error: "จัดลำดับไม่สำเร็จ" }));
    } finally {
      setWatchlistPending(false);
    }
  };

  const searchBox = (
    <StockSearch
      query={state.query}
      results={results}
      searching={searchLoading || (Boolean(state.query.trim()) && searchResults === null)}
      savedTickers={savedTickers}
      pendingTicker={pendingTicker}
      onQueryChange={(query) => {
        if (!query.trim()) {
          setSearchResults(null);
          setSearchMeta(null);
          setSearchLoading(false);
        }
        setState((s) => ({ ...s, query, error: null }));
      }}
      onSelect={openTicker}
      onAdd={addTicker}
    />
  );

  const watchlistPanel = (
    <Panel title="Watchlist ของฉัน" action={<span className="text-[11px] tabular-nums text-slate-500">{watchlistTickers.length}/100</span>}>
      {state.loading && !state.watchlist.length && watchlistTickers.length ? (
        <PanelLoading message="กำลังโหลดราคา Watchlist…" />
      ) : state.error ? (
        <PanelError message={state.error} onRetry={refreshNow} />
      ) : (
        <>
          <Watchlist
            stocks={state.watchlist}
            activeTicker={state.activeTicker}
            pending={watchlistPending}
            onSelect={openTicker}
            onRemove={removeTicker}
            onMove={moveTicker}
          />
          {watchMeta && watchlistTickers.length ? <SourceMeta meta={watchMeta} /> : null}
        </>
      )}
    </Panel>
  );

  const searchAndWatchlist = (
    <div className="space-y-4">
      <Panel title="ค้นหาหุ้น">
        {searchBox}
        {searchMeta ? <SourceMeta meta={searchMeta} /> : null}
      </Panel>
      {watchlistPanel}
      <Panel id="sync" defaultOpen={false} title="สำรอง / ย้ายข้อมูล" subtitle="ส่งออกหรือนำเข้า Watchlist และผลตรวจ Halal">
        <DataSyncPanel />
      </Panel>
    </div>
  );

  const activeHalalCheck = levelsData && levelsData.symbol === state.activeTicker ? levelsData.halal : null;

  return (
    <main className="pt-safe mx-auto min-h-screen w-full max-w-[1600px] px-4 pb-28 sm:px-6 md:pb-8 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 bg-[#070a0f]" style={{ height: "env(safe-area-inset-top)" }} />
      <PwaInstallBanner />
      <TerminalHeader status={health} refreshing={refreshing} onRefresh={refreshNow} autoRefresh={quoteAuto} />
      <DataHealthBanner status={health} refreshing={refreshing} onRefresh={refreshNow} />
      <DashboardTabs
        tab={tab}
        onChange={openTab}
        badges={{
          today: unreadAlerts ? String(unreadAlerts) : null,
          stock: state.activeTicker,
        }}
      />

      <div className="mt-3 grid gap-5 md:mt-0 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="hidden xl:block">{searchAndWatchlist}</aside>

        <div className="min-w-0">
          {/* 1. Home Tab: Search + Market Strip + Watchlist + Compact Brief/Alerts + Unified Market Hub */}
          <section hidden={tab !== "today"} className="space-y-4">
            <div className="xl:hidden">
              <div className="rounded-2xl border border-white/[.08] bg-[#0e131c] p-3">
                {searchBox}
              </div>
            </div>

            <MarketStrip onOpenShortTerm={() => openShortTermFor(state.activeTicker, "pulse")} />

            <div className="xl:hidden">{watchlistPanel}</div>

            <TargetPriceAlertsCard watchlistStocks={state.watchlist} onSelectTicker={openTicker} />

            <TodayBriefCard
              alerts={briefAlerts}
              events={briefEvents}
              onSelect={openTicker}
              onJumpCalendar={() => {
                setHomeSub("calendar");
                document.getElementById("market-hub")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            />

            <div id="panel-alerts" className="rounded-2xl border border-white/[.08] bg-[#0e131c] px-4 py-3">
              <AlertCenter onSelect={openTicker} onUnreadChange={setUnreadAlerts} onAlertsChange={setBriefAlerts} />
            </div>

            {/* Unified Market & Macro Hub (replaces 5 stacked panels with 1 clean segmented card) */}
            <section id="market-hub" className="scroll-mt-20 rounded-2xl border border-white/[.08] bg-[#0e131c] p-4 sm:p-5">
              <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-[#070a0f] p-1 text-xs">
                {([
                  ["calendar", "ปฏิทินข่าวแรง"],
                  ["fed", "Fed · ดอกเบี้ย"],
                  ["macro", "CPI · การจ้างงาน"],
                  ["overview", "สรุป Watchlist"],
                  ["strength", "แข็งกว่าตลาด"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={homeSub === id}
                    onClick={() => setHomeSub(id)}
                    className={`shrink-0 rounded-lg px-3 py-1.5 font-semibold transition ${
                      homeSub === id ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div hidden={homeSub !== "calendar"}>
                <EventCalendar onSelect={openTicker} onEventsChange={setBriefEvents} />
              </div>
              {homeSub === "fed" ? <FedPanel /> : null}
              {homeSub === "macro" ? <MacroPanel /> : null}
              {homeSub === "overview" ? <WatchlistOverview tickers={watchlistTickers} onSelect={openTicker} /> : null}
              {homeSub === "strength" ? <StrengthRanking onSelect={openTicker} /> : null}
            </section>

            <div className="xl:hidden">
              <Panel id="sync-mobile" defaultOpen={false} title="สำรอง / ย้ายข้อมูล" subtitle="ส่งออกหรือนำเข้า Watchlist และผลตรวจ Halal">
                <DataSyncPanel />
              </Panel>
            </div>
          </section>

          {/* 2. Stock Analysis Tab: Hero Card + 3 Segmented Sub-Tabs (Chart+Zones | Halal | News+Market) */}
          <section hidden={tab !== "stock"} className="space-y-4">
            {!state.activeTicker ? (
              <PanelEmpty message="ค้นหาหรือเลือกหุ้นจากหน้าหลักเพื่อดูกราฟ โซนรับ-ต้าน และสถานะ Halal" />
            ) : (
              <>
                <Panel
                  action={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowQuickAlert((v) => !v)}
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          showQuickAlert
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                            : "border-white/15 bg-[#141b26] text-slate-200 hover:border-emerald-400/40"
                        }`}
                      >
                        🔔 ตั้งราคา
                      </button>
                      <button
                        type="button"
                        onClick={() => openShortTermFor(state.activeTicker, "setup")}
                        className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20"
                      >
                        ⚡ แผน +10%
                      </button>
                      {savedTickers.has(state.activeTicker) ? (
                        <span className="rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300">
                          ✓ Watchlist
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addTicker(state.activeTicker!)}
                          className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          + Watchlist
                        </button>
                      )}
                    </div>
                  }
                >
                  {showQuickAlert ? (
                    <div className="mb-4 rounded-xl border border-emerald-400/25 bg-[#141b26] p-3">
                      <p className="mb-2 text-xs font-bold text-emerald-200">🔔 ตั้งแจ้งเตือนราคาเป้าหมายของ {state.activeTicker} (เข้า iPhone)</p>
                      <QuickTargetAlertForm
                        key={state.activeTicker}
                        defaultTicker={state.activeTicker}
                        defaultPrice={quoteEnvelope?.data?.extendedHours?.price ?? quoteEnvelope?.data?.price ?? null}
                      />
                    </div>
                  ) : null}
                  {quoteEnvelope?.data ? (
                    <>
                      <StockSnapshot quote={quoteEnvelope.data} displayPrice={displayPrice} />
                      <SourceMeta meta={quoteEnvelope.meta} />
                    </>
                  ) : quoteEnvelope ? (
                    <>
                      <PanelEmpty message={`ไม่มีราคาที่ใช้ได้ · ${quoteEnvelope.meta.status}`} />
                      <SourceMeta meta={quoteEnvelope.meta} />
                    </>
                  ) : live.panels.quote.error ? (
                    <PanelError message={live.panels.quote.error} onRetry={() => setRefresh((v) => v + 1)} />
                  ) : (
                    <PanelLoading message="กำลังโหลดราคาจริง…" />
                  )}
                </Panel>

                {/* 3 Clean Sub-Tabs inside Stock Analysis */}
                <div role="tablist" className="grid grid-cols-3 gap-1 rounded-2xl border border-white/[.08] bg-[#0e131c] p-1 text-xs">
                  {([
                    ["chart", "กราฟ & โซนรับ"],
                    ["halal", "สถานะ Halal"],
                    ["news", "ข่าว & เทียบตลาด"],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={stockSub === id}
                      onClick={() => setStockSub(id)}
                      className={`rounded-xl py-2 font-semibold transition ${
                        stockSub === id ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Sub-Tab 1: Chart FIRST, immediately followed by Support/Resistance Zones & Planner */}
                <div hidden={stockSub !== "chart"} className="space-y-4">
                  <Panel id="chart" title="กราฟราคา">
                    {historyEnvelope?.data?.length && technical ? (
                      <>
                        <PriceChart
                          key={state.activeTicker}
                          ticker={state.activeTicker}
                          client={client}
                          now={clock}
                          analysisEnabled={canAnalyzeChart(live, state.activeTicker)}
                          bars={historyEnvelope.data}
                          meta={historyEnvelope.meta}
                          view={live.chartView}
                          onViewChange={(chartView) => setLive((current) => ({ ...current, chartView }))}
                          onPatternsChange={setFoundPatterns}
                        />
                        {live.panels.history.loading ? <p className="mt-2 text-[10px] text-emerald-300">กำลังอัปเดตช่วง {live.chartView}…</p> : null}
                        {live.panels.history.error ? <p className="mt-2 text-[10px] text-amber-300">{live.panels.history.error}</p> : null}
                        <details className="mt-3 rounded-xl border border-white/[.07] bg-[#141b26]/50 p-3">
                          <summary className="cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                            ดูอินดิเคเตอร์เทคนิค (RSI · MACD · EMA · Volume) ▾
                          </summary>
                          <div className="mt-3">
                            <IndicatorPanel snapshot={technical} price={historyEnvelope.data.at(-1)?.close} timeframe={CHART_VIEW_LABEL[live.chartView].plain} />
                          </div>
                        </details>
                        <SourceMeta meta={historyEnvelope.meta} />
                      </>
                    ) : historyEnvelope ? (
                      <>
                        <PanelEmpty message={`ไม่มีกราฟที่ใช้ได้ · ${historyEnvelope.meta.status}`} className="h-72" />
                        <SourceMeta meta={historyEnvelope.meta} />
                      </>
                    ) : live.panels.history.error ? (
                      <PanelError message={live.panels.history.error} onRetry={() => setRefresh((v) => v + 1)} className="min-h-72" />
                    ) : (
                      <PanelLoading message="กำลังโหลดกราฟและอินดิเคเตอร์…" className="h-72" />
                    )}
                  </Panel>

                  <Panel id="zones" title="โซนรับ-ต้าน · เช็กลิสต์ · วางแผนซื้อ">
                    <PriceZonesPanel
                      key={`${state.activeTicker}-${zonesRev}`}
                      ticker={state.activeTicker}
                      embedded
                      onLevelsLoaded={setLevelsData}
                    />
                  </Panel>
                </div>

                {/* Sub-Tab 2: Unified Halal Hub (SEC Screening + Zoya/Musaffa + Manual Review Form — ZERO duplication) */}
                {stockSub === "halal" ? (
                  <div className="space-y-4">
                    {activeHalalCheck ? (
                      <Panel title="บันทึกผลตรวจ Halal เอง (Zoya / Musaffa)">
                        <HalalReviewForm
                          key={state.activeTicker}
                          ticker={state.activeTicker}
                          halal={activeHalalCheck}
                          defaultOpen={!activeHalalCheck.ready && activeHalalCheck.status !== "FAIL"}
                          onSaved={() => {
                            invalidateLevelsCache(state.activeTicker!);
                            setZonesRev((v) => v + 1);
                          }}
                        />
                      </Panel>
                    ) : null}
                    <Panel id="halal" title="รายละเอียดคัดกรอง Halal จากงบ SEC">
                      {halalEnvelope?.data ? (
                        <>
                          <HalalStatusPanel assessment={halalEnvelope.data} />
                          <SourceMeta meta={halalEnvelope.meta} />
                        </>
                      ) : halalEnvelope ? (
                        <>
                          <PanelEmpty
                            message={halalEnvelope.meta.status === "CONFIGURATION_REQUIRED" ? "ต้องตั้ง SEC_USER_AGENT ใน Environment Variables" : "ไม่มีข้อมูล SEC/Halal ที่ใช้ได้"}
                            className="h-56"
                          />
                          <SourceMeta meta={halalEnvelope.meta} />
                        </>
                      ) : live.panels.fundamentals.error ? (
                        <PanelError message={live.panels.fundamentals.error} onRetry={() => setRefresh((v) => v + 1)} className="min-h-56" />
                      ) : (
                        <PanelLoading message="กำลังตรวจ SEC / Halal…" className="h-56" />
                      )}
                    </Panel>
                  </div>
                ) : null}

                {/* Sub-Tab 3: News, Relative Strength, Profit Calculator & Pattern Guide */}
                {stockSub === "news" ? (
                  <div className="space-y-4">
                    <Panel id="news" title="ข่าวและปัจจัยหนุน">
                      {newsEnvelope?.data ? (
                        <>
                          <CatalystFeed items={newsEnvelope.data} meta={newsEnvelope.meta} filter={filter} onFilterChange={setFilter} />
                          <SourceMeta meta={newsEnvelope.meta} />
                        </>
                      ) : newsEnvelope ? (
                        <>
                          <PanelEmpty message={`ไม่มีข่าวที่ใช้ได้ · ${newsEnvelope.meta.status}`} />
                          <SourceMeta meta={newsEnvelope.meta} />
                        </>
                      ) : live.panels.news.error ? (
                        <PanelError message={live.panels.news.error} onRetry={() => setRefresh((v) => v + 1)} />
                      ) : (
                        <PanelLoading message="กำลังโหลดข่าว…" className="h-44" />
                      )}
                    </Panel>

                    <Panel id="stock-strength" title="แข็งหรืออ่อนกว่าตลาด" subtitle="เทียบ SPY · QQQ · กลุ่มอุตสาหกรรม">
                      <StrengthPanel key={state.activeTicker} ticker={state.activeTicker} />
                    </Panel>

                    <Panel id="calculator" defaultOpen={false} title="คำนวณกำไร" subtitle="ลองตัวเลขซื้อ-ขาย ค่าคอม และเงินบาท">
                      {quoteEnvelope?.data ? (
                        <ProfitCalculator defaultEntryPriceUsd={quoteEnvelope.data.price} />
                      ) : (
                        <PanelLoading message="กำลังโหลดราคา…" className="h-36" />
                      )}
                    </Panel>

                    <Panel id="pattern-guide" defaultOpen={false} title="คู่มือรูปแบบกราฟ 19 แบบ" subtitle="ภาพร่าง ความหมาย และวิธีวางแผน">
                      <PatternGuide found={foundPatterns} ticker={state.activeTicker} />
                    </Panel>
                  </div>
                ) : null}
              </>
            )}
          </section>

          {/* 3. Find Stocks Tab: Segmented Switch between Stage 2 Scanner & News Radar */}
          <section hidden={tab !== "find"} className="space-y-4">
            <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl border border-white/[.08] bg-[#0e131c] p-1 text-xs">
              {([
                ["stage2", "สแกน Stage 2 ใกล้โซนรับ"],
                ["radar", "เรดาร์ข่าว & แรงซื้อ"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={findSub === id}
                  onClick={() => setFindSub(id)}
                  className={`rounded-xl py-2 font-semibold transition ${
                    findSub === id ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div hidden={findSub !== "stage2"}>
              <Panel title="หาหุ้น Stage 2 ที่ใกล้โซนรับ">
                <StageScanPanel onSelect={openTicker} />
              </Panel>
            </div>
            <div hidden={findSub !== "radar"}>
              <Panel id="radar" title="เรดาร์หุ้นจากข่าวและราคา" subtitle="หาหุ้นใหม่จากข่าวและแรงซื้อขาย">
                <DiscoveryPanel client={client} onSelect={openTicker} onAdd={addTicker} />
              </Panel>
            </div>
          </section>

          {/* 4. Isolated Short-Term Tab (only mounts when opened) */}
          <section hidden={tab !== "short-term"} className="space-y-4">
            {tab === "short-term" ? (
              <ShortTermWorkspace
                key={shortInitSection}
                activeTicker={state.activeTicker}
                savedTickers={savedTickers}
                onOpenFullStock={openTicker}
                onAddWatchlist={addTicker}
                initialSection={shortInitSection}
              />
            ) : null}
          </section>
        </div>
      </div>

      <MobileBottomNav
        tab={tab}
        onChange={openTab}
        badges={{
          today: unreadAlerts ? String(unreadAlerts) : null,
          stock: state.activeTicker,
        }}
      />
    </main>
  );
}
