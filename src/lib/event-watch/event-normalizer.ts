import type {EventRecord,OfficialDocument} from "../../types/event-watch.ts";
import {safeSourceUrl} from "../../types/event-watch.ts";
const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
const key=(y:number,m:number,d:number)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
export function plainDocument(text:string):string {
 return text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&(?:nbsp|amp|quot|apos|lt|gt);/gi,s=>({"&nbsp;":" ","&amp;":"&","&quot;":'"',"&apos;":"'","&lt;":"<","&gt;":">"}[s.toLowerCase()]??" ")).replace(/\s+/g," ").trim();
}
function windowFor(text:string):Pick<EventRecord,"eventWindowStart"|"eventWindowEnd"|"datePrecision">{
 const empty={eventWindowStart:null,eventWindowEnd:null,datePrecision:"UNKNOWN" as const};
 // Reporting-period dates are not the date of the announcement itself.
 const datePattern=new RegExp("\\b(?:20\\d{2}-\\d{2}-\\d{2}|(?:"+months.join("|")+")\\s+(?:\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+)?20\\d{2})\\b","gi");
 const candidates=[...text.matchAll(datePattern)].filter(m=>!/(?:quarter|year|period)\s+ended\s*$/i.test(text.slice(0,m.index)));
 const selected=candidates.length===1?candidates[0]:null;
 if(candidates.length&&!selected)return empty;
 const dateText=selected?.[0]??"";
 const iso=dateText.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
 const named=dateText.match(new RegExp("\\b("+months.join("|")+")\\s+(?:(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+)?(20\\d{2})\\b","i"));
 if(iso||named){
 const y=Number(iso?.[1]??named?.[3]),m=iso?Number(iso[2]):months.indexOf(named![1].toLowerCase())+1,d=iso?Number(iso[3]):Number(named?.[2]??1);
 if(m<1||m>12||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate())return empty;
 return {eventWindowStart:key(y,m,d),eventWindowEnd:key(y,m,iso||named?.[2]?d:new Date(Date.UTC(y,m,0)).getUTCDate()),datePrecision:iso||named?.[2]?"DAY":"MONTH"};
 }
 if(/\bfiscal\b/i.test(text))return empty;
 const q=text.match(/\bQ([1-4])\s+(20\d{2})\b/i);
 if(q){const y=Number(q[2]),m=Number(q[1])*3;return {eventWindowStart:key(y,m-2,1),eventWindowEnd:key(y,m,new Date(Date.UTC(y,m,0)).getUTCDate()),datePrecision:"QUARTER"};}
 return empty;
}
export function normalizeOfficialDocument(doc:OfficialDocument,now:Date):EventRecord[]{
 if(!safeSourceUrl(doc.url)||!/^\d{1,10}$/.test(doc.cik)||!/^[A-Z][A-Z0-9.-]{0,14}$/.test(doc.ticker))return [];
 if(doc.publishedAt!==null&&(!Number.isFinite(Date.parse(doc.publishedAt))||Date.parse(doc.publishedAt)>now.getTime()))return [];
 const sentences=plainDocument(doc.text).split(/(?<=[.!?])\s+/).filter(s=>s.length<2000);
 return sentences.flatMap((sentence,index)=>{
 const type=/\bFDA\b.*\b(decision|approval|review)\b/i.test(sentence)?"REGULATORY":/\b(clinical|trial)\b.*\b(results|readout|data)\b/i.test(sentence)?"CLINICAL":/\b(earnings|financial results)\b/i.test(sentence)?"EARNINGS":/\b(product|platform)\b.*\b(launch|unveil)\b/i.test(sentence)?"PRODUCT":null;
 if(!type||!/\b(scheduled|expected|will|plans|cancelled|canceled|postponed)\b/i.test(sentence)||/\b(not|no longer)\s+(scheduled|expected|plans?|will|report|announce|release|launch|unveil|occur|hold)/i.test(sentence))return [];
 const w=windowFor(sentence);
 // Product names are accepted only in explicit subject context; no inferred company mapping.
 const subject=sentence.match(/\bfor\s+([A-Z][A-Za-z0-9-]*(?:[ -][A-Z0-9][A-Za-z0-9-]*)?)(?=\s+(?:is|are|scheduled|expected|will|cancelled|canceled|postponed))/)?.[1]
 ??(type==="EARNINGS"?sentence.match(/\b(Q[1-4]\s+(?:fiscal\s+)?20\d{2}|(?:first|second|third|fourth) quarter\s+(?:fiscal\s+)?20\d{2})\b/i)?.[1]:null);
 const reviewReasons=[...(doc.publishedAt?[]:["ไม่ทราบเวลาประกาศต้นฉบับ"]),...(w.eventWindowStart?[]:["วันที่ไม่ชัดเจน ต้องตรวจต้นฉบับ"]),...(subject?[]:["ยังระบุเหตุการณ์เฉพาะไม่ได้ ต้องตรวจเพิ่ม"])];
 const lifecycle=/\bcancel(?:led|ed)\b/i.test(sentence)?"CANCELLED":/\bpostponed\b/i.test(sentence)?"POSTPONED":w.eventWindowEnd&&w.eventWindowEnd<now.toISOString().slice(0,10)?"EXPIRED_UNCONFIRMED":"SCHEDULED";
 const issuerEventKey=[doc.cik,type,subject?.toLowerCase()??doc.documentId+":"+index].join(":");
 return [{id:issuerEventKey+":"+doc.documentId+":"+index,normalizerVersion:2,ticker:doc.ticker,cik:doc.cik,issuerEventKey,eventType:type,evidence:sentence.slice(0,600),sourceUrl:doc.url,sourceKind:doc.sourceKind,publishedAt:doc.publishedAt,firstSeenAt:now.toISOString(),fetchedAt:doc.fetchedAt,...w,sourceTimezone:null,issuerAttribution:true,lifecycle,outcome:"UNKNOWN",revision:1,sourceReferences:[doc.url],reviewReasons} satisfies EventRecord];
 });
}
export function mergeEventRevisions(existing:EventRecord[],incoming:EventRecord[],now:Date):EventRecord[]{
 const byId=new Map<string,EventRecord>();
 for(const e of [...existing,...incoming]){
 const prior=byId.get(e.id);
 byId.set(e.id,{...e,firstSeenAt:[e.firstSeenAt,prior?.firstSeenAt??e.firstSeenAt].sort()[0],sourceReferences:[...new Set([...e.sourceReferences,...(prior?.sourceReferences??[])])],reviewReasons:[...e.reviewReasons,...(e.normalizerVersion===2?[]:["ข้อมูลจากตัวอ่านฉบับเดิม ต้องอ่านต้นฉบับใหม่"])]});
 }
 const chronology=[...byId.values()].sort((a,b)=>(a.publishedAt??"").localeCompare(b.publishedAt??"")||Number(a.lifecycle==="CANCELLED")-Number(b.lifecycle==="CANCELLED")||a.id.localeCompare(b.id));
 const out:EventRecord[]=[];
 for(const event of chronology){
 const family=out.filter(e=>e.issuerEventKey===event.issuerEventKey);
 const prior=family.at(-1);
 const same=prior&&prior.eventWindowStart===event.eventWindowStart&&prior.eventWindowEnd===event.eventWindowEnd&&prior.lifecycle===event.lifecycle&&prior.outcome===event.outcome?prior:null;
 if(same){const references=[...new Set([...same.sourceReferences,...event.sourceReferences])];const firstSeenAt=[same.firstSeenAt,event.firstSeenAt].sort()[0];Object.assign(same,event,{revision:same.revision,firstSeenAt,sourceReferences:references});continue;}
 const firstSeenAt=[event.firstSeenAt,...family.map(e=>e.firstSeenAt)].sort()[0];
 out.push({...event,firstSeenAt,revision:family.length+1});
 }
 return out.map(e=>({...e,firstSeenAt:out.filter(x=>x.issuerEventKey===e.issuerEventKey).map(x=>x.firstSeenAt).sort()[0],...(e.lifecycle==="SCHEDULED"&&e.eventWindowEnd&&e.eventWindowEnd<now.toISOString().slice(0,10)?{lifecycle:"EXPIRED_UNCONFIRMED" as const}:{})}));
}
