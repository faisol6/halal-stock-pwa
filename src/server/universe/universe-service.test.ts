import assert from "node:assert/strict";
import test from "node:test";

import type { CacheRecord, CacheStore } from "../cache/contracts.ts";
import { ProviderConfigurationError } from "../providers/errors.ts";
import type { UniverseSecurity } from "../../types/universe.ts";
import type { StockSummary } from "../../types/market.ts";
import { UniverseService } from "./universe-service.ts";

class MemoryCache implements CacheStore {
  value: CacheRecord<unknown> | null = null;
  async read<T>() { return this.value as CacheRecord<T> | null; }
  async write<T>(_key: string, record: CacheRecord<T>) { this.value = record as CacheRecord<unknown>; }
}
const security = (ticker:string,name:string):UniverseSecurity=>({ticker,name,cik:"0000000001",exchange:"NASDAQ",securityType:"COMMON_STOCK",eligibility:"ELIGIBLE",reason:null});
const now = new Date("2026-09-28T02:00:00.000Z");
const secPayload=(data:UniverseSecurity[])=>({data,provider:"SEC EDGAR",sourceLabel:"SEC official",marketTime:null,fetchedAt:now.toISOString(),isDelayed:false,warning:null});
const yahooPayload=(data:StockSummary[])=>({data,provider:"Yahoo Finance",sourceLabel:"Yahoo unofficial",marketTime:null,fetchedAt:now.toISOString(),isDelayed:true,warning:"delayed"});

test("catalog results lead and Yahoo supplements without duplicates or price filtering", async()=>{
  const service=new UniverseService({store:new MemoryCache(),filingsProvider:{listUniverse:async()=>secPayload([security("AAPL","Apple Inc"),security("APP","App Corp")])},marketProvider:{searchStocks:async()=>yahooPayload([{ticker:"AAPL",name:"Apple",sector:"Technology",price:200,changePercent:1,marketCap:null,volume:null,currency:"USD"},{ticker:"APPS",name:"Digital Turbine",sector:"Technology",price:null,changePercent:null,marketCap:null,volume:null,currency:"USD"}])},now:()=>now});
  const result=await service.search("app");
  assert.deepEqual(result.data?.map((item)=>item.ticker),["AAPL","APP","APPS"]);
  assert.equal(result.data?.[0].catalogSource,"SEC");
  assert.equal(result.data?.[0].price,200);
  assert.equal(result.data?.[2].catalogSource,"YAHOO_SUPPLEMENT");
});

test("stale SEC catalog survives refresh failure",async()=>{
  const cache=new MemoryCache();cache.value={schemaVersion:1,provider:"SEC EDGAR",sourceLabel:"SEC official",payload:[security("OLD","Old Corp")],marketTime:null,fetchedAt:"2026-09-26T00:00:00.000Z",isDelayed:false,warning:null};
  const service=new UniverseService({store:cache,filingsProvider:{listUniverse:async()=>{throw new Error("offline");}},marketProvider:{searchStocks:async()=>yahooPayload([])},now:()=>now});
  const result=await service.search("old",true);
  assert.equal(result.meta.status,"STALE_CACHE");assert.equal(result.data?.[0].ticker,"OLD");
});

test("discovery can read the entire cached catalog during an SEC outage",async()=>{
  const cache=new MemoryCache();cache.value={schemaVersion:1,provider:"SEC EDGAR",sourceLabel:"SEC official",payload:[security("OLD","Old Corp"),security("NEW","New Corp")],marketTime:null,fetchedAt:"2026-09-26T00:00:00.000Z",isDelayed:false,warning:null};
  const service=new UniverseService({store:cache,filingsProvider:{listUniverse:async()=>{throw new Error("offline");}},marketProvider:{searchStocks:async()=>yahooPayload([])},now:()=>now});
  const result=await service.catalog();assert.equal(result.data?.length,2);assert.equal(result.meta.status,"STALE_CACHE");
});

test("Yahoo-only result is explicitly labeled partial search",async()=>{
  const service=new UniverseService({store:new MemoryCache(),filingsProvider:{listUniverse:async()=>{throw new ProviderConfigurationError("missing");}},marketProvider:{searchStocks:async()=>yahooPayload([{ticker:"NEW",name:"New",sector:"Unknown",price:null,changePercent:null,marketCap:null,volume:null,currency:"USD"}])},now:()=>now});
  const result=await service.search("new");
  assert.equal(result.meta.sourceLabel,"PARTIAL SEARCH · Yahoo supplement only");
  assert.equal(result.data?.[0].ticker,"NEW");
});

test("known country exclusions cannot reappear through Yahoo search or catalog aliases",async()=>{
 const teva={...security("TEVA","Teva"),cik:"0000818686"};
 const alias={...teva,ticker:"ALIAS"};
 const service=new UniverseService({store:new MemoryCache(),filingsProvider:{listUniverse:async()=>secPayload([teva,alias])},marketProvider:{searchStocks:async()=>yahooPayload([{ticker:"TEVA",name:"Teva",sector:"Healthcare",price:39,changePercent:0,marketCap:null,volume:null,currency:"USD"},{ticker:"ALIAS",name:"Teva",sector:"Healthcare",price:39,changePercent:0,marketCap:null,volume:null,currency:"USD"}])},now:()=>now});
 assert.deepEqual((await service.search("teva")).data,[]);
 assert.ok((await service.catalog()).data?.every(c=>c.eligibility==="EXCLUDED"));
});

test("SEC country proof discovered by Event Watch also blocks catalog and supplemental search",async()=>{
 const proof={ticker:"NEW",cik:"0000000001",country:"IL" as const,basis:"INCORPORATION" as const,reason:"SEC country Israel",sourceUrl:"https://data.sec.gov/submissions/CIK0000000001.json",checkedAt:now.toISOString()};
 const service=new UniverseService({store:new MemoryCache(),filingsProvider:{listUniverse:async()=>secPayload([security("NEW","New Corp")])},marketProvider:{searchStocks:async()=>yahooPayload([{ticker:"NEW",name:"New Corp",sector:"Unknown",price:10,changePercent:0,marketCap:null,volume:null,currency:"USD"}])},exclusions:async()=>[proof],now:()=>now});
 assert.equal((await service.catalog()).data?.[0].eligibility,"EXCLUDED");
 assert.deepEqual((await service.search("NEW")).data,[]);
});
