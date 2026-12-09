import type { HalalAssessment } from "./halal.ts";
import type { DataSourceMeta } from "../types/data-source.ts";
import type { DiscoveryCandidateResult, DiscoveryCategory, DiscoveryComponent, DiscoveryMetrics } from "../types/discovery.ts";

export const CATEGORY_WEIGHTS={QUALITY_CATALYST:[30,25,20,15,10],DEEP_PULLBACK:[25,25,20,15,15],MOMENTUM:[25,25,20,15,15],SPECULATIVE:[25,25,20,15,15]} as const;
const clamp=(value:number,min=0,max=1)=>Math.min(max,Math.max(min,value));
const component=(name:string,weight:number,ratio:number):DiscoveryComponent=>({name,weight,score:Math.round(weight*clamp(ratio))});
const ratio=(value:number|null,low:number,high:number)=>value===null?0:clamp((value-low)/(high-low));

export interface DiscoveryScoringInput {ticker:string;metrics:DiscoveryMetrics;halal:HalalAssessment;halalMeta:DataSourceMeta|null;positiveCatalystStrength:number;sourceMeta:DataSourceMeta[];evaluatedAt:string;price?:number;}

function evidenceRatio(halal:HalalAssessment){return halal.status==="PASS"?1:halal.status==="REVIEW_REQUIRED"?.5:0;}
function liquidityRatio(metrics:DiscoveryMetrics){return metrics.averageDollarVolume20d===null?0:clamp(metrics.averageDollarVolume20d/5_000_000);}

export function scoreQualityCatalyst(input:DiscoveryScoringInput){const m=input.metrics;return [component("SEC Halal evidence",30,evidenceRatio(input.halal)),component("Positive catalyst",25,input.positiveCatalystStrength),component("Trend",20,m.emaAlignment==="BULLISH"?1:m.emaAlignment==="MIXED"?.5:0),component("Liquidity",15,liquidityRatio(m)),component("Risk quality",10,m.atrPercent14===null?0:1-clamp(m.atrPercent14/20))];}
export function scoreDeepPullback(input:DiscoveryScoringInput){const m=input.metrics;const draw=m.drawdownFrom52WeekHighPct===null?0:(m.drawdownFrom52WeekHighPct<=-20&&m.drawdownFrom52WeekHighPct>=-65?1:.3);return [component("52-week drawdown",25,draw),component("Stabilization / recovery",25,ratio(m.return5d,-5,5)),component("SEC Halal evidence",20,evidenceRatio(input.halal)),component("Volume confirmation",15,ratio(m.relativeVolume,.5,2)),component("Catalyst context",15,input.positiveCatalystStrength)];}
export function scoreMomentum(input:DiscoveryScoringInput){const m=input.metrics;const context=m.emaAlignment==="BULLISH"&&(m.macdHistogram??0)>0&&(m.rsi14??0)>=50?1:m.emaAlignment==="BULLISH"?.6:.2;return [component("Relative volume",25,ratio(m.relativeVolume,1,3)),component("20-day breakout",25,ratio(m.breakoutPercent20d,0,10)),component("EMA / MACD / RSI",20,context),component("Catalyst",15,input.positiveCatalystStrength),component("Liquidity",15,liquidityRatio(m))];}
export function scoreSpeculative(input:DiscoveryScoringInput){const m=input.metrics;const expansion=Math.max(ratio(m.atrPercent14,3,15),ratio(Math.abs(m.gapPercent??0),2,20));return [component("ATR / gap expansion",25,expansion),component("Relative volume",25,ratio(m.relativeVolume,1,3)),component("Price acceleration",20,Math.max(ratio(m.return5d,0,15),ratio(m.return20d,0,30))),component("Catalyst",15,input.positiveCatalystStrength),component("Liquidity",15,liquidityRatio(m))];}

const scorers:Record<DiscoveryCategory,(input:DiscoveryScoringInput)=>DiscoveryComponent[]>={QUALITY_CATALYST:scoreQualityCatalyst,DEEP_PULLBACK:scoreDeepPullback,MOMENTUM:scoreMomentum,SPECULATIVE:scoreSpeculative};

