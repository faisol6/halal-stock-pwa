import { classifyCatalyst } from "../../lib/catalyst-classifier.ts";
import type { Catalyst } from "../../types/news.ts";
import type { DataEnvelope, ProviderPayload } from "../../types/data-source.ts";
import type { CacheStore } from "../cache/contracts.ts";
import { loadWithCache } from "../cache/load-with-cache.ts";
import { validateTicker } from "../config.ts";
import { normalizeYahooNews } from "../providers/yahoo/yahoo-normalizers.ts";

interface JsonClient{getJson<T>(url:URL,init?:RequestInit):Promise<T>;}
interface Dependencies{http:JsonClient;alpacaHttp?:JsonClient;store:CacheStore;keyId?:string|null;secret?:string|null;now?:()=>Date;}
// Public search is entity/sector-oriented, not a reliable Boolean news search.
// Discover broadly, then classify actual published headlines for event evidence.
const TOPICS=["stock market","technology","semiconductor","pharmaceutical"];
const tickers=(values:unknown[])=>[...new Set(values.flatMap((value)=>{try{return typeof value==="string"?[validateTicker(value)]:[];}catch{return [];}}))];
const validNews=(value:unknown):value is Catalyst[]=>Array.isArray(value)&&value.every((item)=>item&&typeof item.headline==="string"&&Array.isArray(item.tickers)&&typeof item.sourceUrl==="string");

export function normalizeAlpacaNews(value:unknown):Catalyst[]{
  const news=(value as {news?:unknown[]}|null)?.news;
  if(!Array.isArray(news))throw new Error("Alpaca news response is invalid");
  return news.flatMap((raw)=>{
    const item=raw as Record<string,unknown>;
    if(!item||typeof item.headline!=="string"||typeof item.created_at!=="string"||!Number.isFinite(Date.parse(item.created_at))||typeof item.url!=="string"||!Array.isArray(item.symbols))return [];
    try{if(!["https:","http:"].includes(new URL(item.url).protocol))return [];}catch{return [];}
    const symbols=tickers(item.symbols);if(!symbols.length)return [];
    const summary=typeof item.summary==="string"?item.summary.replace(/<[^>]*>/g," "):"";
    const classification=classifyCatalyst({headline:item.headline,summary});
    return [{id:`alpaca:${String(item.id)}`,headline:item.headline,summary,publishedAt:item.created_at,source:typeof item.source==="string"?item.source:"Alpaca news",sourceUrl:item.url,tickers:symbols,...classification,thaiSummaryKind:"RULE_BASED_IMPACT" as const}];
  });
}

export class MarketNewsService{
  private readonly dependencies:Dependencies;
  constructor(dependencies:Dependencies){this.dependencies=dependencies;}
  private now(){return (this.dependencies.now??(()=>new Date()))();}
  private cached(key:string,fetchLive:()=>Promise<ProviderPayload<Catalyst[]>>,forceRefresh:boolean){return loadWithCache({cacheKey:`radar:news:v1:${key}`,store:this.dependencies.store,ttlMs:600_000,validate:validNews,fetchLive,now:()=>this.now(),forceRefresh});}
  async load(forceRefresh=false):Promise<DataEnvelope<Catalyst[]>>{
    const {keyId,secret}=this.dependencies;
    let alpaca:DataEnvelope<Catalyst[]>|null=null;
    if(keyId&&secret){
      alpaca=await this.cached("alpaca",async()=>{
        const url=new URL("https://data.alpaca.markets/v1beta1/news");url.searchParams.set("limit","50");url.searchParams.set("sort","desc");url.searchParams.set("start",new Date(this.now().getTime()-7*86_400_000).toISOString());
        const data=normalizeAlpacaNews(await (this.dependencies.alpacaHttp??this.dependencies.http).getJson(url,{headers:{"APCA-API-KEY-ID":keyId,"APCA-API-SECRET-KEY":secret}}));
        return this.payload(data,"Alpaca News","Latest 50 stock-news articles; account entitlement applies");
      },forceRefresh);
      if(alpaca.data?.length&&["LIVE","DELAYED","FRESH_CACHE"].includes(alpaca.meta.status))return alpaca;
    }
    const feeds:DataEnvelope<Catalyst[]>[]=[];
    for(const topic of TOPICS){feeds.push(await this.cached(topic,async()=>{
      const url=new URL("https://query1.finance.yahoo.com/v1/finance/search");url.searchParams.set("q",topic);url.searchParams.set("quotesCount","0");url.searchParams.set("newsCount","20");
      const data=normalizeYahooNews(await this.dependencies.http.getJson(url),"").flatMap((item)=>{
        const symbols=tickers(item.tickers);if(!symbols.length)return [];
        const classification=classifyCatalyst({headline:item.headline});
        return [{...item,tickers:symbols,summary:"",...classification,thaiSummaryKind:"RULE_BASED_IMPACT" as const}];
      });
      return this.payload(data,"Yahoo Finance","Topic search — partial market coverage");
    },forceRefresh));}
    const usable=feeds.filter((feed)=>feed.data?.length);if(alpaca?.data?.length)usable.push(alpaca);
    const selected=usable.length?usable:feeds;
    const seen=new Set<string>();const data=selected.flatMap((feed)=>feed.data??[]).filter((item)=>{const key=item.headline.trim().toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
    const meta={...selected[0].meta};
    meta.status=data.length?(selected.some((feed)=>feed.meta.status==="STALE_CACHE")?"STALE_CACHE":selected.every((feed)=>feed.meta.status==="FRESH_CACHE")?"FRESH_CACHE":"DELAYED"):(feeds.some((feed)=>feed.data!==null)?"DELAYED":"UNAVAILABLE");
    meta.fetchedAt=selected.map((feed)=>feed.meta.fetchedAt).sort()[0];meta.cacheAgeMs=Math.max(...selected.map((feed)=>feed.meta.cacheAgeMs));
    meta.marketTime=data[0]?.publishedAt??null;
    meta.warning=`Partial coverage: ${usable.length}/${TOPICS.length} topic feeds returned articles. ${keyId&&secret?"Alpaca unavailable/empty; using public feeds.":"Alpaca keys not configured; using free public topic search."}`;
    meta.errorReason=feeds.map((feed)=>feed.meta.errorReason).filter(Boolean).join(" | ")||null;
    return {data,meta};
  }
  private payload(data:Catalyst[],provider:string,sourceLabel:string):ProviderPayload<Catalyst[]>{return {data,provider,sourceLabel,marketTime:data.map((item)=>item.publishedAt).sort().at(-1)??null,fetchedAt:this.now().toISOString(),isDelayed:true,warning:"Partial news coverage; verify the original publication and event time."};}
}
