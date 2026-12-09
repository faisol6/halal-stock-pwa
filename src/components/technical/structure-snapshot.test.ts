import test from "node:test";
import assert from "node:assert/strict";
import {analyzeHistorySnapshot} from "./structure-model.ts";
import type {OhlcvBar} from "../../types/market.ts";
import type {DataSourceMeta} from "../../types/data-source.ts";
const start=Date.parse("2026-10-01T13:30:00Z");
const bars:OhlcvBar[]=Array.from({length:62},(_,i)=>({date:new Date(start+i*300000).toISOString(),open:100,high:101,low:99,close:100,volume:1000}));
const fetchedAt=new Date(start+61*300000+60_000).toISOString();
const meta:DataSourceMeta={provider:"Yahoo",sourceLabel:"Public",status:"FRESH_CACHE",marketTime:bars.at(-1)!.date,fetchedAt,cacheAgeMs:0,isDelayed:true,warning:null,errorReason:null};
test("a cached then-open candle never becomes confirmed from clock advancement alone",()=>{
 const early=analyzeHistorySnapshot(bars,"5m",meta,new Date(fetchedAt));
 const later=analyzeHistorySnapshot(bars,"5m",meta,new Date(start+80*300000));
 assert.equal(early.bars.length,61);
 assert.deepEqual(later,early);
 const refreshed=analyzeHistorySnapshot(bars,"5m",{...meta,fetchedAt:new Date(start+80*300000).toISOString()},new Date(start+80*300000));
 assert.equal(refreshed.bars.length,62);
});
test("invalid/future fetched timestamp or mocked history has no structure",()=>{
 for(const changed of [{fetchedAt:"invalid"},{fetchedAt:new Date(start+100*300000).toISOString()},{status:"MOCK_FALLBACK" as const},{provider:"mock"}]){
  const result=analyzeHistorySnapshot(bars,"5m",{...meta,...changed},new Date(start+80*300000));
  assert.equal(result.status,"insufficient");
  assert.equal(result.signals.length,0);
 }
});
