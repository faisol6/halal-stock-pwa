import test from "node:test";
import assert from "node:assert/strict";
import {loadResearchHistory} from "./research-history.ts";
import {testEnvelope,testBars} from "../../lib/event-watch/test-fixtures.ts";

test("research requests two-year daily data and does not redundantly fetch shorter history",async()=>{
 const calls:string[]=[];
 // Pin the clock: the fixture is fetched 2026-09-30, so an unpinned "now" eventually ages it past 5 days.
 const result=await loadResearchHistory("TEST",async(_ticker,interval,range)=>{calls.push(interval+":"+range);return testEnvelope(testBars());},new Date("2026-10-01T12:00:00Z"));
 assert.equal(result.data?.length,65);assert.deepEqual(calls,["1d:2y"]);
});
test("unavailable two-year source falls back to saved real one-year data, not mock history",async()=>{
 const calls:string[]=[];
 const real=testEnvelope(testBars());
 const result=await loadResearchHistory("TEST",async(_ticker,interval,range)=>{
 calls.push(interval+":"+range);
 return range==="2y"?{...real,meta:{...real.meta,status:"MOCK_FALLBACK",provider:"mock"}}:real;
 });
 assert.deepEqual(calls,["1d:2y","1d:1y"]);assert.equal(result.meta.provider,"SEC EDGAR");
});
test("thrown long-history request can recover from the shorter cached source",async()=>{
 const result=await loadResearchHistory("TEST",async(_ticker,_interval,range)=>{if(range==="2y")throw Error("offline");return testEnvelope(testBars());});
 assert.equal(result.data?.length,65);
});
test("an expired two-year cache does not hide a usable shorter real history",async()=>{
 const result=await loadResearchHistory("TEST",async(_ticker,_interval,range)=>{
 const e=testEnvelope(testBars());
 return range==="2y"?{...e,meta:{...e.meta,status:"STALE_CACHE",fetchedAt:"2026-09-01T00:00:00Z"}}:e;
 },new Date("2026-10-01T12:00:00Z"));
 assert.equal(result.meta.fetchedAt,"2026-09-30T12:00:00.000Z");
});
