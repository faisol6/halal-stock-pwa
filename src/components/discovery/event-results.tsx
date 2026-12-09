"use client";
import type {EventView,EventWatchResult} from "../../types/event-watch";
import {EventWatchCard} from "./event-watch-card";
import {ShortlistCard} from "./shortlist-card";
import {emptyCoverageText,eventWatchEmptyMessage} from "./event-watch-model";

const headings:Record<EventView,string>={DAILY:"หุ้นเด่นวันนี้",WEEKLY:"หุ้นเด่นสัปดาห์นี้",REVIEW:"ต้องตรวจเพิ่ม · รายการปัจจุบัน",UPCOMING:"หุ้นที่รอเหตุการณ์",EARLY_VOLUME:"หุ้นที่เริ่มมีแรงซื้อ",CONFIRMED:"หุ้นที่มีข่าวยืนยันแล้ว"};
export function EventResults({result,view,busy,onReview,onSelect,onAdd,onScanMore,onWeekly}:{result:EventWatchResult|null;view:EventView;busy:boolean;onReview:()=>void;onSelect:(ticker:string)=>void;onAdd:(ticker:string)=>void|Promise<void>;onScanMore?:()=>void;onWeekly?:()=>void}){
 if(!result)return <p className="mt-4 rounded-xl border border-white/10 p-4 text-sm text-slate-400">ยังไม่มีผลสแกนที่อ่านได้ กรุณาโหลดผลใหม่</p>;
 const review=view==="REVIEW",idle=result.progress.state==="IDLE";
 return <section className="mt-5" aria-label={headings[view]}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-base font-semibold text-slate-100">{headings[view]}</h4><span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-300">{idle?"ยังไม่ได้เริ่มสแกน":result.cards.length+" ตัว"}</span></div>
  {result.cards.length?<div className="mt-3 grid gap-3 md:grid-cols-2">{result.cards.map((card,i)=>card.shortlist?<ShortlistCard key={card.ticker} card={card} rank={i+1} onSelect={onSelect} onAdd={onAdd}/>:<EventWatchCard key={card.ticker} card={card} onSelect={onSelect} onAdd={onAdd}/>)}</div>:
   <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] p-5">
    <p className="text-sm font-medium text-slate-200">{idle?"เริ่มค้นหาหุ้นด้วยปุ่มสแกนด้านบน":review?"ยังไม่มีรายการข้อมูลปัจจุบันในช่วงราคานี้":"ยังไม่มีหุ้นผ่านเกณฑ์ในหมวดนี้"}</p>
    {!idle&&!review?<p className="mt-2 text-sm leading-6 text-slate-300">{emptyCoverageText(result,view)}</p>:null}
    {!idle?<p className="mt-2 text-xs leading-6 text-slate-400">{review?"ข้อมูลเก่าเก็บแยกไว้ด้านล่าง ไม่ใช่รายการหุ้นเด่น":"หุ้นที่ยังไม่พร้อมและข้อมูลย้อนหลัง แยกไว้ใน “ต้องตรวจเพิ่ม”"}</p>:null}
    {!review&&!idle?<div className="mt-3 flex flex-wrap gap-2">
     {onScanMore?<button disabled={busy} onClick={onScanMore} className="rounded-lg border border-emerald-300/30 px-3 py-2 text-xs text-emerald-200 disabled:opacity-50">สแกนต่อเนื่องอีก ~100 ตัว</button>:null}
     {view==="DAILY"&&onWeekly?<button disabled={busy} onClick={onWeekly} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-50">ดู “เด่นสัปดาห์นี้” (เกณฑ์ 7 วัน กว้างกว่า)</button>:null}
     <button disabled={busy} onClick={onReview} className="rounded-lg border border-sky-300/25 px-3 py-2 text-xs text-sky-200 disabled:opacity-50">ไปที่ “ต้องตรวจเพิ่ม” →</button>
    </div>:null}
    {!idle?<details className="mt-4 border-t border-white/10 pt-3 text-xs leading-6 text-slate-400"><summary className="cursor-pointer">ดูเงื่อนไขและสถานะข้อมูล</summary><p className="mt-2">{eventWatchEmptyMessage(result,null)}</p><p className="mt-2">รายการหลักต้องมีข่าวและราคาที่ใช้ได้ ตรวจ Halal ด้วยตนเองก่อนตัดสินใจ</p></details>:null}
   </div>}
  {review&&result.historicalCards.length>0?<details className="mt-4 rounded-xl border border-white/10 p-4 text-xs text-slate-400"><summary className="cursor-pointer">ข้อมูลย้อนหลัง {result.historicalCards.length} ตัว · ไม่ใช่หุ้นเด่น</summary><p className="mt-3 leading-6 text-amber-200">ราคาและหลักฐานอาจเก่า ต้องตรวจใหม่ก่อนใช้ตัดสินใจ</p><div className="mt-3 grid gap-3 md:grid-cols-2">{result.historicalCards.map(card=><details key={card.ticker} className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer leading-6"><span className="font-semibold text-sky-200">{card.ticker}</span> · {"ข้อมูลเดิม ต้องตรวจล่าสุด"}</summary><div className="mt-3"><EventWatchCard card={card} onSelect={onSelect} onAdd={onAdd}/></div></details>)}</div></details>:null}
 </section>;
}
