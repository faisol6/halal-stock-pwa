import type {MarketInterval,OhlcvBar} from "../types/market.ts";
import {closedDailyBars} from "./event-watch/early-momentum.ts";

export interface StructureSignal {
 kind:"BOS"|"CHoCH"|"DIVERGENCE";direction:"UP"|"DOWN";
 time:string;origin:string;price:number;level:number;reason:string;
}
export interface StructureZone {
 kind:"DEMAND"|"SUPPLY";origin:string;confirmedAt:string;low:number;high:number;brokenAt:string|null;
}
export interface StructureLine {from:string;to:string;fromPrice:number;toPrice:number;direction:"UP"|"DOWN";}
export interface IndicatorPoint {date:string;value:number;}
export interface ChartStructure {
 status:"ready"|"insufficient";reason:string|null;asOf:string|null;bars:OhlcvBar[];
 trend:"UP"|"DOWN"|"MIXED"|"UNKNOWN";signals:StructureSignal[];zones:StructureZone[];
 trendLines:StructureLine[];lines:{ema9:IndicatorPoint[];ema20:IndicatorPoint[];ema50:IndicatorPoint[];vwap:IndicatorPoint[]};
}
const nyDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const minutes:Record<Exclude<MarketInterval,"1d">,number>={"1m":1,"5m":5,"15m":15};
const empty=(reason:string):ChartStructure=>({status:"insufficient",reason,asOf:null,bars:[],trend:"UNKNOWN",signals:[],zones:[],trendLines:[],lines:{ema9:[],ema20:[],ema50:[],vwap:[]}});

