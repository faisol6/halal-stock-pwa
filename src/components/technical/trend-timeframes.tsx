"use client";

import {useEffect,useState} from "react";
import type {TerminalApiClient} from "../../services/http/terminal-api-client";
import type {DataEnvelope} from "../../types/data-source";
import type {MarketInterval,MarketRange,OhlcvBar} from "../../types/market";
import {analyzeHistorySnapshot,trendSummary} from "./structure-model";

const frames:{interval:MarketInterval;range:MarketRange;label:string}[]=[
 {interval:"1m",range:"1d",label:"1 นาที"},
 {interval:"5m",range:"5d",label:"5 นาที"},
 {interval:"15m",range:"1mo",label:"15 นาที"},
 {interval:"1d",range:"1y",label:"รายวัน"},
];
type FrameResult={envelope:DataEnvelope<OhlcvBar[]>|null;error:boolean};
export function TrendTimeframes({ticker,client}:{ticker:string;client:Pick<TerminalApiClient,"getHistory">}){
 const [state,setState]=useState<{ticker:string;rows:Partial<Record<MarketInterval,FrameResult>>}>({ticker:"",rows:{}});
 useEffect(()=>{
  const controller=new AbortController();
  const bounded=AbortSignal.any([controller.signal,AbortSignal.timeout(20_000)]);
  for(const frame of frames){
   client.getHistory(ticker,frame.interval,frame.range,bounded).then(envelope=>{
    if(controller.signal.aborted)return;
    setState(previous=>({ticker,rows:{...(previous.ticker===ticker?previous.rows:{}),[frame.interval]:{envelope,error:false}}}));
   }).catch(()=>{
    if(controller.signal.aborted)return;
    setState(previous=>({ticker,rows:{...(previous.ticker===ticker?previous.rows:{}),[frame.interval]:{envelope:null,error:true}}}));
   });
  }
  return()=>controller.abort();
 },[ticker,client]);
 return <div className="border-t border-white/7 p-3">
  <p className="mb-2 text-xs font-semibold text-slate-300">แนวโน้มหลายกรอบเวลา · {ticker}</p>
  <div className="grid grid-cols-2 gap-2">
   {frames.map(frame=>{
    const row=state.ticker===ticker?state.rows[frame.interval]:undefined;
    const structure=row?.envelope?.data?analyzeHistorySnapshot(row.envelope.data,frame.interval,row.envelope.meta,new Date()):null;
    const summary=structure&&row?.envelope?trendSummary(structure,row.envelope.meta):null;
    return <div key={frame.interval} className="rounded-lg border border-white/7 bg-white/2 p-2.5">
     <p className="text-[10px] text-slate-500">{frame.label}</p>
     <p className={`mt-1 text-xs font-semibold ${summary?.usable&&structure?.trend==="UP"?"text-emerald-300":summary?.usable&&structure?.trend==="DOWN"?"text-rose-300":"text-slate-300"}`}>{summary?.label??(row?"โหลดไม่ได้":"กำลังโหลด…")}</p>
     {summary?<p className="mt-1 text-[10px] text-slate-500">{summary.quality}</p>:null}
     {summary?.usable&&structure?.asOf?<p className="mt-1 text-[9px] text-slate-500">แท่งปิด {new Date(structure.asOf).toLocaleString("th-TH",{timeZone:"Asia/Bangkok"})}</p>:null}
    </div>;
   })}
  </div>
  <p className="mt-2 text-[10px] leading-relaxed text-slate-500">แต่ละช่องดึงกราฟของกรอบเวลานั้นจริง ไม่อนุมานจากกราฟเดียว · ขาขึ้น = ราคาปิด &gt; EMA20 &gt; EMA50; ขาลงใช้เงื่อนไขกลับกัน ไม่ใช่คำสั่งซื้อขาย</p>
 </div>;
}
