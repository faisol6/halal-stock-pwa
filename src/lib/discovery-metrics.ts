import type { DiscoveryMetrics } from "../types/discovery.ts";
import type { OhlcvBar } from "../types/market.ts";
import { buildTechnicalSnapshot } from "./indicators.ts";

const finite=(value:number)=>Number.isFinite(value);
const percent=(current:number,base:number)=>base>0&&finite(current)&&finite(base)?((current/base)-1)*100:null;

export function buildDiscoveryMetrics(dailyBars:OhlcvBar[],intradayBars:OhlcvBar[]=[]):DiscoveryMetrics{
  const valid=dailyBars.filter((bar)=>[bar.open,bar.high,bar.low,bar.close,bar.volume].every(finite));
  const latest=valid.at(-1);const recent20=valid.slice(-20);const technical=buildTechnicalSnapshot(valid);
  const averageDollarVolume20d=recent20.length===20&&recent20.every((bar)=>bar.close>0&&bar.volume>0)?recent20.reduce((sum,bar)=>sum+bar.close*bar.volume,0)/20:null;
  const priorVolume=valid.slice(-21,-1);const averagePriorVolume=priorVolume.length===20&&priorVolume.every((bar)=>bar.volume>0)?priorVolume.reduce((sum,bar)=>sum+bar.volume,0)/20:null;
  const relativeVolume=latest&&latest.volume>0&&averagePriorVolume&&averagePriorVolume>0?latest.volume/averagePriorVolume:null;
  const highWindow=valid.slice(-252);const high52=highWindow.length===252?Math.max(...highWindow.map((bar)=>bar.high)):null;
  const drawdownFrom52WeekHighPct=latest&&high52?percent(latest.close,high52):null;
  const atrPercent14=latest&&latest.close>0&&technical.atr.status==="ready"?technical.atr.value/latest.close*100:null;
  const referenceClose=latest?.close??null;const opening=intradayBars[0]?.open??latest?.open??null;
  const dailyPrevious=intradayBars.length?referenceClose:valid.at(-2)?.close??null;
  const gapPercent=opening!==null&&dailyPrevious!==null?percent(opening,dailyPrevious):null;
  const priorHighs=valid.slice(-21,-1);const breakoutBase=priorHighs.length===20?Math.max(...priorHighs.map((bar)=>bar.high)):null;
  const breakoutPercent20d=latest&&breakoutBase?percent(latest.close,breakoutBase):null;
  const return5d=latest&&valid.length>=6?percent(latest.close,valid.at(-6)!.close):null;
  const return20d=latest&&valid.length>=21?percent(latest.close,valid.at(-21)!.close):null;
  const emaValues=[technical.ema9,technical.ema20,technical.ema50];
  let emaAlignment:DiscoveryMetrics["emaAlignment"]=null;
  if(emaValues.every((item)=>item.status==="ready")){
    const [ema9,ema20,ema50]=emaValues.map((item)=>item.status==="ready"?item.value:0);
    emaAlignment=ema9>ema20&&ema20>ema50?"BULLISH":ema9<ema20&&ema20<ema50?"BEARISH":"MIXED";
  }
  const rsi14=technical.rsi.status==="ready"?technical.rsi.value:null;
  const macdHistogram=technical.macd.status==="ready"?technical.macd.histogram:null;
  const values={averageDollarVolume20d,relativeVolume,drawdownFrom52WeekHighPct,atrPercent14,gapPercent,breakoutPercent20d,return5d,return20d,emaAlignment,rsi14,macdHistogram};
  const missing=Object.entries(values).filter(([,value])=>value===null).map(([key])=>key);
  return {...values,dataComplete:missing.length===0,missing};
}
