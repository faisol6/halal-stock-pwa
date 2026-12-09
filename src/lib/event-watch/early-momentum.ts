import {calculateEma} from "../indicators.ts";
import type {OhlcvBar} from "../../types/market.ts";
import type {MomentumResult} from "../../types/event-watch.ts";
const nyDayFormatter=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
export const nyDate=(date:Date)=>nyDayFormatter.format(date);
export function closedDailyBars(bars:OhlcvBar[],now:Date):OhlcvBar[]{
 const today=nyDate(now);return bars.filter(b=>Number.isFinite(Date.parse(b.date))&&Date.parse(b.date)<=now.getTime()&&nyDate(new Date(b.date))<today);
}
export function measureEarlyMomentum(bars:OhlcvBar[],now:Date,closeBars:(bars:OhlcvBar[],now:Date)=>OhlcvBar[]=closedDailyBars):MomentumResult{
 const empty:MomentumResult={eligible:false,relativeVolume:null,return5d:null,ema20:null,averageDollarVolume20:null,closedBarTime:null,reviewReasons:[]};
 let prior=-Infinity;
 for(const b of bars){
 const time=Date.parse(b.date);
 if(!Number.isFinite(time)||time<=prior||time>now.getTime()||![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||Math.min(b.open,b.low,b.close)<=0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||b.volume<0)return {...empty,reviewReasons:["แท่งราคาผิดรูปแบบ ซ้ำ เรียงผิด หรือมาจากอนาคต"]};
 prior=time;
 }
 const closed=closeBars(bars,now);
 if(closed.length<60)return {...empty,reviewReasons:["ต้องมีแท่งรายวันที่ปิดแล้วอย่างน้อย 60 แท่ง"]};
 const last=closed.at(-1)!;const prev20=closed.slice(-21,-1);
 const mean=prev20.reduce((n,b)=>n+b.volume,0)/20;
 const rv=mean>0?last.volume/mean:null;
 const ret=(last.close/closed.at(-6)!.close-1)*100;
 const ema=calculateEma(closed.map(b=>b.close),20);
 const dollars=prev20.every(b=>b.volume>0)?prev20.reduce((n,b)=>n+b.volume*b.close,0)/20:null;
 const discontinuity=closed.some((b,i)=>i>0&&Math.abs(b.close/closed[i-1].close-1)>=.5);
 const reviewReasons=[...(rv===null||dollars===null?["ประเมินปริมาณซื้อขาย/สภาพคล่องไม่ได้"]:[]),...(discontinuity?["ราคามีช่องกระโดดมาก ต้องตรวจ split หรือ corporate action"]:[])];
 return {eligible:!reviewReasons.length&&rv!==null&&rv>=1.5&&ret>0&&ret<=15+1e-9&&ema.status==="ready"&&last.close>ema.value,relativeVolume:rv,return5d:ret,ema20:ema.status==="ready"?ema.value:null,averageDollarVolume20:dollars,closedBarTime:last.date,reviewReasons};
}
