import {companyExclusion} from "../../lib/company-exclusions.ts";
import {randomUUID} from "node:crypto";
import type {EventAction,EventEvidence,EventSnapshot,EventView,PriceBand,EventWatchResult} from "../../types/event-watch.ts";
import type {UniverseSecurity} from "../../types/universe.ts";
import type {DataEnvelope} from "../../types/data-source.ts";
import {evaluateEventEvidence,selectEventCards} from "../../lib/event-watch/event-ranking.ts";
import {buildShortlistCard} from "../../lib/event-watch/daily-weekly.ts";
import {mergeEventRevisions} from "../../lib/event-watch/event-normalizer.ts";
import {emptyEventSnapshot} from "./file-event-store.ts";
import type {EventStore} from "./contracts.ts";
type Dependencies={store:EventStore;listUniverse:()=>Promise<UniverseSecurity[]>;priorityTickers:()=>Promise<string[]>;loadEvidence:(company:UniverseSecurity,signal:AbortSignal)=>Promise<EventEvidence>;now?:()=>Date;companyBudgetMs?:number;requestBudgetMs?:number;};
export class EventWatchService{
 private readonly deps:Dependencies;private busy=false;private pauseRequested=false;
 constructor(deps:Dependencies){this.deps=deps;}
 private now(){return this.deps.now?.()??new Date();}
 private async state(){return await this.deps.store.load()??emptyEventSnapshot(this.now());}
 async snapshot(view:EventView,band:PriceBand):Promise<DataEnvelope<EventWatchResult>>{
 const record=await this.state();return this.result(record,view,band);
 }
 private result(record:EventSnapshot,view:EventView,band:PriceBand):DataEnvelope<EventWatchResult>{
 const now=this.now();
 const companies=new Map(record.universe.map(c=>[c.ticker,c]));
 const exclusion=(ticker:string)=>companyExclusion(ticker,companies.get(ticker)?.cik??record.evidence[ticker]?.events.companyExclusion?.cik,record.evidence[ticker]?.events.companyExclusion);
 const excludedCompanies=[...new Set([...companies.keys(),...Object.keys(record.evidence)])].flatMap(t=>{const reason=exclusion(t);return reason?[reason]:[];});
 const evidence=Object.values(record.evidence).filter(e=>!exclusion(e.ticker));
 const failures=Object.fromEntries(Object.entries(record.progress.failures).filter(([t])=>!exclusion(t)));
 const all=evidence.map(e=>evaluateEventEvidence(e,now));
 const current=all.filter(c=>!c.historical);
 const historicalCards=selectEventCards(all.filter(c=>c.historical).map(c=>({...c,views:["REVIEW" as const]})),"REVIEW",band,now);
 const candidates=view==="DAILY"||view==="WEEKLY"?all.flatMap(card=>{const pick=buildShortlistCard(record.evidence[card.ticker],card,view,now);return pick?[pick]:[];}):current;
 const cards=selectEventCards(candidates,view,band,now);
 const progress={...record.progress,scanned:Object.keys(record.evidence).length,failures,failed:Object.keys(failures).length,eligible:current.filter(c=>c.views.some(v=>v!=="REVIEW")).length,review:all.filter(c=>c.views.includes("REVIEW")).length};
 const data:EventWatchResult={progress,cards,historicalCards,coverage:{excludedCompanies,companies:progress.scanned,officialSources:evidence.filter(e=>e.events.documentsChecked>0).length,documents:evidence.reduce((n,e)=>n+e.events.documentsChecked,0),errors:[...new Set([...Object.values(progress.failures),...evidence.flatMap(e=>e.events.errors)])]}};
 return {data,meta:{provider:"local",sourceLabel:"Saved event research; freshness checked separately per source",marketTime:null,fetchedAt:record.progress.updatedAt,cacheAgeMs:Math.max(0,now.getTime()-Date.parse(record.progress.updatedAt)),isDelayed:true,status:progress.state==="IDLE"?"UNAVAILABLE":historicalCards.length&&!current.length&&!cards.length?"STALE_CACHE":"FRESH_CACHE",warning:`Partial coverage ${progress.cursor}/${progress.total}; research queue only`,errorReason:progress.state==="IDLE"?"ยังไม่ได้เริ่มสแกน":progress.failed?Object.values(progress.failures)[0]:null}};
 }
 async run(action:EventAction,batchSize=10):Promise<DataEnvelope<EventWatchResult>>{
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>10)throw new RangeError("Batch must be 1–10");
 if(action==="pause"&&this.busy){this.pauseRequested=true;return this.snapshot("UPCOMING","ALL");}
 if(this.busy)throw Error("Event scanner busy");
 this.busy=true;
 const wallStart=Date.now();
 try{
 let record=await this.state();
 if(action==="pause"){record.progress.state="PAUSED";await this.deps.store.save(record);return this.result(record,"UPCOMING","ALL");}
 if(action==="start"||record.progress.state==="IDLE"){
 const [catalog,priority]=await Promise.all([this.deps.listUniverse(),this.deps.priorityTickers().catch(()=>[])]);
 const ordered=[...new Set(priority)];const prioritySet=new Set(ordered);
 const sorted=catalog.filter(c=>c.eligibility!=="EXCLUDED"&&!companyExclusion(c.ticker,c.cik,record.evidence[c.ticker]?.events.companyExclusion)).sort((a,b)=>Number(prioritySet.has(b.ticker))-Number(prioritySet.has(a.ticker))||(prioritySet.has(a.ticker)&&prioritySet.has(b.ticker)?ordered.indexOf(a.ticker)-ordered.indexOf(b.ticker):a.ticker.localeCompare(b.ticker)));
 if(!sorted.length)throw Error("Company catalog unavailable; saved results retained");
 record={...record,universe:sorted,progress:{...record.progress,runId:randomUUID(),cursor:0,total:sorted.length,state:"RUNNING",updatedAt:this.now().toISOString()}};
 }else if(record.progress.state==="PAUSED"&&action!=="resume"&&action!=="retry")return this.result(record,"UPCOMING","ALL");
 record.progress.state="RUNNING";this.pauseRequested=false;await this.deps.store.save(record);
 const companies=new Map(record.universe.map(c=>[c.ticker,c]));
 const retry=action==="retry"?Object.keys(record.progress.failures).flatMap(t=>companies.has(t)?[companies.get(t)!]:[]):null;
 for(let i=0;i<batchSize;i++){
 if(this.pauseRequested||Date.now()-wallStart>=(this.deps.requestBudgetMs??45000))break;
 const company=retry?retry[i]:record.universe[record.progress.cursor];if(!company)break;
 if(companyExclusion(company.ticker,company.cik,record.evidence[company.ticker]?.events.companyExclusion)){
 delete record.progress.failures[company.ticker];if(!retry)record.progress.cursor++;
 record.progress.updatedAt=this.now().toISOString();await this.deps.store.save(record);continue;
 }
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 try{
 const evidence=await Promise.race([this.deps.loadEvidence(company,controller.signal),new Promise<never>((_r,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Company request timed out; saved data retained"));},Math.min(this.deps.companyBudgetMs??30000,Math.max(1,(this.deps.requestBudgetMs??45000)-(Date.now()-wallStart))));})]);
 const revisions=mergeEventRevisions(record.revisions[company.ticker]??[],evidence.events.events,this.now());
 evidence.events={...evidence.events,events:revisions};record.revisions[company.ticker]=revisions;record.evidence[company.ticker]=evidence;
 const errors=companyExclusion(company.ticker,company.cik,evidence.events.companyExclusion)?[]:[...evidence.events.errors,...[evidence.quote,evidence.history,evidence.news].flatMap(v=>!v.data||["UNAVAILABLE","CONFIGURATION_REQUIRED","MOCK_FALLBACK","STALE_CACHE"].includes(v.meta.status)?[v.meta.errorReason??v.meta.status]:[])];
 delete record.progress.failures[company.ticker];
 if(errors.length)record.progress.failures[company.ticker]=[...new Set(errors)].join(" · ").slice(0,320);
 }catch{delete record.progress.failures[company.ticker];record.progress.failures[company.ticker]="ดึงข้อมูลบางส่วนไม่ได้หรือเกินเวลา กดลองตัวที่ล้มเหลวใหม่";}
 finally{clearTimeout(timer);controller.abort();}
 if(!retry)record.progress.cursor++;
 record.progress.updatedAt=this.now().toISOString();record.progress=this.result(record,"UPCOMING","ALL").data!.progress;await this.deps.store.save(record);
 }
 record.progress.state=this.pauseRequested?"PAUSED":record.progress.cursor>=record.universe.length?"COMPLETED":"RUNNING";
 record.progress.updatedAt=this.now().toISOString();record.progress=this.result(record,"UPCOMING","ALL").data!.progress;await this.deps.store.save(record);
 return this.result(record,"UPCOMING","ALL");
 }finally{this.busy=false;}
 }
}
