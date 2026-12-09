import type {CompanyExclusion} from "../../lib/company-exclusions.ts";
import {resolveCompanyExclusion} from "../../lib/company-exclusions.ts";
import type { LiveFilingsProvider, LiveMarketProvider } from "../../services/live/contracts.ts";
import type { DataEnvelope, DataSourceMeta } from "../../types/data-source.ts";
import type { StockSummary } from "../../types/market.ts";
import type { UniverseSearchResult, UniverseSecurity } from "../../types/universe.ts";
import type { CacheStore } from "../cache/contracts.ts";
import { loadWithCache } from "../cache/load-with-cache.ts";
import { ProviderConfigurationError } from "../providers/errors.ts";

interface UniverseDependencies {
  exclusions?:()=>Promise<CompanyExclusion[]>;
  store: CacheStore;
  filingsProvider: Pick<LiveFilingsProvider, "listUniverse">;
  marketProvider: Pick<LiveMarketProvider, "searchStocks">;
  now?: () => Date;
  ttlMs?: number;
}

const isUniverse=(value:unknown):value is UniverseSecurity[]=>Array.isArray(value)&&value.every((item)=>typeof item==="object"&&item!==null&&typeof (item as UniverseSecurity).ticker==="string"&&typeof (item as UniverseSecurity).name==="string");
const emptyFields={price:null,changePercent:null,marketCap:null,volume:null,currency:"USD" as const};
function supplemental(stock:StockSummary):UniverseSearchResult{return {...stock,ticker:stock.ticker,name:stock.name,cik:"",exchange:"OTHER",securityType:"AMBIGUOUS",eligibility:"REVIEW",reason:"Yahoo supplement; SEC catalog match unavailable",catalogSource:"YAHOO_SUPPLEMENT"};}

export class UniverseService {
  private readonly dependencies: UniverseDependencies;

  constructor(dependencies: UniverseDependencies) {
    this.dependencies = dependencies;
  }
  async catalog(forceRefresh=false):Promise<DataEnvelope<UniverseSecurity[]>>{
    const result=await loadWithCache({cacheKey:"sec:company-universe:v1",store:this.dependencies.store,ttlMs:this.dependencies.ttlMs??86_400_000,validate:isUniverse,fetchLive:()=>this.dependencies.filingsProvider.listUniverse(),now:this.dependencies.now,isConfigurationError:(error)=>error instanceof ProviderConfigurationError,forceRefresh});
    const exclusions=await this.dependencies.exclusions?.().catch(()=>[])??[];
    return {...result,data:result.data?.map(c=>{const exclusion=resolveCompanyExclusion(c.ticker,c.cik,exclusions);return exclusion?{...c,eligibility:"EXCLUDED" as const,reason:exclusion.reason}:c;})??null};
  }
  async search(query:string,forceRefresh=false):Promise<DataEnvelope<UniverseSearchResult[]>>{
    const normalized=query.trim().toLowerCase();if(!normalized||normalized.length>80)throw new RangeError("Search query is required and must be at most 80 characters");
    const catalog=await this.catalog(forceRefresh);
    let yahoo:StockSummary[]=[];let yahooError:string|null=null;
    try{yahoo=(await this.dependencies.marketProvider.searchStocks(query.trim())).data;}catch(error){yahooError=error instanceof Error?error.message:"Yahoo search unavailable";}
    const yahooByTicker=new Map(yahoo.map((item)=>[item.ticker,item]));
    const local=(catalog.data??[]).filter((item)=>item.eligibility!=="EXCLUDED"&&(item.ticker.toLowerCase().includes(normalized)||item.name.toLowerCase().includes(normalized))).slice(0,50).map((item):UniverseSearchResult=>({...item,...emptyFields,...(yahooByTicker.get(item.ticker)??{}),ticker:item.ticker,name:item.name,catalogSource:"SEC"}));
    const seen=new Set(local.map((item)=>item.ticker));
    const blocked=new Set((catalog.data??[]).filter(c=>c.eligibility==="EXCLUDED").map(c=>c.ticker));
    const exclusions=await this.dependencies.exclusions?.().catch(()=>[])??[];
    const additions=yahoo.filter((item)=>!seen.has(item.ticker)&&!blocked.has(item.ticker)&&!resolveCompanyExclusion(item.ticker,undefined,exclusions)).map(supplemental);
    if(catalog.data){return {data:[...local,...additions].slice(0,50),meta:{...catalog.meta,warning:[catalog.meta.warning,yahooError].filter(Boolean).join(" | ")||null}};}
    const current=(this.dependencies.now??(()=>new Date()))();
    const meta:DataSourceMeta={provider:"Yahoo Finance",sourceLabel:"PARTIAL SEARCH · Yahoo supplement only",marketTime:null,fetchedAt:current.toISOString(),cacheAgeMs:0,isDelayed:true,status:yahoo.length?"DELAYED":"UNAVAILABLE",warning:"SEC catalog unavailable; results are incomplete and require review.",errorReason:yahooError??catalog.meta.errorReason};
    return {data:additions,meta};
  }
}
