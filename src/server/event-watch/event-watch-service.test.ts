import test from "node:test";
import assert from "node:assert/strict";
import {EventWatchService} from "./event-watch-service.ts";
import {emptyEventSnapshot} from "./file-event-store.ts";
import {testEvidence,testNow} from "../../lib/event-watch/test-fixtures.ts";
import type {EventSnapshot} from "../../types/event-watch.ts";
import type {UniverseSecurity} from "../../types/universe.ts";
const catalog=Array.from({length:12},(_,i):UniverseSecurity=>({ticker:"T"+i,cik:String(i+1).padStart(10,"0"),name:"Company",exchange:"NASDAQ",securityType:"COMMON_STOCK",eligibility:"ELIGIBLE",reason:null}));
function setup(){
 let saved:EventSnapshot|null=null;let calls=0;let fail=false;
 const deps={store:{load:async()=>saved?structuredClone(saved):null,save:async(s:EventSnapshot)=>{saved=structuredClone(s);}},listUniverse:async()=>catalog,priorityTickers:async()=>["T11","UNKNOWN"],loadEvidence:async(company:UniverseSecurity)=>{calls++;if(fail&&company.ticker==="T11")throw Error("network unavailable");return testEvidence(company.ticker);},now:()=>testNow};
 return {deps,get saved(){return saved;},get calls(){return calls;},fail:()=>{fail=true;},service:new EventWatchService(deps)};
}
test("reading IDLE performs no fetch, start prioritizes real catalog news and caps batch",async()=>{
 const s=setup();const idle=await s.service.snapshot("UPCOMING","ALL");assert.equal(idle.data!.progress.state,"IDLE");assert.equal(s.calls,0);
 await s.service.run("start",10);assert.equal(s.calls,10);assert.equal(s.saved!.universe[0].ticker,"T11");assert.equal(s.saved!.progress.cursor,10);
 assert.ok((await s.service.snapshot("UPCOMING","ALL")).data!.cards.length<=10);
});
test("failed company keeps checkpoints; retry only visits failed symbol",async()=>{
 const s=setup();s.fail();await s.service.run("start",2);assert.equal(s.saved!.progress.failed,1);assert.equal(Object.keys(s.saved!.evidence).length,1);
 const before=s.calls;await s.service.run("retry",10);assert.equal(s.calls,before+1);assert.equal(Object.keys(s.saved!.evidence).length,1);
 const resumed=new EventWatchService(s.deps);await resumed.run("step",1);assert.equal(s.saved!.progress.cursor,3);
});
test("concurrent mutation rejects busy and pause stops between companies",async()=>{
 let release:()=>void=()=>{};const s=setup();
 s.deps.loadEvidence=async company=>{await new Promise<void>(r=>{release=r;});return testEvidence(company.ticker);};
 const run=s.service.run("start",10);await new Promise(r=>setTimeout(r,10));
 await assert.rejects(s.service.run("step",1),/busy/i);
 const pause=s.service.run("pause",1);release();await run;await pause;
 assert.equal(s.saved!.progress.state,"PAUSED");assert.equal(s.saved!.progress.cursor,1);
});
test("snapshot ages persisted evidence into historical results",async()=>{
 const s=setup();await s.service.run("start",1);
 const old=new EventWatchService({...s.deps,now:()=>new Date("2026-10-02T12:00:00Z")});
 const result=await old.snapshot("UPCOMING","ALL");assert.equal(result.data!.cards.length,0);assert.equal(result.data!.historicalCards.length,1);
});
test("company deadline becomes explicit failure without late checkpoint overwrite",async()=>{
 const s=setup();const service=new EventWatchService({...s.deps,companyBudgetMs:10,loadEvidence:async c=>{await new Promise(r=>setTimeout(r,40));return testEvidence(c.ticker);}});
 await service.run("start",1);assert.equal(s.saved!.progress.failed,1);await new Promise(r=>setTimeout(r,50));assert.equal(Object.keys(s.saved!.evidence).length,0);
});
test("saved run is retained when catalog reload fails",async()=>{
 const s=setup();await s.service.run("start",1);
 const broken=new EventWatchService({...s.deps,listUniverse:async()=>{throw Error("offline");}});
 await assert.rejects(broken.run("start",1));assert.equal(s.saved!.progress.cursor,1);
 assert.equal(emptyEventSnapshot(testNow).version,1);
});

test("bounded retries rotate persistently failed companies, including after restart",async()=>{
 const s=setup();const visited:string[]=[];
 s.deps.loadEvidence=async company=>{visited.push(company.ticker);throw Error("offline");};
 await s.service.run("start",10);await s.service.run("step",10);visited.length=0;
 await s.service.run("retry",10);
 const first=[...visited];visited.length=0;
 await new EventWatchService(s.deps).run("retry",10);
 assert.equal(new Set([...first,...visited]).size,12);
});

test("country exclusion hides current and historical TEVA without deleting saved evidence",async()=>{
 const s=setup();await s.service.run("start",1);
 const record=s.saved!;record.evidence.TEVA=testEvidence("TEVA");
 record.universe.push({...catalog[0],ticker:"TEVA",cik:"0000818686"});
 await s.deps.store.save(record);
 for(const now of [testNow,new Date("2026-10-02T12:00:00Z")]){
 const service=new EventWatchService({...s.deps,now:()=>now});
 for(const view of ["DAILY","WEEKLY","UPCOMING","EARLY_VOLUME","CONFIRMED","REVIEW"] as const){
 const result=(await service.snapshot(view,"ALL")).data!;
 assert.ok(![...result.cards,...result.historicalCards].some(c=>c.ticker==="TEVA"));
 assert.ok(result.coverage.excludedCompanies?.some(c=>c.ticker==="TEVA"));
 }}
 assert.ok(s.saved!.evidence.TEVA);
});
test("start and resumed queues skip explicitly excluded issuers",async()=>{
 const s=setup();const teva={...catalog[0],ticker:"TEVA",cik:"0000818686"};
 const visited:string[]=[];s.deps.loadEvidence=async c=>{visited.push(c.ticker);return testEvidence(c.ticker);};
 await new EventWatchService({...s.deps,listUniverse:async()=>[teva,catalog[0]],priorityTickers:async()=>["TEVA"]}).run("start",2);
 assert.deepEqual(visited,["T0"]);
 const record=s.saved!;record.universe=[teva,catalog[1]];record.progress.cursor=0;record.progress.state="RUNNING";
 await s.deps.store.save(record);visited.length=0;await s.service.run("step",2);
 assert.deepEqual(visited,["T1"]);
});

test("new SEC-confirmed Israeli issuer is excluded, not mislabeled as a data failure",async()=>{
 const s=setup();
 s.deps.loadEvidence=async c=>{
 const e=testEvidence(c.ticker);
 e.events.companyExclusion={ticker:c.ticker,cik:c.cik,country:"IL",basis:"INCORPORATION",reason:"SEC country Israel",sourceUrl:`https://data.sec.gov/submissions/CIK${c.cik}.json`,checkedAt:testNow.toISOString()};
 e.quote.data=null;e.history.data=null;e.news.data=null;
 return e;
 };
 await s.service.run("start",1);
 const result=(await s.service.snapshot("REVIEW","ALL")).data!;
 assert.equal(result.cards.length,0);assert.equal(result.historicalCards.length,0);
 assert.equal(result.progress.failed,0);assert.equal(result.progress.review,0);
 assert.equal(result.coverage.excludedCompanies?.[0].ticker,"T11");
 assert.ok(s.saved!.evidence.T11);
});
