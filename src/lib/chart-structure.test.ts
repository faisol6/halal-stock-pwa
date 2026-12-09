import test from "node:test";
import assert from "node:assert/strict";
import {analyzeChartStructure} from "./chart-structure.ts";
import type {OhlcvBar} from "../types/market.ts";
const start=Date.parse("2026-09-29T13:30:00Z");
function bars(prices:number[]):OhlcvBar[]{return prices.map((close,i)=>({date:new Date(start+i*300000).toISOString(),open:close-.1,high:close+.4,low:close-.4,close,volume:1000}));}
const warm=Array.from({length:60},(_,i)=>100+(i%2)*.1);
test("only closed candles contribute and malformed history has no signals",()=>{
 const input=bars([...warm,102,103]);
 const now=new Date(start+61*300000+60000);
 const r=analyzeChartStructure(input,"5m",now);
 assert.equal(r.bars.length,61);assert.equal(r.asOf,input[60].date);
 const invalid=analyzeChartStructure([...input,{...input[61],date:input[60].date}],"5m",new Date(start+100*300000));
 assert.equal(invalid.status,"insufficient");assert.equal(invalid.signals.length,0);
});
test("BOS and CHoCH appear at confirmation candles and remain stable as history grows",()=>{
 const input=bars([...warm,100,102,105,102,100,99,101,102,106,108,109,104,102,103,100,97,94]);
 const now=new Date(start+100*300000);
 const full=analyzeChartStructure(input,"5m",now);
 assert.ok(full.signals.some(s=>s.kind==="BOS"&&s.direction==="UP"&&s.time===input[68].date));
 assert.ok(full.signals.some(s=>s.kind==="CHoCH"&&s.direction==="DOWN"&&s.time===input[75].date));
 for(let length=61;length<=input.length;length++){
  const prefix=analyzeChartStructure(input.slice(0,length),"5m",now);
  assert.deepEqual(full.signals.filter(s=>Date.parse(s.time)<=Date.parse(input[length-1].date)),prefix.signals);
 }
});
test("demand zones require an impulse and volume and stop when a closed candle breaks them",()=>{
 const input=bars([...warm,100,104,105,100,98]);input[61].volume=2000;input[61].open=100;input[61].low=99.9;
 const r=analyzeChartStructure(input,"5m",new Date(start+100*300000));
 const zone=r.zones.find(z=>z.kind==="DEMAND"&&z.confirmedAt===input[61].date);
 assert.ok(zone);assert.equal(zone.low,99.6);assert.equal(zone.high,100);
 assert.equal(zone.brokenAt,input[64].date);
 const lowVolume=input.map(b=>({...b,volume:1000}));
 assert.equal(analyzeChartStructure(lowVolume,"5m",new Date(start+100*300000)).zones.length,0);
});
test("bearish RSI divergence is marked only after the second price pivot is confirmed",()=>{
 const input=bars([...warm,104,110,115,120,116,110,105,100,...Array(10).fill(100),110,118,121,117,115]);
 const r=analyzeChartStructure(input,"5m",new Date(start+150*300000));
 const signal=r.signals.find(s=>s.kind==="DIVERGENCE"&&s.direction==="DOWN");
 assert.ok(signal);assert.equal(signal.time,input.at(-1)!.date);
 assert.equal(signal.origin,input.at(-3)!.date);
 assert.equal(analyzeChartStructure(input.slice(0,-1),"5m",new Date(start+150*300000)).signals.some(s=>s.kind==="DIVERGENCE"),false);
});
