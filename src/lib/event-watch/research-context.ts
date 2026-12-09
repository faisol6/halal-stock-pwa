import type {OhlcvBar} from "../../types/market.ts";
import type {DataSourceMeta} from "../../types/data-source.ts";
import {calculateEma} from "../indicators.ts";
import {nyDate} from "./early-momentum.ts";

export interface ResearchFrame {trend:"UP"|"DOWN"|"MIXED"|"UNKNOWN";bars:number;asOf:string|null;}
export interface ResearchContext {
 daily:ResearchFrame;weekly:ResearchFrame;monthly:ResearchFrame;
 alignment:"ALIGNED_UP"|"ALIGNED_DOWN"|"CONFLICTING"|"MIXED"|"INSUFFICIENT";
 from:string;to:string;
}
export function realResearchSnapshot(meta:DataSourceMeta,now:Date,maxAgeMs:number){
 const age=now.getTime()-Date.parse(meta.fetchedAt);
 return ["LIVE","DELAYED","FRESH_CACHE","STALE_CACHE"].includes(meta.status)&&!/mock/i.test(meta.provider)&&Number.isFinite(age)&&age>=0&&age<=maxAgeMs;
}
const nyClock=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function closedResearchBars(bars:OhlcvBar[],observedAt:Date){
 const day=nyDate(observedAt),parts=nyClock.formatToParts(observedAt);
 const minutes=Number(parts.find(p=>p.type==="hour")?.value)*60+Number(parts.find(p=>p.type==="minute")?.value);
 // Conservative 30-minute buffer for delayed daily feeds; early closes wait until this cutoff too.
 return bars.filter(b=>Date.parse(b.date)<=observedAt.getTime()&&(nyDate(new Date(b.date))<day||nyDate(new Date(b.date))===day&&minutes>=990));
}
function weekKey(date:string){
 const day=nyDate(new Date(date)),d=new Date(day+"T12:00:00Z");
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
}
function aggregate(bars:OhlcvBar[],observedAt:Date,period:"WEEK"|"MONTH"){
 const key=(date:string)=>period==="WEEK"?weekKey(date):nyDate(new Date(date)).slice(0,7);
 const current=key(observedAt.toISOString()),groups=new Map<string,OhlcvBar>();
 for(const bar of bars){
  const bucket=key(bar.date);if(bucket>=current)continue;
  const prior=groups.get(bucket);
  groups.set(bucket,prior?{date:bar.date,open:prior.open,high:Math.max(prior.high,bar.high),low:Math.min(prior.low,bar.low),close:bar.close,volume:prior.volume+bar.volume}:{...bar});
 }
 // The first bucket may start halfway through the requested history.
 return [...groups.values()].slice(1);
}
function frame(bars:OhlcvBar[],fast:number,slow:number):ResearchFrame{
 const closes=bars.map(b=>b.close),a=calculateEma(closes,fast),b=calculateEma(closes,slow),last=closes.at(-1);
 const trend=a.status!=="ready"||b.status!=="ready"||last===undefined?"UNKNOWN":last>a.value&&a.value>b.value?"UP":last<a.value&&a.value<b.value?"DOWN":"MIXED";
 return {trend,bars:bars.length,asOf:bars.at(-1)?.date??null};
}
export function buildResearchContext(bars:OhlcvBar[],observedAt:Date):ResearchContext{
 const daily=frame(bars,20,50),weekly=frame(aggregate(bars,observedAt,"WEEK"),10,20),monthly=frame(aggregate(bars,observedAt,"MONTH"),6,12);
 const trends=[daily.trend,weekly.trend,monthly.trend];
 const alignment=trends.every(t=>t==="UP")?"ALIGNED_UP":trends.every(t=>t==="DOWN")?"ALIGNED_DOWN":trends.includes("UP")&&trends.includes("DOWN")?"CONFLICTING":trends.includes("UNKNOWN")?"INSUFFICIENT":"MIXED";
 return {daily,weekly,monthly,alignment,from:bars[0].date,to:bars.at(-1)!.date};
}
export function isResearchContext(value:unknown):value is ResearchContext{
 const object=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null;
 const date=(x:unknown):x is string=>typeof x==="string"&&Number.isFinite(Date.parse(x));
 if(!object(value)||!date(value.from)||!date(value.to)||Date.parse(value.from)>Date.parse(value.to)||!["ALIGNED_UP","ALIGNED_DOWN","CONFLICTING","MIXED","INSUFFICIENT"].includes(String(value.alignment)))return false;
 return ["daily","weekly","monthly"].every(key=>{
 const f=value[key];return object(f)&&["UP","DOWN","MIXED","UNKNOWN"].includes(String(f.trend))&&typeof f.bars==="number"&&Number.isInteger(f.bars)&&f.bars>=0&&(f.bars===0?f.asOf===null:date(f.asOf)&&Date.parse(f.asOf)<=Date.parse(value.to as string));
 });
}
