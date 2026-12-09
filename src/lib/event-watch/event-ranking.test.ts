import test from "node:test";
import assert from "node:assert/strict";
import {evaluateEventEvidence,selectEventCards} from "./event-ranking.ts";
import {testEvidence,testNow} from "./test-fixtures.ts";
test("complete evidence enters research views, not a trade plan",()=>{
 const card=evaluateEventEvidence(testEvidence(),testNow);
 assert.deepEqual(card.views,["UPCOMING","EARLY_VOLUME"]);
 assert.equal("entry" in card,false);assert.equal(card.radarScore,null);
});
test("stale, mock and future price evidence cannot enter main views",()=>{
 for(const change of [
 (e:ReturnType<typeof testEvidence>)=>{e.history.meta.status="MOCK_FALLBACK";},
 (e:ReturnType<typeof testEvidence>)=>{e.history.meta.fetchedAt="2026-09-29T00:00:00Z";},
 (e:ReturnType<typeof testEvidence>)=>{e.quote.data!.asOf="2027-01-01";},
 ]){const e=testEvidence();change(e);const card=evaluateEventEvidence(e,testNow);assert.equal(selectEventCards([card],"UPCOMING","ALL",testNow).length,0);}
});

test("manual screening accepts unknown or failed Halal without asserting a pass",()=>{
 for(const status of ["REVIEW_REQUIRED","FAIL"] as const){
  const e=testEvidence();e.halal.data!.status=status;e.halal.meta.status="UNAVAILABLE";
  const card=evaluateEventEvidence(e,testNow);
  assert.equal(card.screeningMode,"MANUAL");assert.notEqual(card.halalStatus,"PASS");
  assert.equal(selectEventCards([card],"UPCOMING","ALL",testNow).length,1);
 }
 const e=testEvidence();e.halal.data=null;
 assert.equal(selectEventCards([evaluateEventEvidence(e,testNow)],"EARLY_VOLUME","ALL",testNow).length,1);
});
test("source-specific outage and price bands never weaken gates",()=>{
 const e=testEvidence();e.events.meta.status="UNAVAILABLE";
 const card=evaluateEventEvidence(e,testNow);assert.deepEqual(card.views,["EARLY_VOLUME"]);
 for(const [price,band] of [[1,"1TO5"],[5,"5TO10"],[10,"GTE10"]] as const){
 const c={...card,price};assert.equal(selectEventCards([c],"EARLY_VOLUME",band,testNow).length,1);
 assert.equal(selectEventCards([c],"EARLY_VOLUME","LT1",testNow).length,0);
 }
 assert.equal(selectEventCards(Array.from({length:12},(_,i)=>({...card,ticker:"T"+i})),"EARLY_VOLUME","ALL",testNow).length,10);
});
test("cancellation and negative news suppress pending and positive signals",()=>{
 const e=testEvidence();e.events.events.push({...e.events.events[0],id:"cancel",lifecycle:"CANCELLED",revision:2,publishedAt:testNow.toISOString()});
 assert.equal(evaluateEventEvidence(e,testNow).views.includes("UPCOMING"),false);
 e.news.data=[{id:"bad",headline:"TEST announces stock offering",summary:"",publishedAt:testNow.toISOString(),source:"SEC",sourceUrl:"https://www.sec.gov/test",tickers:["TEST"],category:"OFFERING",sentiment:"NEGATIVE",impact:"HIGH",hot:true}];
 assert.deepEqual(evaluateEventEvidence(e,testNow).views,["REVIEW"]);
});

test("confirmed cards retain the qualifying headline, timestamp and source",()=>{
 const e=testEvidence();e.events.events=[];
 e.news.data=[{id:"contract",headline:"TEST wins major contract",summary:"",publishedAt:testNow.toISOString(),source:"SEC",sourceUrl:"https://www.sec.gov/contract",tickers:["TEST"],category:"CONTRACT",sentiment:"POSITIVE",impact:"HIGH",hot:true}];
 const card=evaluateEventEvidence(e,testNow);assert.ok(card.views.includes("CONFIRMED"));
 const news=card.newsEvidence;
 assert.equal(news?.[0].headline,"TEST wins major contract");assert.equal(news?.[0].sourceUrl,"https://www.sec.gov/contract");assert.equal(news?.[0].publishedAt,testNow.toISOString());
});

test("upcoming ranks the nearest qualifying event, not a distant extra schedule",()=>{
 const a=evaluateEventEvidence(testEvidence("AAA"),testNow);const b=evaluateEventEvidence(testEvidence("BBB"),testNow);
 a.events=[{...a.events[0],eventWindowStart:"2026-10-01",eventWindowEnd:"2026-10-01"},{...a.events[0],issuerEventKey:"distant",eventWindowStart:"2027-05-01",eventWindowEnd:"2027-05-01"}];
 b.events=[{...b.events[0],eventWindowStart:"2026-10-15",eventWindowEnd:"2026-10-15"}];
 assert.deepEqual(selectEventCards([b,a],"UPCOMING","ALL",testNow).map(c=>c.ticker),["AAA","BBB"]);
});

test("manual screening reasons never claim Halal approval, even for otherwise complete market evidence",()=>{
 const e=testEvidence();e.halal.data=null;
 const card=evaluateEventEvidence(e,testNow);
 assert.equal(card.screeningMode,"MANUAL");
 assert.ok(card.views.includes("UPCOMING"));
 assert.ok(card.reasons.some(reason=>reason.includes("ตรวจ Halal ด้วยตนเอง")));
 assert.ok(!card.reasons.some(reason=>reason.includes("ผ่านเกณฑ์คัดกรอง Halal")));
});
