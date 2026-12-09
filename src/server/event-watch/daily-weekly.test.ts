import test from "node:test";
import assert from "node:assert/strict";
import {EventWatchService} from "./event-watch-service.ts";
import {emptyEventSnapshot} from "./file-event-store.ts";
import {testEvidence,testNow} from "../../lib/event-watch/test-fixtures.ts";
import {isEventWatchResult} from "../../types/event-watch.ts";
import type {EventEvidence,EventView} from "../../types/event-watch.ts";

function evidence(ticker="TEST",hours=1){
 const e=testEvidence(ticker);
 e.news.data=[{id:ticker,headline:ticker+" announces partnership with chip manufacturer",summary:"Signed commercial collaboration agreement",source:"News",sourceUrl:"https://www.sec.gov/Archives/announcement.htm",publishedAt:new Date(testNow.getTime()-hours*3600000).toISOString(),tickers:[ticker],category:"PARTNERSHIP",sentiment:"POSITIVE",impact:"HIGH",hot:true}];
 return e;
}
async function snapshot(items:EventEvidence[],view:string,band="ALL"){
 const saved=emptyEventSnapshot(testNow);saved.progress.state="RUNNING";saved.evidence=Object.fromEntries(items.map(e=>[e.ticker,e]));
 const noFetch=async()=>{throw Error("Snapshot must not fetch or start a scan");};
 const service=new EventWatchService({store:{load:async()=>saved,save:noFetch},listUniverse:noFetch,priorityTickers:noFetch,loadEvidence:noFetch,now:()=>testNow});
 return (await service.snapshot(view as EventView,band as "ALL")).data!;
}
test("daily and weekly use distinct publication windows without fetching new data",async()=>{
 const items=[evidence("TODAY",1),evidence("YESTERDAY",25),evidence("OLD",169),evidence("FUTURE",-1)];
 assert.deepEqual((await snapshot(items,"DAILY")).cards.map(c=>c.ticker),["TODAY"]);
 assert.deepEqual((await snapshot(items,"WEEKLY")).cards.map(c=>c.ticker),["TODAY","YESTERDAY"]);
});
test("manual shortlists accept missing Halal but preserve expired history, mock and negative news gates",async()=>{
 const review=evidence("REVIEW");review.halal.data!.status="REVIEW_REQUIRED";
 const sic=evidence("SIC");sic.halal.data!.criteria[0].source="SEC SIC 3674";
 const stale=evidence("STALE");stale.history.meta.fetchedAt="2026-09-20T00:00:00Z";
 const mock=evidence("MOCK");mock.history.meta.provider="mock";
 const risk=evidence("RISK");risk.news.data![0].headline="Company announces share offering";
 const missing=evidence("MISSING");missing.halal.data=null;
 const fail=evidence("FAIL");fail.halal.data!.status="FAIL";
 for(const view of ["DAILY","WEEKLY"]){
  assert.equal((await snapshot([review,sic,missing,fail],view)).cards.length,4);
  assert.equal((await snapshot([stale,mock,risk],view)).cards.length,0);
 }
});
test("ranked picks include traceable daily zones and never invent absent supports",async()=>{
 const r=await snapshot([evidence()],"DAILY");assert.equal(r.cards.length,1);
 const pick=r.cards[0].shortlist!;
 assert.equal(pick.zones.status,"ready");assert.equal(pick.period,"DAILY");assert.equal(pick.newsWindowHours,24);
 assert.ok(pick.zones.supports.length>0);assert.ok(pick.zones.resistances.length>0);
 assert.ok(pick.zones.supports[0].evidence.length>0);assert.equal(pick.zones.asOf,"2026-09-29T20:00:00.000Z");
 assert.ok(pick.score>=0&&pick.score<=100);
 const bottom=evidence("BOTTOM");bottom.history.data!.at(-1)!.close=0.1;bottom.history.data!.at(-1)!.open=0.1;bottom.history.data!.at(-1)!.low=0.1;bottom.history.data!.at(-1)!.high=0.1;
 assert.equal((await snapshot([bottom],"DAILY")).cards.length,0);
});
test("shortlists cap at twenty deterministically and respect price filter",async()=>{
 const items=Array.from({length:25},(_,i)=>evidence("T"+String(i).padStart(2,"0")));
 const r=await snapshot(items.reverse(),"DAILY");assert.equal(r.cards.length,20);
 assert.equal(r.cards[0].ticker,"T00");assert.equal(r.cards[19].ticker,"T19");
 assert.equal((await snapshot(items,"WEEKLY","LT1")).cards.length,0);
});

test("weekly can watch a documented upcoming event without calling its outcome positive",async()=>{
 const e=evidence();e.news.data=[];
 e.events.events[0]={...e.events.events[0],eventWindowStart:"2026-10-03",eventWindowEnd:"2026-10-03",datePrecision:"DAY"};
 const r=await snapshot([e],"WEEKLY");assert.equal(r.cards.length,1);
 assert.match(r.cards[0].shortlist!.reasons[0],/ยังไม่ทราบผล/);
 assert.equal((await snapshot([e],"DAILY")).cards.length,0);
 e.events.events[0].lifecycle="CANCELLED";assert.equal((await snapshot([e],"WEEKLY")).cards.length,0);
});

