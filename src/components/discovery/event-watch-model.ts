import type {EventRecord,EventWatchResult,EventAction,EventProgress,EventView} from "../../types/event-watch.ts";
export const eventViewDescriptions:Record<EventView,string>={
 DAILY:"ข่าวเชิงบวกใน 24 ชั่วโมงล่าสุด + ราคาปิดวัน พร้อมแนวโน้มวัน/สัปดาห์/เดือน · สูงสุด 20 ตัว เรียงเพื่อศึกษา ไม่ใช่สัญญาณซื้อสด",
 WEEKLY:"ข่าวใน 7 วันล่าสุด หรือประกาศกำหนดเหตุการณ์ใน 7 วันข้างหน้า ใช้ราคาปิดวันและแนวโน้มวัน/สัปดาห์/เดือน · ตรวจ Halal ด้วยตนเอง · สูงสุด 20 ตัว กำหนดการยังไม่ทราบผล",
 UPCOMING:"มีเหตุการณ์ใน 30 วันข้างหน้าที่อ้างอิงประกาศได้ เช่น กำหนดรายงานผล — ยังไม่รู้ว่าผลจะดีหรือแย่",
 EARLY_VOLUME:"ปริมาณซื้อขายอย่างน้อย 1.5 เท่าค่าเฉลี่ย 20 วัน ราคายืนเหนือ EMA20 และบวกใน 5 วันไม่เกิน 15% — ใช้แท่งวันที่ปิดแล้ว ไม่ใช่สัญญาณสด",
 CONFIRMED:"พบข่าวเชิงบวกที่จับคู่กับบริษัทได้แล้ว เรียงตามคะแนนหลักฐาน — เปิดอ่านแหล่งข่าวและระดับการยืนยันในแต่ละใบ ข่าวดีไม่ได้รับประกันว่าราคาจะขึ้น",
 REVIEW:"หุ้นที่พบแต่ยังไม่ผ่านเกณฑ์ เช่น ราคา/ข่าวเก่า หรือยังไม่มีเหตุการณ์ที่ยืนยันได้ — ไม่ใช่หุ้นแนะนำเข้าซื้อ",
};
export function nextEventAction(state?:EventProgress["state"]):EventAction{
 return !state||["IDLE","COMPLETED","FAILED"].includes(state)?"start":state==="PAUSED"?"resume":"step";
}
export function eventFailureLabel(message:string){
 if(/EACCES|EPERM|network access denied/i.test(message))return "เครื่องที่รันระบบไม่มีสิทธิ์เชื่อมต่ออินเทอร์เน็ต ต้องแก้สิทธิ์ก่อนลองใหม่";
 if(/circuit/i.test(message))return "ระบบพักการเชื่อมต่อหลังดึงข้อมูลไม่สำเร็จ รอสักครู่แล้วลองข้อมูลที่ขาด";
 if(/429|rate.limit/i.test(message))return "แหล่งข้อมูลจำกัดจำนวนคำขอ กรุณารอแล้วลองใหม่";
 if(/timeout|timed out|budget/i.test(message))return "ดึงข้อมูลไม่ทันในเวลาที่กำหนด ลองข้อมูลที่ขาดได้";
 if(/network|fetch failed/i.test(message))return "เชื่อมต่อแหล่งข้อมูลไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่";
 return "ข้อมูลบางส่วนยังใช้ประเมินไม่ได้ เปิดรายละเอียดเพื่อดูสาเหตุ";
}
export const acceptEventResponse=(generation:number,current:number,aborted:boolean)=>generation===current&&!aborted;
export function eventWatchEmptyMessage(result:EventWatchResult|null,error:string|null){
 if(error)return error;
 if(!result||result.progress.state==="IDLE")return "ยังไม่ได้สแกน — กดค้นหาชุดแรก ระบบจะตรวจหุ้นนอก Watchlist เป็นชุด";
 if(result.progress.failed)return "ยังไม่มีหุ้นผ่านในมุมมองนี้ และมีข้อมูลบางส่วนที่ดึงไม่ได้ กด ‘ลองข้อมูลที่ขาด’ เพื่อตรวจใหม่";
 if(result.historicalCards.length)return "ข้อมูลที่บันทึกไว้เก่าแล้ว — กดเริ่มรอบใหม่เพื่อประเมินล่าสุด";
 return "ยังไม่มีหุ้นผ่านเกณฑ์ในมุมมอง/ช่วงราคานี้ ดู ‘ต้องตรวจเพิ่ม’ หรือค้นหาชุดถัดไป";
}
export function formatEventWindow(event:EventRecord){
 if(!event.eventWindowStart||!event.eventWindowEnd)return "วันที่ไม่ชัดเจน";
 if(event.datePrecision==="MONTH")return "ช่วงเดือน "+event.eventWindowStart.slice(0,7);
 if(event.datePrecision==="QUARTER")return "ช่วงไตรมาส "+event.eventWindowStart+" – "+event.eventWindowEnd;
 return event.eventWindowStart===event.eventWindowEnd?event.eventWindowStart:event.eventWindowStart+" – "+event.eventWindowEnd;
}
export function displayEventTime(value:string|null){
 if(!value||!Number.isFinite(Date.parse(value)))return "ไม่ทราบเวลา";
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value+" (วันที่ต้นฉบับ)";
 return new Date(value).toLocaleString("th-TH",{timeZone:"Asia/Bangkok",year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" เวลาไทย";
}
/** Plain explanation of an empty list: how much of the market was actually checked. */
export function emptyCoverageText(result:EventWatchResult,view:EventView,now=new Date()){
 const {cursor,total,updatedAt}=result.progress;
 const share=total?cursor/total*100:0;
 const what=view==="DAILY"?"ข่าวเชิงบวกใน 24 ชั่วโมงที่ผ่านเกณฑ์":view==="WEEKLY"?"ข่าวหรือกำหนดการใน 7 วันที่ผ่านเกณฑ์":"รายการที่ผ่านเกณฑ์ของหมวดนี้";
 const ageDays=(now.getTime()-Date.parse(updatedAt))/86_400_000;
 const window=view==="DAILY"?1:view==="WEEKLY"?7:30;
 // Saved scans age: news older than the tab's window no longer counts, whatever it said then.
 const stale=Number.isFinite(ageDays)&&ageDays>window?` · ผลสแกนล่าสุดเก่า ${Math.floor(ageDays)} วันแล้ว ข่าวในนั้นหมดอายุสำหรับหมวดนี้ — กด “เริ่มรอบใหม่” แล้วสแกนต่อเนื่องเพื่อดึงข่าวใหม่`:"";
 return `ตรวจไปแล้ว ${cursor.toLocaleString()} จาก ${total.toLocaleString()} บริษัท (${share.toFixed(1)}%) — ในส่วนที่ตรวจแล้วยังไม่มีตัวไหนมี${what}${share<50?" ส่วนที่เหลือยังไม่ได้ตรวจ จึงยังสรุปไม่ได้ว่าทั้งตลาดไม่มี":""}${stale}`;
}
