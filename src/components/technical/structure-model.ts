import type {SeriesMarker,UTCTimestamp} from "lightweight-charts";
import {analyzeChartStructure} from "../../lib/chart-structure.ts";
import type {ChartStructure} from "../../lib/chart-structure.ts";
import type {DataSourceMeta} from "../../types/data-source.ts";
import type {MarketInterval,OhlcvBar} from "../../types/market.ts";

export function analyzeHistorySnapshot(bars:OhlcvBar[],interval:MarketInterval,meta:DataSourceMeta,now:Date):ChartStructure{
 const fetched=Date.parse(meta.fetchedAt);
 if(!Number.isFinite(fetched)||fetched>now.getTime()||!Number.isFinite(now.getTime())||
  !["LIVE","DELAYED","FRESH_CACHE","STALE_CACHE"].includes(meta.status)||meta.provider.toLowerCase()==="mock"){
  return {...analyzeChartStructure([],interval,now),reason:"ไม่มีเวลาอ้างอิงหรือข้อมูลจริงที่ใช้ยืนยันแท่งปิด"};
 }
 // The snapshot cannot know the final OHLCV of a bar still open when fetched.
 // Advancing the wall clock alone must never create a new confirmed signal.
 return analyzeChartStructure(bars,interval,new Date(Math.min(now.getTime(),fetched)));
}

export interface StructureLayers {zones:boolean;structure:boolean;divergence:boolean;ema:boolean;trendLines:boolean;patterns:boolean;buyZones:boolean;channel:boolean;momentum:boolean;}
/** Technical mode: every layer the analyst can toggle. */
export const initialLayers:StructureLayers={zones:true,structure:true,divergence:true,ema:true,trendLines:false,patterns:true,buyZones:true,channel:true,momentum:true};
/** Simple mode for beginners: only the checklist zones and auto-drawn patterns, no signal arrows. */
export const simpleLayers:StructureLayers={zones:false,structure:false,divergence:false,ema:false,trendLines:false,patterns:true,buyZones:true,channel:true,momentum:true};
/** Short Thai marker words; the full meaning is in the legend under the chart. */
export const MARKER_TEXT={
 BOS:{UP:"ทะลุขึ้น",DOWN:"หลุดลง"},
 CHoCH:{UP:"กลับตัวขึ้น",DOWN:"กลับตัวลง"},
 DIVERGENCE:{UP:"แรงขายอ่อน",DOWN:"แรงซื้ออ่อน"},
} as const;
export const MAX_MARKERS=8;
export function structureMarkers(data:ChartStructure,layers:Pick<StructureLayers,"structure"|"divergence">):SeriesMarker<UTCTimestamp>[]{
 // Only the most recent signals: older arrows piled on top of each other were unreadable.
 return data.signals.filter(s=>s.kind==="DIVERGENCE"?layers.divergence:layers.structure).slice(-MAX_MARKERS).map(s=>({
  time:Math.floor(Date.parse(s.time)/1000) as UTCTimestamp,
  position:s.direction==="UP"?"belowBar":"aboveBar",
  shape:s.direction==="UP"?"arrowUp":"arrowDown",
  color:s.direction==="UP"?"#34d399":"#fb7185",
  text:MARKER_TEXT[s.kind][s.direction],
  size:1,
 }));
}
export function trendSummary(data:ChartStructure,meta:DataSourceMeta){
 const quality=meta.status==="STALE_CACHE"?"ข้อมูลเก่า · ดูย้อนหลัง":meta.status==="LIVE"?"แหล่งข้อมูล LIVE":meta.status==="FRESH_CACHE"?"ข้อมูลแคช":"ข้อมูลอาจล่าช้า";
 const usable=["LIVE","DELAYED","FRESH_CACHE","STALE_CACHE"].includes(meta.status)&&meta.provider.toLowerCase()!=="mock";
 const label=!usable?"ไม่มีข้อมูลจริง":data.status!=="ready"?"แท่งปิดไม่เพียงพอ":data.trend==="UNKNOWN"?"แท่งยังไม่พอสำหรับ EMA50":data.trend==="UP"?"ขาขึ้น":data.trend==="DOWN"?"ขาลง":"ผสม / ออกข้าง";
 return {label,quality,usable};
}
