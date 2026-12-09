import {isResearchContext} from "../lib/event-watch/research-context.ts";
import type {ResearchContext} from "../lib/event-watch/research-context.ts";
import {isCompanyExclusion} from "../lib/company-exclusions.ts";
import type {CompanyExclusion} from "../lib/company-exclusions.ts";
import type {DataEnvelope,DataSourceMeta} from "./data-source.ts";
import type {Quote,OhlcvBar} from "./market.ts";
import type {HalalAssessment} from "../lib/halal.ts";
import type {ScreeningStatus} from "./halal.ts";
import type {Catalyst} from "./news.ts";
import type {UniverseSecurity} from "./universe.ts";
import type {CatalystEvidence} from "../lib/catalyst-evidence.ts";
import type {PriceZones} from "../lib/price-zones.ts";
export type ShortlistPeriod="DAILY"|"WEEKLY";
export interface ShortlistDetails {basis?:"DAILY_CLOSE";context?:ResearchContext;period:ShortlistPeriod;newsWindowHours:number;score:number;reasons:string[];waitFor:string;generatedAt:string;zones:Extract<PriceZones,{status:"ready"}>;}
export const eventViews=["DAILY","WEEKLY","UPCOMING","EARLY_VOLUME","CONFIRMED","REVIEW"] as const;
export const priceBands=["ALL","LT1","1TO5","5TO10","GTE10"] as const;
export type EventView=typeof eventViews[number];
export type PriceBand=typeof priceBands[number];
export type EventAction="start"|"step"|"retry"|"pause"|"resume";
export interface OfficialDocument {ticker:string;cik:string;url:string;sourceKind:"SEC"|"ISSUER";publishedAt:string|null;fetchedAt:string;text:string;documentId:string;}
export interface EventRecord {
 normalizerVersion?:2;
 id:string;ticker:string;cik:string;issuerEventKey:string;eventType:string;evidence:string;
 sourceUrl:string;sourceKind:"SEC"|"ISSUER";publishedAt:string|null;firstSeenAt:string;fetchedAt:string;
 eventWindowStart:string|null;eventWindowEnd:string|null;datePrecision:"DAY"|"MONTH"|"QUARTER"|"TIME"|"UNKNOWN";
 sourceTimezone:string|null;issuerAttribution:boolean;lifecycle:"SCHEDULED"|"OCCURRED"|"CANCELLED"|"POSTPONED"|"EXPIRED_UNCONFIRMED";
 outcome:"UNKNOWN"|"POSITIVE"|"NEGATIVE"|"MIXED";revision:number;sourceReferences:string[];reviewReasons:string[];
}
export interface EventSourceResult {companyExclusion?:CompanyExclusion|null;events:EventRecord[];meta:DataSourceMeta;documentsChecked:number;errors:string[];coverageLimited:boolean;}
export interface MomentumResult {eligible:boolean;relativeVolume:number|null;return5d:number|null;ema20:number|null;averageDollarVolume20:number|null;closedBarTime:string|null;reviewReasons:string[];}
export interface EventEvidence {ticker:string;events:EventSourceResult;quote:DataEnvelope<Quote>;history:DataEnvelope<OhlcvBar[]>;halal:DataEnvelope<HalalAssessment>;news:DataEnvelope<Catalyst[]>;evaluatedAt:string;}
export interface EventCard {ticker:string;views:EventView[];price:number|null;priceTime:string|null;events:EventRecord[];newsEvidence?:CatalystEvidence[];shortlist?:ShortlistDetails;momentum:MomentumResult;halalStatus:ScreeningStatus;screeningMode?:"MANUAL";reasons:string[];risks:string[];sourceMeta:DataSourceMeta[];radarScore:number|null;historical:boolean;}
export interface EventProgress {runId:string;state:"IDLE"|"RUNNING"|"PAUSED"|"COMPLETED"|"FAILED";total:number;cursor:number;scanned:number;eligible:number;review:number;failed:number;updatedAt:string;failures:Record<string,string>;}
export interface EventSnapshot {version:1;universe:UniverseSecurity[];progress:EventProgress;evidence:Record<string,EventEvidence>;revisions:Record<string,EventRecord[]>;}
export interface EventWatchResult {progress:EventProgress;cards:EventCard[];historicalCards:EventCard[];coverage:{excludedCompanies?:CompanyExclusion[];companies:number;officialSources:number;documents:number;errors:string[]};}
const object=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null;
const strings=(x:unknown)=>Array.isArray(x)&&x.every(v=>typeof v==="string");
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
function isShortlist(x:unknown){
 if(!object(x)||!["DAILY","WEEKLY"].includes(String(x.period))||!finite(x.score)||x.score<0||x.score>100||x.newsWindowHours!==(x.period==="DAILY"?24:168)||!strings(x.reasons)||typeof x.waitFor!=="string"||typeof x.generatedAt!=="string"||!Number.isFinite(Date.parse(x.generatedAt))||!object(x.zones))return false;
 if(x.basis!==undefined&&x.basis!=="DAILY_CLOSE"||x.context!==undefined&&!isResearchContext(x.context))return false;
 const z=x.zones;
 const zone=(v:unknown)=>object(v)&&finite(v.center)&&finite(v.low)&&finite(v.high)&&finite(v.touches)&&v.low>0&&v.low<=v.center&&v.center<=v.high&&Number.isInteger(v.touches)&&v.touches>0&&strings(v.evidence);
 return z.status==="ready"&&finite(z.referencePrice)&&z.referencePrice>0&&finite(z.atr)&&z.atr>=0&&typeof z.asOf==="string"&&Number.isFinite(Date.parse(z.asOf))&&["UP","DOWN","MIXED"].includes(String(z.trend))&&typeof z.method==="string"&&(z.invalidation===null||finite(z.invalidation)&&z.invalidation>0&&z.invalidation<z.referencePrice)&&[z.supports,z.resistances].every(a=>Array.isArray(a)&&a.length>0&&a.length<=3&&a.every(zone));
}
export const safeSourceUrl=(value:string)=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}};
export function isEventRecord(x:unknown):x is EventRecord {
 return object(x)&&["id","ticker","cik","issuerEventKey","eventType","evidence","firstSeenAt","fetchedAt"].every(k=>typeof x[k]==="string")
 &&typeof x.sourceUrl==="string"&&safeSourceUrl(x.sourceUrl)&&["SEC","ISSUER"].includes(String(x.sourceKind))
 &&(x.publishedAt===null||typeof x.publishedAt==="string")&&[x.eventWindowStart,x.eventWindowEnd].every(v=>v===null||typeof v==="string")
 &&["DAY","MONTH","QUARTER","TIME","UNKNOWN"].includes(String(x.datePrecision))
 &&["SCHEDULED","OCCURRED","CANCELLED","POSTPONED","EXPIRED_UNCONFIRMED"].includes(String(x.lifecycle))
 &&["UNKNOWN","POSITIVE","NEGATIVE","MIXED"].includes(String(x.outcome))&&typeof x.issuerAttribution==="boolean"
 &&finite(x.revision)&&strings(x.sourceReferences)&&strings(x.reviewReasons);
}
export function isEventWatchResult(x:unknown):x is EventWatchResult {
 if(!object(x)||!object(x.progress)||!object(x.coverage))return false;
 const news=(v:unknown)=>object(v)&&["headline","source","sourceUrl","publishedAt","eventType","relevance"].every(k=>typeof v[k]==="string")&&["OFFICIAL","REPORTED","UNCONFIRMED"].includes(String(v.confidence))&&["POSITIVE","NEGATIVE","NEUTRAL"].includes(String(v.direction))&&finite(v.contribution);
 const card=(v:unknown)=>object(v)&&typeof v.ticker==="string"&&Array.isArray(v.views)&&v.views.every(a=>eventViews.includes(a))
 &&(v.price===null||finite(v.price))&&(v.priceTime===null||typeof v.priceTime==="string")&&Array.isArray(v.events)&&v.events.every(isEventRecord)
 &&(v.newsEvidence===undefined||Array.isArray(v.newsEvidence)&&v.newsEvidence.every(news))
 &&(v.shortlist===undefined||isShortlist(v.shortlist))
 &&(!v.views.some(a=>a==="DAILY"||a==="WEEKLY")||isShortlist(v.shortlist)&&object(v.shortlist)&&v.views.length===1&&v.views[0]===v.shortlist.period)
 &&object(v.momentum)&&typeof v.momentum.eligible==="boolean"&&["relativeVolume","return5d","ema20","averageDollarVolume20"].every(k=>v.momentum&&object(v.momentum)&&(v.momentum[k]===null||finite(v.momentum[k])))
 &&(v.screeningMode===undefined||v.screeningMode==="MANUAL")&&strings(v.reasons)&&strings(v.risks)&&Array.isArray(v.sourceMeta)&&["PASS","FAIL","REVIEW_REQUIRED"].includes(String(v.halalStatus))&&typeof v.historical==="boolean";
 return ["total","cursor","scanned","eligible","review","failed"].every(k=>finite((x.progress as Record<string,unknown>)[k]))
 &&["IDLE","RUNNING","PAUSED","COMPLETED","FAILED"].includes(String(x.progress.state))&&typeof x.progress.updatedAt==="string"&&object(x.progress.failures)
 &&Array.isArray(x.cards)&&x.cards.every(card)&&Array.isArray(x.historicalCards)&&x.historicalCards.every(card)
 &&["companies","officialSources","documents"].every(k=>finite((x.coverage as Record<string,unknown>)[k]))&&strings(x.coverage.errors)&&(x.coverage.excludedCompanies===undefined||Array.isArray(x.coverage.excludedCompanies)&&x.coverage.excludedCompanies.every(isCompanyExclusion));
}
