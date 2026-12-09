import test from "node:test";
import assert from "node:assert/strict";
import {OfficialEventProvider,selectSecDocuments} from "./event-providers.ts";
import type {CacheStore,CacheRecord} from "../cache/contracts.ts";
import type {UniverseSecurity} from "../../types/universe.ts";
const company:UniverseSecurity={ticker:"TEST",cik:"0000000001",name:"Test company",exchange:"NASDAQ",securityType:"COMMON_STOCK",eligibility:"ELIGIBLE",reason:null};
const now=new Date("2026-09-30T12:00:00Z");
const submissions={filings:{recent:{form:["8-K","6-K","10-K","8-K","8-K"],filingDate:["2026-09-29","2026-09-28","2026-09-29","2026-01-01","2027-01-01"],accessionNumber:["0000000001-26-000001","0000000001-26-000002","0000000001-26-000003","0000000001-26-000004","0000000001-26-000005"],primaryDocument:["report.htm","../bad.htm","annual.htm","old.htm","future.htm"]}}};
test("select SEC recent safe filing documents, not annual, old, future or traversal",()=>{
 const docs=selectSecDocuments(submissions,company,now);
 assert.equal(docs.length,1);assert.ok(docs[0].url.endsWith("/000000000126000001/report.htm"));
});
test("real source cache survives outage without updating publication time",async()=>{
 const values=new Map<string,CacheRecord<unknown>>();
 const store:CacheStore={read:async<T>(key:string)=>values.get(key) as CacheRecord<T>??null,write:async(key,value)=>{values.set(key,value);}};
 let fail=false;let time=now;
 const provider=new OfficialEventProvider({store,getSubmissions:async()=>{if(fail)throw Error("offline");return submissions;},documentClient:{read:async(url)=>({url:url.href,contentType:"text/html",text:"FDA decision for ABC-123 scheduled October 15, 2026."})},now:()=>time,sources:[]});
 const a=await provider.load(company);assert.equal(a.events.length,1);assert.equal(a.meta.status,"LIVE");
 fail=true;time=new Date("2026-09-30T14:00:00Z");
 const b=await provider.load(company);assert.equal(b.meta.status,"STALE_CACHE");assert.equal(b.events[0].publishedAt,a.events[0].publishedAt);assert.equal(b.events[0].firstSeenAt,a.events[0].firstSeenAt);
});
test("unsafe external exhibits are not fetched and empty parsing is honest",async()=>{
 const urls:string[]=[];
 const provider=new OfficialEventProvider({store:{read:async()=>null,write:async()=>{}},getSubmissions:async()=>submissions,documentClient:{read:async(url)=>{urls.push(url.href);return {url:url.href,contentType:"text/html",text:'<a href="https://localhost/ex99.htm">exhibit</a> No scheduled event.'};}},now:()=>now,sources:[]});
 const result=await provider.load(company);assert.equal(urls.length,1);assert.equal(result.events.length,0);assert.equal(result.documentsChecked,1);assert.equal(result.coverageLimited,true);
});

test("SEC country proof survives cache and skips event documents for directly excluded issuers",async()=>{
 const values=new Map<string,CacheRecord<unknown>>();
 const store:CacheStore={read:async<T>(key:string)=>values.get(key) as CacheRecord<T>??null,write:async(key,value)=>{values.set(key,value);}};
 let fail=false;let reads=0;let time=now;
 const provider=new OfficialEventProvider({store,getSubmissions:async()=>{if(fail)throw Error("offline");return {...submissions,cik:1,stateOfIncorporation:"L3"};},documentClient:{read:async()=>{reads++;throw Error("403");}},now:()=>time,sources:[]});
 const a=await provider.load(company);
 assert.equal(a.companyExclusion?.basis,"INCORPORATION");assert.equal(reads,0);
 fail=true;time=new Date("2026-09-30T14:00:00Z");
 const b=await provider.load(company);assert.equal(b.companyExclusion?.cik,"0000000001");
 assert.equal(b.companyExclusion?.checkedAt,a.companyExclusion?.checkedAt);
});
