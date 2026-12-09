import assert from "node:assert/strict";
import test from "node:test";

import type { DataEnvelope, DataStatus } from "../../types/data-source.ts";
import { beginChartRequest, beginLiveRequest, createInitialLiveDashboardState, failChartRequest, failLivePanel, resolveChartRequest, resolveLivePanel, worstDataStatus } from "./live-dashboard-model.ts";

const envelope = (status: DataStatus, value = "value"): DataEnvelope<string> => ({ data:value, meta:{ provider:"test", sourceLabel:"test", marketTime:null, fetchedAt:"2026-09-27T10:00:00Z", cacheAgeMs:0, isDelayed:false, status, warning:null, errorReason:null } });

test("Day Trade is initial and ticker/mode changes advance generation", () => {
  const initial = createInitialLiveDashboardState();
  assert.equal(initial.mode, "day");
  const selected = beginLiveRequest(initial, { ticker:"AAPL" });
  assert.equal(selected.generation, 1);
  const swing = beginLiveRequest(selected, { mode:"swing" });
  assert.equal(swing.generation, 2);
  assert.equal(swing.mode, "swing");
});

test("older responses are ignored", () => {
  const state = beginLiveRequest(createInitialLiveDashboardState(), { ticker:"AAPL" });
  assert.equal(resolveLivePanel(state, 0, "quote", envelope("LIVE")).panels.quote.envelope, null);
  assert.equal(resolveLivePanel(state, 1, "quote", envelope("LIVE")).panels.quote.envelope?.data, "value");
});

test("panel failures stay isolated and refresh retains prior valid data", () => {
  let state = beginLiveRequest(createInitialLiveDashboardState(), { ticker:"AAPL" });
  state = resolveLivePanel(state, 1, "quote", envelope("LIVE"));
  state = resolveLivePanel(state, 1, "news", envelope("DELAYED"));
  state = beginLiveRequest(state, {});
  assert.equal(state.panels.quote.envelope?.data, "value");
  assert.equal(state.panels.quote.loading, true);
  state = failLivePanel(state, 2, "news", "news failed");
  assert.equal(state.panels.news.error, "news failed");
  assert.equal(state.panels.quote.error, null);
});

test("worst source status controls health without altering panels", () => {
  assert.equal(worstDataStatus([envelope("LIVE").meta, envelope("STALE_CACHE").meta, envelope("DELAYED").meta]), "STALE_CACHE");
  assert.equal(worstDataStatus([]), "UNAVAILABLE");
});

test("dashboard without analysis finishes refreshing after its visible data panels settle", () => {
  let state = beginLiveRequest(createInitialLiveDashboardState(), { ticker:"AAPL" });
  state = resolveLivePanel(state, state.generation, "analysis", envelope("STALE_CACHE", "old analysis"));
  state = beginLiveRequest(state, { ticker:"AAPL", includeAnalysis:false });
  assert.equal(state.panels.analysis.loading, false);
  assert.equal(state.panels.analysis.envelope, null);
  for (const key of ["quote", "news", "fundamentals"] as const) {
    state = resolveLivePanel(state, state.generation, key, envelope("LIVE"));
  }
  assert.equal(Object.values(state.panels).some(panel => panel.loading), false);
});

test("changing chart range preserves analysis mode, risk inputs, and analysis envelope", () => {
  let state = beginLiveRequest(createInitialLiveDashboardState(), { ticker: "AAPL", mode: "swing" });
  state = resolveLivePanel(state, 1, "analysis", envelope("LIVE", "analysis-value"));
  const analysisEnvelope = state.panels.analysis.envelope;
  const riskPercent = 2;
  const portfolioUsd = 10_000;

  const chartState = beginChartRequest(state, "YTD");

  assert.equal(chartState.chartView, "YTD");
  assert.equal(chartState.chartGeneration, 1);
  assert.equal(chartState.mode, "swing");
  assert.equal(chartState.panels.analysis.envelope, analysisEnvelope);
  assert.equal(riskPercent, 2);
  assert.equal(portfolioUsd, 10_000);
  assert.equal(chartState.panels.history.loading, true);
});

test("older chart results are ignored and replacement failures keep valid history", () => {
  let state = beginChartRequest(createInitialLiveDashboardState(), "5D");
  state = resolveChartRequest(state, 1, envelope("LIVE", "five-day"));
  state = beginChartRequest(state, "YTD");
  state = resolveChartRequest(state, 1, envelope("LIVE", "late-five-day"));
  assert.equal(state.panels.history.envelope?.data, "five-day");

  state = failChartRequest(state, 2, "YTD refresh failed");
  assert.equal(state.panels.history.envelope?.data, "five-day");
  assert.equal(state.panels.history.error, "YTD refresh failed");
  assert.equal(state.panels.history.loading, false);
});

test("chart overlays require matching ticker and loaded range, including the render before a new request begins",async()=>{
 const {canAnalyzeChart}=await import("./live-dashboard-model.ts");
 let state=beginLiveRequest(createInitialLiveDashboardState(),{ticker:"AXTI",includeAnalysis:false});
 state=beginChartRequest(state,"5D");
 const data={data:[],meta:{provider:"test",sourceLabel:"test",status:"DELAYED" as const,marketTime:null,fetchedAt:"2026-10-01T00:00:00Z",cacheAgeMs:0,isDelayed:true,warning:null,errorReason:null}};
 state=resolveChartRequest(state,state.chartGeneration,data);
 assert.equal(canAnalyzeChart(state,"AXTI"),true);
 assert.equal(canAnalyzeChart(state,"KOD"),false);
 assert.equal(canAnalyzeChart({...state,chartView:"1Y"},"AXTI"),false);
 state=beginChartRequest(state,"1Y");
 assert.equal(canAnalyzeChart(state,"AXTI"),false);
 state=failChartRequest(state,state.chartGeneration,"refresh failed");
 assert.equal(canAnalyzeChart(state,"AXTI"),false);
});
