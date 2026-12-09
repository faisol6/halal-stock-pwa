import type {EventEvidence,EventCard,EventView,PriceBand,EventRecord} from "../../types/event-watch.ts";
import type {DataSourceMeta} from "../../types/data-source.ts";
import {measureEarlyMomentum,closedDailyBars} from "./early-momentum.ts";
import {assessCatalysts} from "../catalyst-evidence.ts";
import {scoreMarketRadar} from "../radar-scoring.ts";
import {buildDiscoveryMetrics} from "../discovery-metrics.ts";
const usable=(m:DataSourceMeta)=>["LIVE","DELAYED","FRESH_CACHE"].includes(m.status)&&m.provider!=="mock";
const ageOkay=(date:string|null,now:Date,limit:number)=>date!==null&&Number.isFinite(Date.parse(date))&&now.getTime()-Date.parse(date)>=0&&now.getTime()-Date.parse(date)<=limit;
const fresh=(m:DataSourceMeta,now:Date,ttl:number)=>usable(m)&&ageOkay(m.fetchedAt,now,ttl);
const day=86400000;
function qualifyingUpcoming(event:EventRecord,ticker:string,now:Date){
 const ceiling=new Date(now.getTime()+30*day).toISOString().slice(0,10);const today=now.toISOString().slice(0,10);
 return event.ticker===ticker&&event.issuerAttribution&&!event.reviewReasons.length&&event.lifecycle==="SCHEDULED"&&event.outcome==="UNKNOWN"&&event.publishedAt!==null&&ageOkay(event.publishedAt,now,90*day)&&event.eventWindowStart!==null&&event.eventWindowEnd!==null&&event.eventWindowStart<=ceiling&&event.eventWindowEnd>=today;
}
export function latestEvents(events:EventRecord[],now:Date){
 const selected=new Map<string,EventRecord>();
 for(const saved of events){
 const event=saved.normalizerVersion===2?saved:{...saved,reviewReasons:[...saved.reviewReasons,"ข้อมูลจากตัวอ่านฉบับเดิม ต้องอ่านต้นฉบับใหม่"]};
 const prior=selected.get(event.issuerEventKey);
 const date=event.publishedAt?Date.parse(event.publishedAt):0;const priorDate=prior?.publishedAt?Date.parse(prior.publishedAt):0;
 if(!prior||date>priorDate||date===priorDate&&event.revision>prior.revision)selected.set(event.issuerEventKey,event);
 }
 return [...selected.values()].map(e=>e.lifecycle==="SCHEDULED"&&e.eventWindowEnd&&e.eventWindowEnd<now.toISOString().slice(0,10)?{...e,lifecycle:"EXPIRED_UNCONFIRMED" as const}:e);
}
export function evaluateEventEvidence(e:EventEvidence,now:Date):EventCard{
 const momentum=measureEarlyMomentum(e.history.data??[],now);
 const events=latestEvents(e.events.events,now);
 const reasons:string[]=[];const risks:string[]=["ต้องตรวจ spread และสภาพคล่องก่อนตัดสินใจ"];
 const price=e.quote.data?.price??null;
 const realQuote=price!==null&&price>0&&fresh(e.quote.meta,now,15*60000)&&ageOkay(e.quote.data?.asOf??null,now,5*day);
 const realBars=fresh(e.history.meta,now,15*60000)&&ageOkay(momentum.closedBarTime,now,5*day);
 const historical=!realQuote||!realBars;
 if(!realQuote)reasons.push("ราคาขาดหายหรือเก่าเกินเกณฑ์เฝ้าดู");
 if(!realBars)reasons.push("แท่งรายวันยังไม่ครบ/เก่า หรือแหล่งราคาไม่พร้อม");
 const assessment=e.halal.data;
 const newsOkay=e.news.data!==null&&fresh(e.news.meta,now,10*60000);
 const news=assessCatalysts(newsOkay?e.news.data??[]:[],e.ticker,now);
 if(!newsOkay)reasons.push("แหล่งข่าวยังไม่พร้อม จึงยังตรวจความเสี่ยงจากข่าวไม่ได้");
 if(news.negativeRisk){reasons.push("พบข่าวเสี่ยงสำคัญในช่วงล่าสุด ต้องตรวจผลกระทบ");risks.push(...news.events.filter(n=>n.direction==="NEGATIVE").map(n=>n.headline));}
 reasons.push(...momentum.reviewReasons);
 if(price!==null&&price<1)risks.push("หุ้นต่ำกว่า $1: เสี่ยงสูง ตรวจ dilution, reverse split, spread และการหยุดซื้อขาย");
 if(momentum.return5d!==null&&momentum.return5d>15)risks.push("วิ่งไปแล้ว: ผลตอบแทน 5 วันเกิน 15%");
 const views:EventView[]=[];let radarScore:number|null=null;
 const gate=realQuote&&realBars&&newsOkay&&!news.negativeRisk&&!momentum.reviewReasons.length;
 if(gate){
 const upcoming=events.some(event=>qualifyingUpcoming(event,e.ticker,now));
 if(upcoming&&fresh(e.events.meta,now,30*60000))views.push("UPCOMING");
 if(momentum.eligible)views.push("EARLY_VOLUME");
 if(news.strength>0){views.push("CONFIRMED");radarScore=scoreMarketRadar(buildDiscoveryMetrics(closedDailyBars(e.history.data??[],now)),news).score;}
 }
 if(!views.length)views.push("REVIEW");
 reasons.push("โหมดคัดจากข่าวและราคา · ตรวจ Halal ด้วยตนเองก่อนตัดสินใจ");
 if(!usable(e.events.meta)||e.events.errors.length)reasons.push("ประกาศทางการดึงได้ไม่ครบ ดูข้อจำกัดของแหล่ง");
 if(!views.some(v=>v!=="REVIEW")&&!historical&&!reasons.some(r=>/Halal|ข่าว|แท่ง|ราคา/.test(r)))reasons.push("ยังไม่พบกำหนดการหรือแรงซื้อที่เข้าเกณฑ์");
 return {ticker:e.ticker,views,price,priceTime:e.quote.data?.asOf??null,events,newsEvidence:news.events,momentum,halalStatus:assessment?.status??"REVIEW_REQUIRED",screeningMode:"MANUAL",reasons,risks,sourceMeta:[e.quote.meta,e.history.meta,e.news.meta,e.events.meta],radarScore,historical};
}
function bandMatches(price:number|null,band:PriceBand){
 if(band==="ALL")return true;if(price===null||price<=0)return false;
 return band==="LT1"?price<1:band==="1TO5"?price>=1&&price<5:band==="5TO10"?price>=5&&price<10:price>=10;
}
export function selectEventCards(cards:EventCard[],view:EventView,band:PriceBand,now:Date):EventCard[]{
 const today=Date.parse(now.toISOString().slice(0,10));
 const start=(e:EventRecord)=>Math.max(today,Date.parse(e.eventWindowStart!));
 const nearest=(c:EventCard)=>c.events.filter(e=>qualifyingUpcoming(e,c.ticker,now)).sort((a,b)=>start(a)-start(b)||(b.publishedAt??"").localeCompare(a.publishedAt??""))[0];
 const upcomingOrder=(a:EventCard,b:EventCard)=>{const ae=nearest(a),be=nearest(b);return (ae?start(ae):Infinity)-(be?start(be):Infinity)||(be?.publishedAt??"").localeCompare(ae?.publishedAt??"")||a.ticker.localeCompare(b.ticker);};
 const seen=new Set<string>();
 return cards.filter(c=>c.views.includes(view)&&bandMatches(c.price,band)&&(view==="REVIEW"||!c.historical))
 .sort((a,b)=>view==="UPCOMING"?upcomingOrder(a,b):view==="EARLY_VOLUME"?(b.momentum.relativeVolume??0)-(a.momentum.relativeVolume??0)||(b.momentum.averageDollarVolume20??0)-(a.momentum.averageDollarVolume20??0)||a.ticker.localeCompare(b.ticker):(b.radarScore??0)-(a.radarScore??0)||a.ticker.localeCompare(b.ticker))
 .filter(c=>{if(seen.has(c.ticker))return false;seen.add(c.ticker);return true;}).slice(0,view==="REVIEW"?100:view==="DAILY"||view==="WEEKLY"?20:10);
}
