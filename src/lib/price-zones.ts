import { buildTechnicalSnapshot } from "./indicators.ts";
import type { OhlcvBar } from "../types/market.ts";
export interface PriceZone {center:number;low:number;high:number;touches:number;evidence:string[];}
export type PriceZones={status:"insufficient";reason:string}|{status:"ready";referencePrice:number;asOf:string;atr:number;trend:"UP"|"DOWN"|"MIXED";supports:PriceZone[];resistances:PriceZone[];invalidation:number|null;method:string;};
const round=(value:number)=>Number(value.toFixed(value<1?4:2));
export function buildPriceZones(bars:OhlcvBar[],price:number):PriceZones{
  const invalid=()=>({status:"insufficient" as const,reason:"ต้องมีแท่งราคาจริงอย่างน้อย 50 แท่งที่เรียงเวลาและมี OHLC ถูกต้อง"});
  if(bars.length<50||!Number.isFinite(price)||price<=0||bars.some((bar,i)=>![bar.open,bar.high,bar.low,bar.close,bar.volume].every(Number.isFinite)||bar.low<=0||bar.high<bar.low||bar.close<bar.low||bar.close>bar.high||bar.open<bar.low||bar.open>bar.high||!Number.isFinite(Date.parse(bar.date))||(i>0&&Date.parse(bar.date)<=Date.parse(bars[i-1].date))))return invalid();
  const technical=buildTechnicalSnapshot(bars);if(technical.atr.status!=="ready"||technical.atr.value<=0)return invalid();
  const atr=technical.atr.value;const tolerance=Math.max(atr*.2,price*.001);
  type Observation={price:number;evidence:string;date:string};
  const lows:Observation[]=[];const highs:Observation[]=[];
  const stamp=(date:string)=>new Date(date).toLocaleString("th-TH-u-ca-gregory",{timeZone:"America/New_York",year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" เวลานิวยอร์ก";
  const observation=(value:number,date:string,label:string):Observation=>({price:value,date,evidence:`${label} ที่ $${round(value)} · ${stamp(date)}`});
  // Confirm each pivot with two bars on either side; never invent future pivots.
  for(let i=2;i<bars.length-2;i++){
    const neighbors=[bars[i-2],bars[i-1],bars[i+1],bars[i+2]];
    if(neighbors.every((bar)=>bar.low>=bars[i].low)&&neighbors.some((bar)=>bar.low>bars[i].low))lows.push(observation(bars[i].low,bars[i].date,"จุดต่ำเฉพาะบริเวณ: แท่งข้างเคียง 2 แท่งทั้งซ้ายและขวาไม่ต่ำกว่าจุดนี้"));
    if(neighbors.every((bar)=>bar.high<=bars[i].high)&&neighbors.some((bar)=>bar.high<bars[i].high))highs.push(observation(bars[i].high,bars[i].date,"จุดสูงเฉพาะบริเวณ: แท่งข้างเคียง 2 แท่งทั้งซ้ายและขวาไม่สูงกว่าจุดนี้"));
  }
  for(const length of new Set([20,60,bars.length])){if(length>bars.length)continue;const window=bars.slice(-length);const low=window.reduce((a,b)=>a.low<b.low?a:b);const high=window.reduce((a,b)=>a.high>b.high?a:b);lows.push(observation(low.low,low.date,`ราคาต่ำสุดใน ${length} แท่งล่าสุด`));highs.push(observation(high.high,high.date,`ราคาสูงสุดใน ${length} แท่งล่าสุด`));}
  function zones(values:Observation[],support:boolean){
    const eligible=values.filter((item)=>support?item.price<price-tolerance:item.price>price+tolerance).sort((a,b)=>support?b.price-a.price:a.price-b.price);
    const groups:Observation[][]=[];
    const bounds=(g:Observation[])=>{const prices=g.map((item)=>item.price);const center=prices.reduce((a,b)=>a+b,0)/prices.length;const margin=Math.min(tolerance,center*.02);return {center,low:Math.min(...prices)-margin,high:Math.max(...prices)+margin};};
    for(const item of eligible){
      const group=groups.at(-1);const combined=group?[...group,item]:[item];const b=bounds(combined);
      // Bound the entire cluster, not just its gap to the previous pivot.
      if(group&&Math.abs(group.at(-1)!.price-item.price)<=tolerance*2&&b.high-b.low<=Math.min(atr,b.center*.08))group.push(item);else groups.push([item]);
    }
    const output:PriceZone[]=[];
    for(const g of groups){const b=bounds(g);const candidate={center:round(b.center),low:round(Math.max(.0001,b.low)),high:round(b.high),touches:new Set(g.map((item)=>item.date)).size,evidence:[...new Set(g.map((item)=>item.evidence))]};const previous=output.at(-1);
      if(previous&&(support?candidate.high>=previous.low:candidate.low<=previous.high))continue;
      output.push(candidate);if(output.length===3)break;
    }
    return output;
  }
  const supports=zones(lows,true),resistances=zones(highs,false);
  const ema20=technical.ema20.status==="ready"?technical.ema20.value:price;const ema50=technical.ema50.status==="ready"?technical.ema50.value:price;
  const trend=price<ema20&&ema20<ema50?"DOWN":price>ema20&&ema20>ema50?"UP":"MIXED";
  const stop=supports.length?supports.at(-1)!.low-atr*.5:null;
  return {status:"ready",referencePrice:round(price),asOf:bars.at(-1)!.date,atr:round(atr),trend,supports,resistances,invalidation:stop!==null&&stop>0&&(price-stop)/price<=.2?round(stop):null,method:"ใช้จุดต่ำ/สูงเทียบ 2 แท่งข้างเคียง และจุดสูง/ต่ำในประวัติ · ขยายเป็นช่วงด้วย ATR (ความผันผวนเฉลี่ย) จำกัดความกว้างไม่เกิน 8% ของระดับนั้น · ไม่ใช่การยืนยันว่าราคาจะกลับตัว"};
}