export function scoreDiscoveryCandidate(input:DiscoveryScoringInput):DiscoveryCandidateResult[]{
  if(input.halal.status==="FAIL")return [];
  const unsafeMeta=input.sourceMeta.some((meta)=>["STALE_CACHE","MOCK_FALLBACK","CONFIGURATION_REQUIRED","UNAVAILABLE"].includes(meta.status));
  const trustedHalal=Boolean(input.halalMeta&&input.halalMeta.provider==="SEC EDGAR"&&["LIVE","FRESH_CACHE"].includes(input.halalMeta.status));
  const illiquid=(input.metrics.averageDollarVolume20d??0)<1_000_000;
  const extremeRisk=(input.metrics.atrPercent14??0)>=15||Math.abs(input.metrics.gapPercent??0)>=20;
  const actionability=extremeRisk?"BLOCKED":input.halal.status!=="PASS"||!trustedHalal||unsafeMeta||illiquid||!input.metrics.dataComplete?"REVIEW_ONLY":"ACTIONABLE";
  const allMeta=[...input.sourceMeta,...(input.halalMeta?[input.halalMeta]:[])];
  const sourceMeta=Object.freeze(allMeta.map((meta)=>Object.freeze({...meta}))) as Readonly<DataSourceMeta[]>;
  return (Object.keys(scorers) as DiscoveryCategory[]).flatMap((category)=>{
    const components=scorers[category](input);const score=components.reduce((sum,item)=>sum+item.score,0);
    if(score<65)return [];
    const reasons=[`${category} score ${score}/100 จากองค์ประกอบที่เปิดเผย`];if(input.metrics.drawdownFrom52WeekHighPct!==null)reasons.push(`ต่ำกว่าจุดสูงสุด 52 สัปดาห์ ${Math.abs(input.metrics.drawdownFrom52WeekHighPct).toFixed(1)}%`);if(input.metrics.return5d!==null)reasons.push(`ผลตอบแทน 5 วัน ${input.metrics.return5d>=0?"+":""}${input.metrics.return5d.toFixed(1)}%`);if(input.metrics.relativeVolume!==null)reasons.push(`Relative volume ${input.metrics.relativeVolume.toFixed(2)}x`);reasons.push(illiquid?"สภาพคล่องต่ำกว่า USD 1M/วัน":"ผ่านการตรวจสภาพคล่องเบื้องต้น");return [{ticker:input.ticker,category,score,band:score>=80?"STRONG":"WATCH",actionability,halalStatus:input.halal.status,extremeRisk,components,reasons,invalidationConditions:["ข้อมูลราคา/ข่าวเก่าหรือเปลี่ยนเป็น mock","ผล Halal ไม่เป็น PASS หรือสภาพคล่องต่ำกว่าเกณฑ์","ต้องเปิด Existing Analysis เพื่อตรวจ freshness, 2% risk, 15% allocation และอย่างน้อย 1.5R"],evaluatedAt:input.evaluatedAt,sourceMeta}];
  });
}

export function rankDiscoveryStageOne(metrics:DiscoveryMetrics):number{
  if(!metrics.dataComplete)return 0;
  const liquidity=liquidityRatio(metrics)*25;
  const volume=ratio(metrics.relativeVolume,.5,3)*25;
  const momentum=Math.max(ratio(metrics.return5d,-5,15),ratio(metrics.return20d,-10,30))*25;
  const structure=(metrics.emaAlignment==="BULLISH"?1:metrics.emaAlignment==="MIXED"?.5:.1)*15;
  const pullback=metrics.drawdownFrom52WeekHighPct!==null&&metrics.drawdownFrom52WeekHighPct<=-20&&metrics.drawdownFrom52WeekHighPct>=-65?10:0;
  return Math.round(liquidity+volume+momentum+structure+pullback);
}

export function sortDiscoveryCandidates(results:DiscoveryCandidateResult[]){return [...results].sort((left,right)=>right.score-left.score||left.ticker.localeCompare(right.ticker)||left.category.localeCompare(right.category));}
