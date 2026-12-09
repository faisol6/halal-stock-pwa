// Synthetic inputs for automated tests only; never imported by runtime providers.
import type {EventEvidence} from "../../types/event-watch.ts";
import type {DataEnvelope,DataSourceMeta} from "../../types/data-source.ts";
import type {OhlcvBar} from "../../types/market.ts";
import {normalizeOfficialDocument} from "./event-normalizer.ts";
export const testNow=new Date("2026-09-30T12:00:00Z");
export function testBars(rv=1.5,ret=15):OhlcvBar[]{return Array.from({length:65},(_,i)=>{
 const date=new Date(Date.UTC(2026,6,27+i,20)).toISOString();const close=i===64?100*(1+ret/100):100;
 return {date,open:close,high:close+1,low:close-1,close,volume:i===64?1000*rv:1000};
});}
export function testMeta():DataSourceMeta{return {provider:"SEC EDGAR",sourceLabel:"test",marketTime:"2026-09-29T20:00:00Z",fetchedAt:testNow.toISOString(),cacheAgeMs:0,isDelayed:true,status:"DELAYED",warning:null,errorReason:null};}
export function testEnvelope<T>(data:T):DataEnvelope<T>{return {data,meta:testMeta()};}
export function testEvidence(ticker="TEST"):EventEvidence{
 const date="2026-09-01";
 return {ticker,evaluatedAt:testNow.toISOString(),quote:testEnvelope({ticker,name:ticker,sector:"test",price:115,changePercent:1,marketCap:1e9,volume:100000,currency:"USD",change:1,previousClose:114,asOf:"2026-09-29T20:00:00Z",source:"test"}),
 history:testEnvelope(testBars()),news:testEnvelope([]),events:{events:normalizeOfficialDocument({ticker,cik:"0000000001",url:"https://www.sec.gov/Archives/1.htm",sourceKind:"SEC",publishedAt:date,fetchedAt:testNow.toISOString(),documentId:"1",text:"FDA decision for ABC-123 scheduled October 15, 2026."},testNow),meta:testMeta(),documentsChecked:1,errors:[],coverageLimited:true},
 halal:testEnvelope({ticker,standard:"Test methodology",status:"PASS",disclaimer:"Fixture only",criteria:[
 {key:"businessActivity",label:"Business",value:"Reviewed business mix",threshold:null,unit:"TEXT",status:"PASS",explanation:"Documented business activity review",period:date,source:"https://www.sec.gov/Archives/review.htm"},
 ...(["debt","interestBearingSecurities","receivablesToAssets"] as const).map(key=>({key,label:key,value:1,threshold:30,unit:"PERCENT" as const,status:"PASS" as const,explanation:"test",period:date,source:"https://www.sec.gov/Archives/facts.htm"}))
 ]})};
}
