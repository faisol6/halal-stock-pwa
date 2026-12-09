import type { Catalyst } from "../types/news.ts";
import { headlineTone } from "./news-risk.ts";

export interface CatalystEvidence {
  headline:string; source:string; sourceUrl:string; publishedAt:string;
  eventType:string; direction:"POSITIVE"|"NEGATIVE"|"NEUTRAL";
  confidence:"OFFICIAL"|"REPORTED"|"UNCONFIRMED";
  relevance:string; contribution:number;
}
export interface CatalystAssessment { strength:number; negativeRisk:boolean; events:CatalystEvidence[]; }

export function assessCatalysts(items:Catalyst[],ticker:string,now:Date):CatalystAssessment {
  const seen=new Set<string>(); const events:CatalystEvidence[]=[];
  for(const item of items){
    const age=(now.getTime()-Date.parse(item.publishedAt))/3_600_000;
    if(!item.tickers.some((symbol)=>symbol.toUpperCase()===ticker)||!Number.isFinite(age)||age<0||age>168)continue;
    let host:string;try{const url=new URL(item.sourceUrl);if(!["https:","http:"].includes(url.protocol))continue;host=url.hostname.toLowerCase();}catch{continue;}
    const text=`${item.headline} ${item.summary}`.toLowerCase();
    const key=item.headline.toLowerCase().replace(/[^a-z0-9]/g,"");if(seen.has(key))continue;seen.add(key);
    const uncertain=/\b(may|might|could|rumou?rs?|speculat\w*|reportedly|in talks|expected|expects|upcoming|plans to|seeks|aims to|awaits?|awaiting|pending|scheduled|tomorrow|next month|next week)\b|\?/.test(text);
    const negative=/\b(offering|diluti\w*|rejected|rejects|recall\w*|failed|fails|failure|terminated|bankrupt\w*)\b|misses? (primary|endpoint|earnings)|cuts? (guidance|outlook)/.test(text);
    let eventType="COMMENTARY";let relevance="บทความทั่วไป — ยังไม่มีเหตุการณ์ยืนยันที่กฎตรวจพบ";let magnitude=0;
    if(/\b(fda|food and drug administration)\b/.test(text)&&/\b(approves|approved|clears|cleared|rejected|rejects)\b|\b(receives?|received|grants?|granted|wins?|won|obtains?|obtained|secures?|secured)\b.{0,40}\b(approval|clearance)\b/.test(text)){eventType="FDA_DECISION";magnitude=1;relevance="การตัดสินใจของหน่วยงานกำกับ — ตรวจชื่อยาและข้อบ่งใช้จากต้นฉบับ";}
    else if(/\b(trial|phase [123]|phase iii|clinical)\b/.test(text)&&/\b(meets?|met|positive|successful|failed|fails)\b/.test(text)){eventType="CLINICAL_RESULT";magnitude=.9;relevance="ผลทดลองทางคลินิก — ไม่ใช่การอนุมัติให้จำหน่ายยา";}
    else if(/\b(invests?|investment|funding)\b/.test(text)&&/\b(announc\w*|invests|secured|closes|completed|will invest)\b/.test(text)){eventType="INVESTMENT";magnitude=.85;relevance="ประกาศลงทุน — ตรวจขนาดเงินลงทุน เงื่อนไข และ dilution";}
    else if(/\b(partner\w*|collaboration|alliance)\b/.test(text)&&/\b(announc\w*|signed|signs|enters|expands|partner|partners|partnered)\b/.test(text)){eventType="PARTNERSHIP";magnitude=.8;relevance="ความร่วมมือทางธุรกิจ — ยังต้องตรวจมูลค่าสัญญาและผลต่อรายได้";}
    else if(/\b(contract|purchase order|backlog)\b/.test(text)&&/\b(wins?|awarded|secures?|signed|signs)\b/.test(text)){eventType="CONTRACT";magnitude=.85;relevance="สัญญาหรือคำสั่งซื้อ — ตรวจมูลค่า ระยะเวลา และเงื่อนไขยกเลิก";}
    else if(/\b(guidance|outlook|earnings|quarterly results)\b/.test(text)&&/\b(raises|raised|beats?|cuts?|misses)\b/.test(text)){eventType="EARNINGS_GUIDANCE";magnitude=.85;relevance="ผลประกอบการหรือแนวโน้ม — ตรวจตัวเลขเทียบคาดการณ์";}
    else if(/\b(launches|launched|unveils|unveiled)\b/.test(text)){eventType="PRODUCT_LAUNCH";magnitude=.6;relevance="ประกาศสินค้า — ยังไม่ยืนยันยอดขายในอนาคต";}
    // Shared headline rules (also used by the buy-zone checklist) so both pages agree.
    const tone=headlineTone(item.headline);
    const pricePressure=tone.signal==="NEGATIVE_PRICE_ACTION"&&age<=72;
    if(negative||tone.signal==="NEGATIVE_EVENT"){eventType="MATERIAL_RISK";relevance=`พบความเสี่ยงจากข่าว${tone.matched.length?` (${tone.matched.join(", ")})`:""} — ต้องตรวจผลกระทบก่อนพิจารณาเข้า`;}
    else if(pricePressure&&magnitude===0){eventType="PRICE_PRESSURE";relevance="รายงานราคาร่วงแรงใน 3 วัน — ยังมีแรงขาย ไม่ใช่ข่าวดี";}
    const official=host==="sec.gov"||host.endsWith(".sec.gov")||host==="fda.gov"||host.endsWith(".fda.gov");
    const confidence=uncertain?"UNCONFIRMED":official?"OFFICIAL":"REPORTED";
    const direction=eventType==="MATERIAL_RISK"||eventType==="PRICE_PRESSURE"?"NEGATIVE":magnitude>0&&!uncertain?"POSITIVE":"NEUTRAL";
    const decay=age<=24?1:age<=72?.7:.35;
    events.push({headline:item.headline,source:item.source,sourceUrl:item.sourceUrl,publishedAt:item.publishedAt,eventType,direction,confidence,relevance,contribution:direction==="POSITIVE"?magnitude*decay*(official?1:.8):0});
  }
  events.sort((a,b)=>Number(b.direction==="NEGATIVE")-Number(a.direction==="NEGATIVE")||b.contribution-a.contribution||b.publishedAt.localeCompare(a.publishedAt));
  const negativeRisk=events.some((item)=>item.direction==="NEGATIVE");
  return {strength:negativeRisk?0:Math.max(0,...events.map((item)=>item.contribution)),negativeRisk,events:events.slice(0,3)};
}