// A signal's time is when it becomes observable, never its earlier pivot time.
// Append-only tests enforce this contract for fixed input candles.
export function analyzeChartStructure(input:OhlcvBar[],interval:MarketInterval,now:Date):ChartStructure{
 if(input.some((b,i)=>!Number.isFinite(Date.parse(b.date))||(i>0&&Date.parse(b.date)<=Date.parse(input[i-1].date))||
  ![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<=0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||b.volume<0))return empty("แท่งราคาซ้ำ เรียงผิด หรือ OHLC ไม่สมบูรณ์");
 const bars=interval==="1d"?closedDailyBars(input,now):input.filter(b=>Date.parse(b.date)+minutes[interval]*60000<=now.getTime());
 if(bars.length<20)return {...empty("ต้องมีแท่งที่ปิดแล้วอย่างน้อย 20 แท่ง"),bars,asOf:bars.at(-1)?.date??null};
 const lines:ChartStructure["lines"]={ema9:[],ema20:[],ema50:[],vwap:[]};
 const emas=[bars[0].close,bars[0].close,bars[0].close],periods=[9,20,50],keys=["ema9","ema20","ema50"] as const;
 const atrs:number[]=[],rsis:(number|null)[]=[];
 let gain=0,loss=0,atr=0,session="",pv=0,volume=0;
 for(let i=0;i<bars.length;i++){
  const b=bars[i],prev=bars[i-1];
  for(let p=0;p<3;p++){
   if(i>0)emas[p]+=(b.close-emas[p])*2/(periods[p]+1);
   if(i>=periods[p]-1)lines[keys[p]].push({date:b.date,value:emas[p]});
  }
  const tr=prev?Math.max(b.high-b.low,Math.abs(b.high-prev.close),Math.abs(b.low-prev.close)):b.high-b.low;
  atr=i<14?atr+tr/14:(atr*13+tr)/14;atrs.push(i>=13?atr:0);
  if(i>0){const change=b.close-prev.close;
   if(i<=14){gain+=Math.max(change,0)/14;loss+=Math.max(-change,0)/14;}
   else {gain=(gain*13+Math.max(change,0))/14;loss=(loss*13+Math.max(-change,0))/14;}
  }
  rsis.push(i<14?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss));
  if(interval!=="1d"){
   const day=nyDay.format(new Date(b.date));if(session!==day){session=day;pv=0;volume=0;}
   pv+=(b.high+b.low+b.close)/3*b.volume;volume+=b.volume;
   if(volume>0)lines.vwap.push({date:b.date,value:pv/volume});
  }
 }
 type Pivot={index:number;price:number;rsi:number|null};
 const highs:Pivot[]=[],lows:Pivot[]=[],signals:StructureSignal[]=[],zones:StructureZone[]=[];
 const broken=new Set<string>();let direction:"UP"|"DOWN"|null=null;
 for(let i=0;i<bars.length;i++){
  const b=bars[i],buffer=atrs[i]*.1;
  // Pivots require two completed neighbours on the right.
  if(i>=4){const k=i-2,neighbors=[bars[k-2],bars[k-1],bars[k+1],b];
   for(const side of ["HIGH","LOW"] as const){
    const high=side==="HIGH",price=high?bars[k].high:bars[k].low;
    if(!neighbors.every(n=>high?n.high<price:n.low>price))continue;
    const list=high?highs:lows,prior=list.at(-1),pivot={index:k,price,rsi:rsis[k]};
    if(prior&&k-prior.index>=5&&k-prior.index<=60&&prior.rsi!==null&&pivot.rsi!==null&&
      (high?price>prior.price&&pivot.rsi<prior.rsi-3:price<prior.price&&pivot.rsi>prior.rsi+3)){
     signals.push({kind:"DIVERGENCE",direction:high?"DOWN":"UP",time:b.date,origin:bars[k].date,price:b.close,level:price,reason:high?"ราคาทำยอดสูงขึ้น แต่ RSI ทำยอดต่ำลง":"ราคาทำฐานต่ำลง แต่ RSI ทำฐานสูงขึ้น"});
    }
    list.push(pivot);
   }
  }
  for(const [pivot,side] of [[highs.at(-1),"UP"],[lows.at(-1),"DOWN"]] as const){
   if(!pivot||atrs[i]<=0)continue;
   const id=side+":"+pivot.index;
   if(!broken.has(id)&&(side==="UP"?b.close>pivot.price+buffer:b.close<pivot.price-buffer)){
    signals.push({kind:direction!==null&&direction!==side?"CHoCH":"BOS",direction:side,time:b.date,origin:bars[pivot.index].date,price:b.close,level:pivot.price,reason:"ราคาปิดทะลุ Swing ที่ยืนยันแล้ว พร้อมระยะเผื่อ 0.1 ATR"});
    direction=side;broken.add(id);
   }
  }
  for(const zone of zones)if(zone.brokenAt===null&&(zone.kind==="DEMAND"?b.close<zone.low-buffer:b.close>zone.high+buffer))zone.brokenAt=b.date;
  if(i<20||atrs[i-1]<=0)continue;
  const base=bars[i-1],mean=bars.slice(i-20,i).reduce((n,v)=>n+v.volume,0)/20;
  const body=b.close-b.open,impulse=Math.abs(body)>=1.2*atrs[i-1]&&mean>0&&b.volume>=1.5*mean;
  if(!impulse)continue;
  const up=body>0;
  if(!(up?b.close>base.high+buffer:b.close<base.low-buffer))continue;
  const low=up?base.low:Math.min(base.open,base.close),high=up?Math.max(base.open,base.close):base.high;
  if(high<=low||high-low>1.5*atrs[i-1])continue;
  zones.push({kind:up?"DEMAND":"SUPPLY",origin:base.date,confirmedAt:b.date,low,high,brokenAt:null});
 }
 const trendLines:StructureLine[]=[];
 for(const [list,side] of [[lows,"UP"],[highs,"DOWN"]] as const){
  const a=list.at(-2),b=list.at(-1);
  if(a&&b&&(side==="UP"?b.price>a.price:b.price<a.price))trendLines.push({from:bars[a.index].date,to:bars[b.index].date,fromPrice:a.price,toPrice:b.price,direction:side});
 }
 const last=bars.at(-1)!,ema20=lines.ema20.at(-1)?.value,ema50=lines.ema50.at(-1)?.value;
 const trend=ema20===undefined||ema50===undefined?"UNKNOWN":last.close>ema20&&ema20>ema50?"UP":last.close<ema20&&ema20<ema50?"DOWN":"MIXED";
 return {status:"ready",reason:null,asOf:last.date,bars,trend,signals,zones,trendLines,lines};
}
