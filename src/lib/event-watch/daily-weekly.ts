import type {EventEvidence,EventCard,ShortlistPeriod} from "../../types/event-watch.ts";
import {assessCatalysts} from "../catalyst-evidence.ts";
import {buildPriceZones} from "../price-zones.ts";
import {buildDiscoveryMetrics} from "../discovery-metrics.ts";
import {scoreMarketRadar} from "../radar-scoring.ts";
import {closedResearchBars,realResearchSnapshot,buildResearchContext} from "./research-context.ts";
import {measureEarlyMomentum} from "./early-momentum.ts";

// EOD research has its own dated snapshot policy, independent of live trading gates.
export function buildShortlistCard(e:EventEvidence,card:EventCard,period:ShortlistPeriod,now:Date):EventCard|null{
 const day=86400000;
 if(!e.history.data||!realResearchSnapshot(e.history.meta,now,5*day)||e.news.data===null||!realResearchSnapshot(e.news.meta,now,day))return null;
 const observedAt=new Date(Math.min(now.getTime(),Date.parse(e.history.meta.fetchedAt)));
 const bars=closedResearchBars(e.history.data,observedAt);
 const momentum=measureEarlyMomentum(e.history.data,observedAt,closedResearchBars);
 const last=bars.at(-1);
 if(!last||momentum.reviewReasons.length||now.getTime()-Date.parse(last.date)>5*day)return null;
 const allNews=assessCatalysts(e.news.data,e.ticker,now);
 if(allNews.negativeRisk)return null;
 const newsWindowHours=period==="DAILY"?24:168;
 const articles=(e.news.data??[]).filter(n=>{const age=now.getTime()-Date.parse(n.publishedAt);return age>=0&&age<=newsWindowHours*3600000;});
 const news=assessCatalysts(articles,e.ticker,now);
 const today=now.toISOString().slice(0,10),end=new Date(now.getTime()+7*86400000).toISOString().slice(0,10);
 const upcoming=period==="WEEKLY"&&realResearchSnapshot(e.events.meta,now,day)?card.events.filter(event=>event.ticker===e.ticker&&event.issuerAttribution&&!event.reviewReasons.length&&event.lifecycle==="SCHEDULED"&&event.outcome==="UNKNOWN"&&event.publishedAt!==null&&now.getTime()-Date.parse(event.publishedAt)>=0&&now.getTime()-Date.parse(event.publishedAt)<=90*86400000&&event.eventWindowStart!==null&&event.eventWindowEnd!==null&&event.eventWindowStart>=today&&event.eventWindowEnd<=end&&event.eventWindowEnd>=event.eventWindowStart):[];
 if(news.strength<=0&&!upcoming.length)return null;
 const zones=buildPriceZones(bars.slice(-252),last.close);
 // Do not invent an entry or a target when history has no usable level.
 if(zones.status!=="ready"||!zones.supports.length||!zones.resistances.length)return null;
 const ranking=scoreMarketRadar(buildDiscoveryMetrics(bars),news);
 const reasons=[news.strength>0?`พบข่าวเหตุการณ์เชิงบวกใน ${newsWindowHours===24?"24 ชั่วโมง":"7 วัน"}ล่าสุด`:"มีประกาศกำหนดเหตุการณ์ภายใน 7 วัน — ยังไม่ทราบผล",
  `โครงสร้างรายวัน: ${zones.trend==="UP"?"ขาขึ้น":zones.trend==="DOWN"?"ขาลง — ต้องรอการยืนยัน":"ผสม — ยังไม่เป็นแนวโน้มชัด"}`,
  momentum.relativeVolume===null?"ยังไม่มีตัวเลขปริมาณเปรียบเทียบ":`ปริมาณซื้อขาย ${momentum.relativeVolume.toFixed(2)} เท่าค่าเฉลี่ย 20 วัน`];
 const risks=["ต้องตรวจ spread และสภาพคล่องก่อนตัดสินใจ",...(last.close<1?["หุ้นต่ำกว่า $1: ตรวจ dilution, reverse split และสภาพคล่อง"]:[]),...(e.history.meta.status==="STALE_CACHE"||e.history.meta.errorReason?["ใช้ราคาปิดย้อนหลังที่บันทึกไว้ อาจไม่ใช่วันล่าสุด"]:[]),"ใช้ราคาปิดวัน ไม่ใช่ราคาปัจจุบัน ต้องตรวจราคาก่อนตัดสินใจ",...(e.news.meta.status==="STALE_CACHE"||e.news.meta.errorReason?["แหล่งข่าวดึงล่าสุดไม่สำเร็จ ใช้ข่าวย้อนหลังจากการตรวจครั้งล่าสุด อาจขาดข่าวใหม่"]:[])];
 return {...card,historical:false,price:zones.referencePrice,priceTime:last.date,momentum,reasons:[],risks,views:[period],events:upcoming,newsEvidence:news.events,sourceMeta:[e.history.meta,e.news.meta,e.events.meta],radarScore:ranking.score,
  shortlist:{basis:"DAILY_CLOSE",context:buildResearchContext(bars,observedAt),period,newsWindowHours,score:ranking.score,reasons,waitFor:ranking.waitFor.replaceAll("ใน Analysis","โดยดูโซนและความเสี่ยง"),generatedAt:now.toISOString(),zones}};
}
