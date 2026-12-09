import test from "node:test";
import assert from "node:assert/strict";
import {analyzeChartStructure} from "../../lib/chart-structure.ts";
import {structureMarkers,trendSummary} from "./structure-model.ts";
import type {OhlcvBar} from "../../types/market.ts";
import type {DataSourceMeta} from "../../types/data-source.ts";

const bars:OhlcvBar[]=Array.from({length:60},(_,i)=>({date:new Date(Date.UTC(2026,8,1,13,30+i*5)).toISOString(),open:100+i,high:101+i,low:99+i,close:100.5+i,volume:1000}));
const now=new Date("2026-10-01T00:00:00Z");
const meta:DataSourceMeta={provider:"test",sourceLabel:"Test",status:"DELAYED",marketTime:bars.at(-1)!.date,fetchedAt:now.toISOString(),cacheAgeMs:0,isDelayed:true,warning:null,errorReason:null};
test("markers use confirmation time, preserve simultaneous events and respect layer toggles",()=>{
 const structure=analyzeChartStructure(bars,"5m",now);
 const time=bars.at(-1)!.date;
 structure.signals=[{kind:"BOS",direction:"UP",time,origin:bars[20].date,price:160,level:155,reason:"confirmed"},{kind:"DIVERGENCE",direction:"DOWN",time,origin:bars[50].date,price:160,level:162,reason:"confirmed"}];
 const markers=structureMarkers(structure,{structure:true,divergence:true});
 assert.equal(markers.length,2);
 assert.equal(markers[0].time,Date.parse(time)/1000);
 assert.equal(markers[1].time,markers[0].time);
 assert.equal(structureMarkers(structure,{structure:false,divergence:true}).length,1);
 assert.equal(structureMarkers(structure,{structure:false,divergence:false}).length,0);
 assert.deepEqual(markers.map(m=>m.text),["ทะลุขึ้น","แรงซื้ออ่อน"]);
});
test("only the most recent signals are drawn so arrows do not pile up",()=>{
 const structure=analyzeChartStructure(bars,"5m",now);
 structure.signals=Array.from({length:20},(_,i)=>({kind:"BOS" as const,direction:"UP" as const,time:bars[30+i].date,origin:bars[20].date,price:160,level:155,reason:"confirmed"}));
 const markers=structureMarkers(structure,{structure:true,divergence:true});
 assert.equal(markers.length,8);
 assert.equal(markers.at(-1)!.time,Date.parse(bars[49].date)/1000);
});
test("timeframe trend is explicitly historical when stale and unavailable on mock or short history",()=>{
 const s=analyzeChartStructure(bars,"5m",now);
 assert.equal(trendSummary(s,meta).label,"ขาขึ้น");
 assert.equal(trendSummary(s,{...meta,status:"STALE_CACHE"}).quality,"ข้อมูลเก่า · ดูย้อนหลัง");
 assert.equal(trendSummary(s,{...meta,status:"MOCK_FALLBACK"}).label,"ไม่มีข้อมูลจริง");
 assert.equal(trendSummary(analyzeChartStructure(bars.slice(0,20),"5m",now),meta).label,"แท่งยังไม่พอสำหรับ EMA50");
});
