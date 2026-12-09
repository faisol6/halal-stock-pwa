import {parseSecCompanyExclusion,isCompanyExclusion} from "../../lib/company-exclusions.ts";
import type {CompanyExclusion} from "../../lib/company-exclusions.ts";
import type {UniverseSecurity} from "../../types/universe.ts";
import {isEventRecord} from "../../types/event-watch.ts";
import type {OfficialDocument,EventSourceResult,EventRecord} from "../../types/event-watch.ts";
import type {CacheStore} from "../cache/contracts.ts";
import {loadWithCache} from "../cache/load-with-cache.ts";
import {normalizeOfficialDocument} from "../../lib/event-watch/event-normalizer.ts";
import {issuerSources} from "./source-registry.ts";
import type {DocumentClient,EventProvider,IssuerSource} from "./contracts.ts";
type Filing={url:string;publishedAt:string;id:string};
type Recent={form?:unknown[];filingDate?:unknown[];accessionNumber?:unknown[];primaryDocument?:unknown[]};
export function selectSecDocuments(value:unknown,company:UniverseSecurity,now:Date):Filing[]{
 if(!/^\d{1,10}$/.test(company.cik))return [];
 const recent=(value as {filings?:{recent?:Recent}})?.filings?.recent;
 if(!Array.isArray(recent?.form))return [];
 return recent.form.flatMap((form,i)=>{
 const date=recent.filingDate?.[i],accession=recent.accessionNumber?.[i],file=recent.primaryDocument?.[i];
 if(!["8-K","6-K"].includes(String(form))||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||Date.parse(date)>now.getTime()||now.getTime()-Date.parse(date)>90*86400000||typeof accession!=="string"||!/^\d{10}-\d{2}-\d{6}$/.test(accession)||typeof file!=="string"||!/^[\w-]+\.html?$/i.test(file))return [];
 return [{url:`https://www.sec.gov/Archives/edgar/data/${Number(company.cik)}/${accession.replaceAll("-","")}/${file}`,publishedAt:date,id:accession}];
 }).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,3);
}
function links(text:string,base:string,sec:boolean){
 const origin=new URL(base);const directory=origin.pathname.slice(0,origin.pathname.lastIndexOf("/")+1);
 return [...new Set([...text.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].flatMap(m=>{
 try{const url=new URL(m[1].replaceAll("&amp;","&"),base);if(url.origin!==origin.origin||url.username||url.password)return [];
 if(sec&&(!url.pathname.startsWith(directory)||!/(ex|99)/i.test(url.pathname)))return [];
 if(!sec&&!/(news|release|event|earnings)/i.test(url.pathname))return [];
 if(!/\.(?:htm|html|aspx)$|\/$/i.test(url.pathname)||/%2e|%2f|%5c/i.test(url.pathname))return [];
 return url.href===base?[]:[url.href];}catch{return [];}
 }))].slice(0,sec?2:3);
}
function publication(text:string):string|null{
 const raw=text.match(/<meta[^>]+(?:property|name)=["'](?:article:published_time|datePublished)["'][^>]+content=["']([^"']+)["']/i)?.[1]
 ??text.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1];
 return raw&&Number.isFinite(Date.parse(raw))?raw:null;
}
type SourceData={companyExclusion?:CompanyExclusion|null;events:EventRecord[];documentsChecked:number};
export class OfficialEventProvider implements EventProvider{
 private readonly deps:{store:CacheStore;getSubmissions:(cik:string)=>Promise<unknown>;documentClient:DocumentClient;sources?:readonly IssuerSource[];now?:()=>Date;userAgent?:string|null};
 constructor(deps:OfficialEventProvider["deps"]){this.deps=deps;}
 async load(company:UniverseSecurity,forceRefresh=false,signal?:AbortSignal):Promise<EventSourceResult>{
 const now=()=>this.deps.now?.()??new Date();
 const source=(id:string,fetchData:()=>Promise<SourceData>)=>loadWithCache({cacheKey:"event-source:v3:"+company.cik+":"+id,store:this.deps.store,ttlMs:1800000,forceRefresh,now,validate:(x:unknown):x is SourceData=>!!x&&typeof x==="object"&&Array.isArray((x as SourceData).events)&&(x as SourceData).events.every(isEventRecord)&&Number.isFinite((x as SourceData).documentsChecked)&&((x as SourceData).companyExclusion==null||isCompanyExclusion((x as SourceData).companyExclusion)),fetchLive:async()=>({data:await fetchData(),provider:id==="sec"?"SEC EDGAR":"Issuer IR",sourceLabel:"Public event documents (partial coverage)",fetchedAt:now().toISOString(),marketTime:null,isDelayed:false,warning:"Bounded document coverage; no detected event does not mean no upcoming event."})});
 const read=async(url:string,kind:"SEC"|"ISSUER",date:string|null,id:string):Promise<{doc:OfficialDocument;text:string}>=>{
 signal?.throwIfAborted();
 const response=await this.deps.documentClient.read(new URL(url),{allowedHosts:new Set([new URL(url).hostname]),signal,headers:kind==="SEC"&&this.deps.userAgent?{"User-Agent":this.deps.userAgent}:{}});
 if(response.contentType&&!/html|xml|text|json/i.test(response.contentType))throw Error("Unsupported source document format");
 return {text:response.text,doc:{ticker:company.ticker,cik:company.cik,url:response.url,sourceKind:kind,publishedAt:date??publication(response.text),fetchedAt:now().toISOString(),documentId:id,text:response.text}};
 };
 const feeds=[await source("sec",async()=>{
 const submissions=await this.deps.getSubmissions(company.cik);
 const companyExclusion=parseSecCompanyExclusion(submissions,company,now());
 if(companyExclusion)return {events:[],documentsChecked:0,companyExclusion};
 const filings=selectSecDocuments(submissions,company,now());let documentsChecked=0;const events:EventRecord[]=[];
 for(const filing of filings){const page=await read(filing.url,"SEC",filing.publishedAt,filing.id);documentsChecked++;events.push(...normalizeOfficialDocument(page.doc,now()));
 for(const url of links(page.text,filing.url,true)){const exhibit=await read(url,"SEC",filing.publishedAt,filing.id+":"+url);documentsChecked++;events.push(...normalizeOfficialDocument(exhibit.doc,now()));}}
 return {events,documentsChecked};
 })];
 for(const registry of this.deps.sources??issuerSources){if(feeds[0].data?.companyExclusion)break;
 if(registry.ticker!==company.ticker||Number(registry.cik)!==Number(company.cik))continue;
 feeds.push(await source(registry.url,async()=>{
 const page=await read(registry.url,"ISSUER",null,registry.url);const events=normalizeOfficialDocument(page.doc,now());let documentsChecked=1;
 for(const url of links(page.text,registry.url,false)){const article=await read(url,"ISSUER",null,url);documentsChecked++;events.push(...normalizeOfficialDocument(article.doc,now()));}
 return {events,documentsChecked};
 }));
 }
 const successful=feeds.filter(f=>f.data);const primary=successful[0]??feeds[0];const meta={...primary.meta};
 if(feeds.some(f=>!f.data||f.meta.status==="STALE_CACHE")){meta.status=successful.length?"STALE_CACHE":"UNAVAILABLE";meta.errorReason="Some official event sources unavailable; showing saved evidence only";}
 meta.fetchedAt=successful.map(f=>f.meta.fetchedAt).sort()[0]??meta.fetchedAt;
 meta.cacheAgeMs=Math.max(0,now().getTime()-Date.parse(meta.fetchedAt));
 return {companyExclusion:feeds[0].data?.companyExclusion??null,events:successful.flatMap(f=>f.data!.events),meta,documentsChecked:successful.reduce((n,f)=>n+f.data!.documentsChecked,0),errors:feeds.flatMap(f=>f.meta.errorReason?[f.meta.errorReason]:[]),coverageLimited:true};
 }
}
