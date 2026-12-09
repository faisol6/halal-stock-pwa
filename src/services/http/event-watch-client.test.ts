import test from "node:test";
import assert from "node:assert/strict";
import {TerminalApiClient} from "./terminal-api-client.ts";
import {emptyEventSnapshot} from "../../server/event-watch/file-event-store.ts";
import {testMeta,testNow,testEvidence} from "../../lib/event-watch/test-fixtures.ts";
import {evaluateEventEvidence} from "../../lib/event-watch/event-ranking.ts";
import {buildShortlistCard} from "../../lib/event-watch/daily-weekly.ts";
test("client sends event view/price band and bounded scan command",async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const payload={data:{progress:emptyEventSnapshot(testNow).progress,cards:[],historicalCards:[],coverage:{companies:0,officialSources:0,documents:0,errors:[]}},meta:testMeta()};
 const client=new TerminalApiClient(async(url,init)=>{calls.push({url:String(url),init});return Response.json(payload);});
 const response=await client.getEventWatch("EARLY_VOLUME","LT1");assert.equal(response.data!.progress.state,"IDLE");assert.match(calls[0].url,/view=EARLY_VOLUME&band=LT1/);
 await client.runEventWatch("step",10);assert.equal(calls[1].init?.method,"POST");assert.deepEqual(JSON.parse(String(calls[1].init?.body)),{action:"step",batchSize:10});
});
test("client rejects malformed event payload and preserves API failure reason",async()=>{
 const bad=new TerminalApiClient(async()=>Response.json({data:{cards:[]},meta:testMeta()}));
 await assert.rejects(bad.getEventWatch("UPCOMING","ALL"),/malformed/i);
 const failed=new TerminalApiClient(async()=>Response.json({error:"สแกนกำลังทำงาน"},{status:409}));
 await assert.rejects(failed.runEventWatch("start",10),/สแกนกำลัง/);
});

test("client rejects malformed retained news evidence before rendering",async()=>{
 const card=evaluateEventEvidence(testEvidence(),testNow);
 const data={progress:emptyEventSnapshot(testNow).progress,cards:[{...card,newsEvidence:[{headline:{unsafe:"object"}}]}],historicalCards:[],coverage:{companies:1,officialSources:1,documents:1,errors:[]}};
 const client=new TerminalApiClient(async()=>Response.json({data,meta:testMeta()}));
 await assert.rejects(client.getEventWatch("CONFIRMED","ALL"),/malformed/i);
});

test("client rejects malformed shortlist prices before rendering",async()=>{
 const card=evaluateEventEvidence(testEvidence(),testNow);
 const data={progress:emptyEventSnapshot(testNow).progress,cards:[{...card,shortlist:{period:"DAILY",zones:{status:"ready",supports:[{low:"bad"}]}}}],historicalCards:[],coverage:{companies:1,officialSources:1,documents:1,errors:[]}};
 const client=new TerminalApiClient(async()=>Response.json({data,meta:testMeta()}));
 await assert.rejects(client.getEventWatch("CONFIRMED","ALL"),/malformed/i);
});

test("weekly shortlist survives transport but contradictory or negative zone metadata is rejected",async()=>{
 const e=testEvidence();e.events.events[0]={...e.events.events[0],eventWindowStart:"2026-10-03",eventWindowEnd:"2026-10-03"};
 const card=buildShortlistCard(e,evaluateEventEvidence(e,testNow),"WEEKLY",testNow)!;assert.ok(card);
 const payload={data:{progress:emptyEventSnapshot(testNow).progress,cards:[card],historicalCards:[],coverage:{companies:1,officialSources:1,documents:1,errors:[]}},meta:testMeta()};
 const client=new TerminalApiClient(async()=>Response.json(payload));
 assert.equal((await client.getEventWatch("WEEKLY","ALL")).data!.cards[0].shortlist!.period,"WEEKLY");
 const original=structuredClone(card.shortlist!);
 for(const patch of [{period:"DAILY" as const},{newsWindowHours:-1},{zones:{...original.zones,atr:-1}},{zones:{...original.zones,invalidation:-1}}]){
  card.shortlist={...structuredClone(original),...patch};
  await assert.rejects(client.getEventWatch("WEEKLY","ALL"),/malformed/i);
 }
});
