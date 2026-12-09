import type { AnalysisMode } from "../../types/analysis.ts";
import type { DataEnvelope, DataSourceMeta, DataStatus } from "../../types/data-source.ts";
import type { ChartView } from "../technical/chart-range.ts";

export type LivePanelKey = "quote" | "history" | "news" | "fundamentals" | "analysis";
export interface LivePanelState { envelope: DataEnvelope<unknown> | null; loading: boolean; error: string | null; }
export interface LiveDashboardState {
  ticker: string | null;
  mode: AnalysisMode;
  generation: number;
  chartView: ChartView;
  historyView: ChartView | null;
  chartGeneration: number;
  panels: Record<LivePanelKey, LivePanelState>;
}

const emptyPanel = (): LivePanelState => ({ envelope:null, loading:false, error:null });
export function createInitialLiveDashboardState(): LiveDashboardState {
  return { ticker:null, mode:"day", generation:0, chartView:"5D", historyView:null, chartGeneration:0, panels:{ quote:emptyPanel(), history:emptyPanel(), news:emptyPanel(), fundamentals:emptyPanel(), analysis:emptyPanel() } };
}

export function beginLiveRequest(state: LiveDashboardState, changes: { ticker?: string; mode?: AnalysisMode; includeAnalysis?: boolean }): LiveDashboardState {
  const tickerChanged = changes.ticker !== undefined && changes.ticker !== state.ticker;
  return {
    ...state, historyView:tickerChanged?null:state.historyView, ticker:changes.ticker ?? state.ticker, mode:changes.mode ?? state.mode, generation:state.generation+1,
    panels:Object.fromEntries(Object.entries(state.panels).map(([key,panel])=>{
      if (key === "analysis" && changes.includeAnalysis === false) return [key, emptyPanel()];
      if (key === "history") return [key, tickerChanged ? emptyPanel() : panel];
      return [key,{...(tickerChanged ? emptyPanel() : panel),loading:true,error:null}];
    })) as Record<LivePanelKey,LivePanelState>,
  };
}

export function beginChartRequest(state: LiveDashboardState, chartView: ChartView): LiveDashboardState {
  return {
    ...state,
    chartView,
    chartGeneration: state.chartGeneration + 1,
    panels: {
      ...state.panels,
      history: { ...state.panels.history, loading: true, error: null },
    },
  };
}

export function resolveChartRequest<T>(state: LiveDashboardState, generation: number, envelope: DataEnvelope<T>): LiveDashboardState {
  if (generation !== state.chartGeneration) return state;
  return { ...state, historyView:state.chartView, panels: { ...state.panels, history: { envelope: envelope as DataEnvelope<unknown>, loading: false, error: null } } };
}

export function failChartRequest(state: LiveDashboardState, generation: number, error: string): LiveDashboardState {
  if (generation !== state.chartGeneration) return state;
  return { ...state, panels: { ...state.panels, history: { ...state.panels.history, loading: false, error } } };
}

export function resolveLivePanel<T>(state: LiveDashboardState, generation: number, key: LivePanelKey, envelope: DataEnvelope<T>): LiveDashboardState {
  if (generation !== state.generation) return state;
  return { ...state, panels:{...state.panels,[key]:{ envelope:envelope as DataEnvelope<unknown>, loading:false, error:null }} };
}

export function failLivePanel(state: LiveDashboardState, generation: number, key: LivePanelKey, error: string): LiveDashboardState {
  if (generation !== state.generation) return state;
  return { ...state, panels:{...state.panels,[key]:{...state.panels[key],loading:false,error}} };
}

const rank: Record<DataStatus,number> = { LIVE:0,FRESH_CACHE:1,DELAYED:2,STALE_CACHE:3,MOCK_FALLBACK:4,CONFIGURATION_REQUIRED:5,UNAVAILABLE:6 };
export function worstDataStatus(items: DataSourceMeta[]): DataStatus {
  return items.length ? [...items].sort((a,b)=>rank[b.status]-rank[a.status])[0].status : "UNAVAILABLE";
}

export function canAnalyzeChart(state:LiveDashboardState,selectedTicker:string|null):boolean{
 return selectedTicker!==null&&state.ticker===selectedTicker&&state.historyView===state.chartView&&!!state.panels.history.envelope&&!state.panels.history.loading&&!state.panels.history.error;
}
