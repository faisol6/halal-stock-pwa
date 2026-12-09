import assert from "node:assert/strict";
import test from "node:test";
import type { OhlcvBar } from "../types/market.ts";
import { buildDiscoveryMetrics } from "./discovery-metrics.ts";

const bars=(count:number):OhlcvBar[]=>Array.from({length:count},(_,index)=>{const close=10+index*.1;return {date:new Date(Date.UTC(2025,0,index+1)).toISOString(),open:close-.05,high:close+.2,low:close-.2,close,volume:100_000+index*100};});

test("builds finite liquidity, drawdown, volatility, return, and indicator metrics",()=>{
  const input=bars(260);const result=buildDiscoveryMetrics(input);
  assert.ok((result.averageDollarVolume20d??0)>1_000_000);
  assert.ok(Number.isFinite(result.relativeVolume));
  assert.ok((result.drawdownFrom52WeekHighPct??-1)<=0);
  assert.ok((result.atrPercent14??0)>0);
  assert.ok((result.return5d??0)>0);assert.ok((result.return20d??0)>0);
  assert.equal(result.emaAlignment,"BULLISH");assert.equal(result.dataComplete,true);
});

test("insufficient and zero price or volume never create infinity or invented signals",()=>{
  const input=bars(8).map((bar,index)=>index===7?{...bar,close:0,volume:0}:bar);
  const result=buildDiscoveryMetrics(input);
  for(const value of Object.values(result))if(typeof value==="number")assert.ok(Number.isFinite(value));
  assert.equal(result.averageDollarVolume20d,null);assert.equal(result.relativeVolume,null);
  assert.equal(result.dataComplete,false);assert.ok(result.missing.length>0);
});

test("intraday input supplies a finite opening gap when available",()=>{
  const daily=bars(60);const prior=daily.at(-1)!.close;
  const result=buildDiscoveryMetrics(daily,[{date:"2026-01-01T14:30:00Z",open:prior*1.05,high:prior*1.06,low:prior*1.04,close:prior*1.055,volume:5000}]);
  assert.ok(Math.abs((result.gapPercent??0)-5)<0.0001);
});
