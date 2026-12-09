import assert from "node:assert/strict";
import test from "node:test";
import { MarketNewsService, normalizeAlpacaNews } from "./market-news.ts";
import type { CacheRecord, CacheStore } from "../cache/contracts.ts";
class MemoryCache implements CacheStore{values=new Map<string,CacheRecord<unknown>>();async read<T>(key:string){return (this.values.get(key)??null) as CacheRecord<T>|null;}async write<T>(key:string,value:CacheRecord<T>){this.values.set(key,value);}}
const now=()=>new Date("2026-09-28T12:00:00Z");
test("broad sector queries still discover news when long catalyst phrases return empty",async()=>{
  const service=new MarketNewsService({store:new MemoryCache(),now,http:{getJson:async<T>(url:URL)=>({news:["stock market","technology","semiconductor","pharmaceutical"].includes(url.searchParams.get("q")??"")?[{uuid:"1",title:"Company announces partnership",publisher:"Reuters",link:"https://reuters.com/news",providerPublishTime:1790593200,relatedTickers:["NEW"]}]:[]}) as T}});
  const result=await service.load();assert.equal(result.data?.length,1);assert.deepEqual(result.data?.[0].tickers,["NEW"]);
});
test("topic news extracts provider symbols and never turns search phrases into tickers",async()=>{
  const service=new MarketNewsService({store:new MemoryCache(),now,http:{getJson:async<T>()=>({news:[{uuid:"1",title:"New company wins contract",publisher:"Reuters",link:"https://reuters.com/news",providerPublishTime:1790593200,relatedTickers:["NEW","^GSPC"]},{uuid:"2",title:"FDA approves new drug",publisher:"Reuters",link:"https://reuters.com/other",providerPublishTime:1790593200}]}) as T}});
  const result=await service.load();assert.equal(result.data?.length,1);assert.deepEqual(result.data?.[0].tickers,["NEW"]);assert.match(result.meta.warning??"",/partial/i);
});
test("news cache survives all providers failing without mock articles",async()=>{
  const cache=new MemoryCache();let offline=false;
  const service=new MarketNewsService({store:cache,now,http:{getJson:async<T>()=>{if(offline)throw new Error("offline");return {news:[{uuid:"1",title:"Company wins contract",publisher:"Reuters",link:"https://reuters.com/news",providerPublishTime:1790593200,relatedTickers:["NEW"]}]} as T;}}});
  await service.load();offline=true;const result=await service.load(true);assert.equal(result.meta.status,"STALE_CACHE");assert.equal(result.data?.[0].tickers[0],"NEW");
});
test("Alpaca normalizer rejects unsafe URLs and keeps news provenance",()=>{
  const news=normalizeAlpacaNews({news:[{id:1,headline:"Company signs partnership",summary:"",created_at:"2026-09-28T10:00:00Z",url:"https://benzinga.com/story",source:"benzinga",symbols:["NEW"]},{id:2,headline:"bad",created_at:"2026-09-28T10:00:00Z",url:"javascript:alert(1)",symbols:["NEW"]}]});
  assert.equal(news.length,1);assert.equal(news[0].source,"benzinga");assert.deepEqual(news[0].tickers,["NEW"]);
});