test("a month-wide schedule is not claimed to occur within the next seven days",async()=>{
 const e=evidence();e.news.data=[];
 e.events.events[0]={...e.events.events[0],eventWindowStart:"2026-10-01",eventWindowEnd:"2026-10-31",datePrecision:"MONTH"};
 assert.equal((await snapshot([e],"WEEKLY")).cards.length,0);
});
test("daily close research survives minute TTLs and does not depend on a live quote",async()=>{
 const e=evidence("CLOSE");
 for(const source of [e.history,e.news]){source.meta.fetchedAt="2026-09-29T23:00:00Z";source.meta.status="STALE_CACHE";}
 e.quote.data=null;e.quote.meta.status="UNAVAILABLE";
 const r=await snapshot([e],"DAILY");
 assert.equal(r.cards.length,1);
 assert.equal(r.cards[0].price,115);
 assert.equal(r.cards[0].priceTime,"2026-09-29T20:00:00.000Z");
 assert.equal(r.cards[0].shortlist?.basis,"DAILY_CLOSE");
 assert.ok(r.cards[0].risks.some(r=>r.includes("ข่าว")&&r.includes("ย้อนหลัง")));
});
test("research rejects old, future or mock history and unreviewed old news",async()=>{
 for(const mutate of [
 (e:EventEvidence)=>{e.history.meta.fetchedAt="2026-09-20T00:00:00Z";},
 (e:EventEvidence)=>{e.history.meta.provider="mock";},
 (e:EventEvidence)=>{e.history.meta.fetchedAt="2026-10-01T00:00:00Z";},
 (e:EventEvidence)=>{e.news.meta.fetchedAt="2026-09-28T00:00:00Z";},
 ]){const e=evidence();mutate(e);assert.equal((await snapshot([e],"DAILY")).cards.length,0);}
});
test("shortlists expose independently aggregated daily weekly monthly context",async()=>{
 const e=evidence("LONG");
 const bars=[];
 for(let date=Date.parse("2024-09-02T20:00:00Z"),i=0;date<=Date.parse("2026-09-29T20:00:00Z");date+=86400000){
 const day=new Date(date).getUTCDay();if(day===0||day===6)continue;
 const close=100+i*.05;i++;
 bars.push({date:new Date(date).toISOString(),open:close,high:close+2,low:close-2,close,volume:1000});
 }
 e.history.data=bars;
 const r=await snapshot([e],"DAILY");assert.equal(r.cards.length,1);
 const context=r.cards[0].shortlist?.context;
 assert.ok(context);
 assert.equal(context.daily.trend,"UP");assert.equal(context.weekly.trend,"UP");assert.equal(context.monthly.trend,"UP");
 assert.equal(context.alignment,"ALIGNED_UP");
 assert.equal(context.weekly.asOf,"2026-09-25T20:00:00.000Z");
 assert.equal(context.monthly.asOf,"2026-08-31T20:00:00.000Z");
 assert.ok(context.daily.bars>500);
});
test("short history remains researchable with missing higher timeframes explicitly marked",async()=>{
 const r=await snapshot([evidence()],"DAILY");assert.equal(r.cards.length,1);
 assert.equal(r.cards[0].shortlist?.context?.monthly.trend,"UNKNOWN");
 assert.equal(r.cards[0].shortlist?.context?.alignment,"INSUFFICIENT");
});
test("unfinished saved daily candles never become closing prices just because time passes",async()=>{
 const e=evidence("VINTAGE");
 const fetched="2026-09-30T15:00:00Z",now=new Date("2026-09-30T21:00:00Z");
 e.history.meta.fetchedAt=fetched;e.news.meta.fetchedAt=fetched;
 e.history.data!.push({date:"2026-09-30T13:30:00Z",open:114,high:116,low:113,close:114,volume:1000});
 const saved=emptyEventSnapshot(now);saved.progress.state="RUNNING";saved.evidence={VINTAGE:e};
 const noFetch=async()=>{throw Error("not used");};
 const service=new EventWatchService({store:{load:async()=>saved,save:noFetch},listUniverse:noFetch,priorityTickers:noFetch,loadEvidence:noFetch,now:()=>now});
 assert.equal((await service.snapshot("DAILY","ALL")).data!.cards[0]?.price,115);
 e.history.meta.fetchedAt="2026-09-30T20:30:00Z";
 assert.equal((await service.snapshot("DAILY","ALL")).data!.cards[0]?.price,114);
});
test("shortlist response validator rejects malformed multi-timeframe context",async()=>{
 const result=await snapshot([evidence()],"DAILY");
 assert.ok(isEventWatchResult(result));
 const broken=structuredClone(result);
 (broken.cards[0].shortlist!.context!.monthly as unknown as {trend:string}).trend="BUY_NOW";
 assert.equal(isEventWatchResult(broken),false);
});
