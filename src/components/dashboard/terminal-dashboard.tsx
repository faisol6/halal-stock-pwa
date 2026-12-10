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
import { PanelEmpty, PanelError, PanelLoading } from "./panel-state";
import { SourceMeta } from "./source-meta";
import { ExternalComparison } from "./external-comparison";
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

  const selectTicker = (ticker: string) =>
    setState((current) => ({ ...selectDashboardTicker(current, ticker), activeTicker: ticker.toUpperCase(), query: "" }));
  const [tab, openTab] = useDashboardTab();
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [foundPatterns, setFoundPatterns] = useState<ChartPattern[]>([]);
  const [briefAlerts, setBriefAlerts] = useState<Alert[] | null>(null);
  const [briefEvents, setBriefEvents] = useState<CalendarEvent[] | null>(null);

  const openTicker = (ticker: string) => {
    selectTicker(ticker);
    openTab("stock");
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

  const searchAndWatchlist = (
    <div className="space-y-5">
      <Panel title="ค้นหาหุ้น">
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
        {searchMeta ? <SourceMeta meta={searchMeta} /> : null}
      </Panel>
      <Panel title="Watchlist ของฉัน" action={<span className="text-[11px] text-slate-500">{watchlistTickers.length}/100</span>}>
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
      <Panel id="sync" defaultOpen={false} title="สำรอง / ย้ายข้อมูล" subtitle="ส่งออกหรือนำเข้า Watchlist และผลตรวจ Halal">
        <DataSyncPanel />
      </Panel>
    </div>
  );

  return (
    <main className="pt-safe mx-auto min-h-screen w-full max-w-[1600px] px-4 pb-28 sm:px-6 md:pb-8 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 bg-[#090b10]" style={{ height: "env(safe-area-inset-top)" }} />
      <PwaInstallBanner />
      <TerminalHeader status={health} refreshing={refreshing} onRefresh={refreshNow} autoRefresh={quoteAuto} />
      <DataHealthBanner status={health} refreshing={refreshing} onRefresh={refreshNow} />
      <DashboardTabs
        tab={tab}
        onChange={openTab}
        badges={{
          today: unreadAlerts ? String(unreadAlerts) : null,
          stock: state.activeTicker,
          watchlist: watchlistTickers.length ? String(watchlistTickers.length) : null,
        }}
      />

      <div className="grid gap-5 xl:grid-cols-[290px_minmax(0,1fr)]">
        <aside className="hidden xl:block">{searchAndWatchlist}</aside>

        <div className="min-w-0">
          {/* Today tab */}
          <section hidden={tab !== "today"} className="space-y-5">
            <TodayBriefCard alerts={briefAlerts} events={briefEvents} onSelect={openTicker} />
            <Panel id="alerts" title="แจ้งเตือน Watchlist" subtitle="หุ้นที่แตะโซนรับหรือผ่านเช็กลิสต์ · ตรวจทุก 5 นาที">
              <AlertCenter onSelect={openTicker} onUnreadChange={setUnreadAlerts} onAlertsChange={setBriefAlerts} />
            </Panel>
            <Panel id="calendar" title="ปฏิทินข่าวแรง" subtitle="งบ Watchlist · Fed · เงินเฟ้อ · การจ้างงาน ใน 45 วันข้างหน้า">
              <EventCalendar onSelect={openTicker} onEventsChange={setBriefEvents} />
            </Panel>
            <Panel id="strength" defaultOpen={false} title="ใครแข็งกว่าตลาด" subtitle="หุ้นใน Watchlist เทียบ SPY">
              <StrengthRanking onSelect={openTicker} />
            </Panel>
            <Panel id="watchlist-overview" defaultOpen={false} title="สรุป Watchlist" subtitle="Stage และระยะห่างจากโซนรับของทุกตัว">
              <WatchlistOverview tickers={watchlistTickers} onSelect={openTicker} />
            </Panel>
            <Panel id="fed" defaultOpen={false} title="Fed · ดอกเบี้ย" subtitle="ดอกเบี้ยปัจจุบัน ทิศทาง และวันประชุมถัดไป">
              <FedPanel />
            </Panel>
            <Panel id="macro" defaultOpen={false} title="เงินเฟ้อและการจ้างงาน" subtitle="ตัวเลขล่าสุดจาก BLS">
              <MacroPanel />
            </Panel>
          </section>

          {/* Stock analysis tab */}
          <section hidden={tab !== "stock"} className="space-y-5">
            {state.activeTicker ? null : (
              <PanelEmpty message="เลือกหุ้นจากแท็บ Watchlist หรือแท็บหาหุ้น เพื่อดูกราฟ โซนรับ และสถานะ Halal" />
            )}
            <Panel
              title={state.activeTicker ? `ภาพรวม ${state.activeTicker}` : "ภาพรวมหุ้น"}
              action={
                state.activeTicker ? (
                  savedTickers.has(state.activeTicker) ? (
                    <span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                      อยู่ใน Watchlist
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addTicker(state.activeTicker!)}
                      className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/20"
                    >
                      + เพิ่ม Watchlist
                    </button>
                  )
                ) : null
              }
            >
              {quoteEnvelope?.data ? (
                <>
                  <StockSnapshot quote={quoteEnvelope.data} displayPrice={displayPrice} />
                  <ExternalComparison ticker={quoteEnvelope.data.ticker} />
                  <SourceMeta meta={quoteEnvelope.meta} />
                </>
              ) : quoteEnvelope ? (
                <>
                  <PanelEmpty message={`ไม่มีราคาที่ใช้ได้ · ${quoteEnvelope.meta.status}`} />
                  <SourceMeta meta={quoteEnvelope.meta} />
                </>
              ) : live.panels.quote.error ? (
                <PanelError message={live.panels.quote.error} onRetry={() => setRefresh((v) => v + 1)} />
              ) : state.activeTicker ? (
                <PanelLoading message="กำลังโหลดราคาจริง…" />
              ) : null}
            </Panel>

            {state.activeTicker ? (
              <Panel id="zones" title="โซนรับ · Stage · เช็กลิสต์" subtitle="ภาพใหญ่รายสัปดาห์ โซนรับ 1–2–3 ข่าว และ Halal">
                <PriceZonesPanel key={state.activeTicker} ticker={state.activeTicker} />
              </Panel>
            ) : null}

            <div className="grid items-start gap-5">
              <Panel id="chart" title="กราฟและเทคนิค" subtitle="กรอบแนวโน้ม · แท่งโมเมนตัม · รูปแบบกราฟ">
                {historyEnvelope?.data?.length && technical ? (
                  <>
                    <PriceChart
                      key={state.activeTicker ?? "none"}
                      ticker={state.activeTicker ?? undefined}
                      client={client}
                      now={clock}
                      analysisEnabled={canAnalyzeChart(live, state.activeTicker)}
                      bars={historyEnvelope.data}
                      meta={historyEnvelope.meta}
                      view={live.chartView}
                      onViewChange={(chartView) => setLive((current) => ({ ...current, chartView }))}
                      onPatternsChange={setFoundPatterns}
                    />
                    {live.panels.history.loading ? <p className="mt-2 text-[10px] text-sky-300">กำลังอัปเดตช่วง {live.chartView}…</p> : null}
                    {live.panels.history.error ? <p className="mt-2 text-[10px] text-amber-300">{live.panels.history.error}</p> : null}
                    <div className="mt-4">
                      <IndicatorPanel snapshot={technical} price={historyEnvelope.data.at(-1)?.close} timeframe={CHART_VIEW_LABEL[live.chartView].plain} />
                    </div>
                    <SourceMeta meta={historyEnvelope.meta} />
                  </>
                ) : historyEnvelope ? (
                  <>
                    <PanelEmpty message={`ไม่มีกราฟที่ใช้ได้ · ${historyEnvelope.meta.status}`} className="h-80" />
                    <SourceMeta meta={historyEnvelope.meta} />
                  </>
                ) : live.panels.history.error ? (
                  <PanelError message={live.panels.history.error} onRetry={() => setRefresh((v) => v + 1)} className="min-h-80" />
                ) : state.activeTicker ? (
                  <PanelLoading message="กำลังคำนวณ Indicators…" className="h-80" />
                ) : (
                  <PanelEmpty message="เลือกหุ้นเพื่อดูกราฟและอินดิเคเตอร์" className="h-48" />
                )}
              </Panel>

              {state.activeTicker ? (
                <Panel id="stock-strength" title="แข็งหรืออ่อนกว่าตลาด" subtitle="เทียบ SPY · QQQ · กลุ่มอุตสาหกรรม">
                  <StrengthPanel key={state.activeTicker} ticker={state.activeTicker} />
                </Panel>
              ) : null}

              {state.activeTicker ? (
                <Panel id="pattern-guide" defaultOpen={false} title="คู่มือรูปแบบกราฟ 19 แบบ" subtitle="ภาพร่าง ความหมาย วิธีวางแผน และผลทดสอบย้อนหลัง">
                  <PatternGuide found={foundPatterns} ticker={state.activeTicker} />
                </Panel>
              ) : null}

              <Panel id="halal" title="สถานะ Halal" subtitle="คัดกรองเบื้องต้นจากงบที่ยื่น SEC">
                {halalEnvelope?.data ? (
                  <>
                    <HalalStatusPanel assessment={halalEnvelope.data} />
                    <SourceMeta meta={halalEnvelope.meta} />
                  </>
                ) : halalEnvelope ? (
                  <>
                    <PanelEmpty
                      message={halalEnvelope.meta.status === "CONFIGURATION_REQUIRED" ? "ต้องตั้ง SEC_USER_AGENT ใน Environment Variables" : "ไม่มีข้อมูล SEC/Halal ที่ใช้ได้"}
                      className="h-64"
                    />
                    <SourceMeta meta={halalEnvelope.meta} />
                  </>
                ) : live.panels.fundamentals.error ? (
                  <PanelError message={live.panels.fundamentals.error} onRetry={() => setRefresh((v) => v + 1)} className="min-h-64" />
                ) : state.activeTicker ? (
                  <PanelLoading message="กำลังตรวจ SEC / Halal…" className="h-64" />
                ) : (
                  <PanelEmpty message="เลือกหุ้นเพื่อตรวจเกณฑ์ Halal จาก SEC" className="h-40" />
                )}
              </Panel>
            </div>

            <Panel id="calculator" defaultOpen={false} title="คำนวณกำไร" subtitle="ลองตัวเลขซื้อ-ขาย ค่าคอม และเงินบาท">
              {quoteEnvelope?.data ? (
                <ProfitCalculator defaultEntryPriceUsd={quoteEnvelope.data.price} />
              ) : (
                <PanelLoading message="เลือกหุ้นเพื่อคำนวณกำไร…" className="h-48" />
              )}
            </Panel>

            <Panel id="news" title="ข่าวและปัจจัยหนุน" subtitle="ข่าวจากแหล่งสาธารณะ สรุปผลกระทบภาษาไทย">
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
              ) : state.activeTicker ? (
                <PanelLoading message="กำลังโหลดข่าว…" className="h-48" />
              ) : (
                <PanelEmpty message="เลือกหุ้นเพื่อดูข่าวล่าสุด" className="h-32" />
              )}
            </Panel>
          </section>

          {/* Find stocks tab */}
          <section hidden={tab !== "find"} className="space-y-5">
            <Panel title="หาหุ้น Stage 2 ที่ใกล้โซนรับ">
              <StageScanPanel onSelect={openTicker} />
            </Panel>
            <Panel id="radar" title="เรดาร์หุ้นจากข่าวและราคา" subtitle="หาหุ้นใหม่จากข่าวและแรงซื้อขาย">
              <DiscoveryPanel client={client} onSelect={openTicker} onAdd={addTicker} />
            </Panel>
          </section>

          {/* Isolated Short-Term tab (only mounts when opened so core tabs stay untouched and fast) */}
          <section hidden={tab !== "short-term"} className="space-y-5">
            {tab === "short-term" ? (
              <ShortTermWorkspace
                activeTicker={state.activeTicker}
                savedTickers={savedTickers}
                onOpenFullStock={openTicker}
                onAddWatchlist={addTicker}
              />
            ) : null}
          </section>

          {/* Mobile / Tablet Watchlist tab */}
          <section hidden={tab !== "watchlist"} className="space-y-5 xl:hidden">
            {searchAndWatchlist}
          </section>
        </div>
      </div>

      <MobileBottomNav
        tab={tab}
        onChange={openTab}
        badges={{
          today: unreadAlerts ? String(unreadAlerts) : null,
          stock: state.activeTicker,
          watchlist: watchlistTickers.length ? String(watchlistTickers.length) : null,
        }}
      />
    </main>
  );
}
