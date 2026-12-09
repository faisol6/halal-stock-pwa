"use client";

import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  LineSeries,
  type ISeriesMarkersPluginApi,
  type UTCTimestamp,
  HistogramSeries,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";

import type {TerminalApiClient} from "../../services/http/terminal-api-client";
import {StructurePrimitive,type ChartOverlays} from "./structure-primitive";
import {analyzeHistorySnapshot,initialLayers,simpleLayers,structureMarkers,trendSummary,type StructureLayers} from "./structure-model";
import {detectChartPatterns,type ChartPattern} from "../../lib/chart-patterns";
import {detectTrendChannel} from "../../lib/trend-channel";
import {ChannelCard} from "./channel-card";
import {summarizeMomentum} from "../../lib/momentum-bars";
import {MomentumCard} from "./momentum-card";
import {TrendTimeframes} from "./trend-timeframes";
import {chartRequestFor,CHART_VIEW_LABEL} from "./chart-range";

import type { DataSourceMeta } from "../../types/data-source";
import type { OhlcvBar } from "../../types/market";
import { type ChartView } from "./chart-range";
import { toCandlestickSeries, toVolumeSeries } from "./chart-series";

const views: ChartView[] = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y"];
const VIEW_LABEL = CHART_VIEW_LABEL;
const MODE_KEY = "halal-stock-terminal.chart-mode";
const SIZE_KEY = "halal-stock-terminal.chart-size";
type ChartSize = "normal" | "large";
const SIZE_CLASS: Record<ChartSize, string> = { normal: "h-[520px]", large: "h-[78vh] min-h-[560px]" };
const zoomButton = "rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10";
type ChartMode = "simple" | "technical";
const PATTERN_TONE = { UP: "border-emerald-300/30 bg-emerald-300/5", DOWN: "border-rose-300/30 bg-rose-300/5", NEUTRAL: "border-white/10 bg-white/5" } as const;

interface CrosshairReadout {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface InteractivePriceChartProps {
  ticker?: string;
  client?: TerminalApiClient;
  analysisEnabled?: boolean;
  now?: Date;
  bars: OhlcvBar[];
  meta: DataSourceMeta;
  view: ChartView;
  onViewChange: (view: ChartView) => void;
  /** Patterns found on the closed bars, for the pattern guide. */
  onPatternsChange?: (patterns: ChartPattern[]) => void;
}

function formatTime(time: Time): string {
  if (typeof time === "number") return new Date(time * 1_000).toLocaleString("th-TH");
  if (typeof time === "string") return time;
  return `${time.year}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}`;
}

export function InteractivePriceChart({ bars, meta, view, onViewChange, ticker, client, analysisEnabled=true, now, onPatternsChange }: InteractivePriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [size,setSizeState]=useState<ChartSize>(()=>{
    if(typeof window==="undefined")return "normal";
    try{return localStorage.getItem(SIZE_KEY)==="large"?"large":"normal";}catch{return "normal";}
  });
  const setSize=(next:ChartSize)=>{setSizeState(next);try{localStorage.setItem(SIZE_KEY,next);}catch{/* storage may be unavailable */}};
  const [fullscreen,setFullscreen]=useState(false);
  useEffect(()=>{
    const sync=()=>setFullscreen(document.fullscreenElement===wrapperRef.current&&wrapperRef.current!==null);
    document.addEventListener("fullscreenchange",sync);
    return()=>document.removeEventListener("fullscreenchange",sync);
  },[]);
  const toggleFullscreen=()=>{
    if(document.fullscreenElement)void document.exitFullscreen();
    else void wrapperRef.current?.requestFullscreen?.().catch(()=>{ /* not allowed: keep the normal view */ });
  };
  // Zoom keeps the right edge (latest bars) in place; factor < 1 zooms in.
  const zoom=(factor:number)=>{
    const scale=chartRef.current?.timeScale();
    const range=scale?.getVisibleLogicalRange();
    if(!scale||!range)return;
    const span=Math.max(10,(range.to-range.from)*factor);
    scale.setVisibleLogicalRange({from:range.to-span,to:range.to});
  };
  const chartRef = useRef<IChartApi | null>(null);
  const candlesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const primitiveRef = useRef<StructurePrimitive|null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time>|null>(null);
  const indicatorRefs = useRef<ISeriesApi<"Line">[]>([]);
  const [mode,setModeState]=useState<ChartMode>(()=>{
    if(typeof window==="undefined")return "simple";
    try{return localStorage.getItem(MODE_KEY)==="technical"?"technical":"simple";}catch{return "simple";}
  });
  const [layers,setLayers]=useState<StructureLayers>(()=>mode==="simple"?simpleLayers:initialLayers);
  const setMode=(next:ChartMode)=>{setModeState(next);setLayers(next==="simple"?simpleLayers:initialLayers);try{localStorage.setItem(MODE_KEY,next);}catch{/* storage may be unavailable */}};
  const [showFrames,setShowFrames]=useState(false);
  const [analysisTime]=useState(()=>new Date());
  const interval=chartRequestFor(view).interval;
  const structure=useMemo(()=>analyzeHistorySnapshot(bars,interval,meta,now??analysisTime),[bars,interval,meta,now,analysisTime]);
  const summary=trendSummary(structure,meta);
  const overlayReady=analysisEnabled&&summary.usable&&structure.status==="ready";
  const toggle=(layer:keyof StructureLayers)=>setLayers(current=>({...current,[layer]:!current[layer]}));
  // Patterns come from closed bars only (structure.bars), never from a still-forming candle.
  const patterns=useMemo(()=>overlayReady?detectChartPatterns(structure.bars):[],[overlayReady,structure]);
  const momentum=useMemo(()=>overlayReady?summarizeMomentum(structure.bars):null,[overlayReady,structure]);
  const channel=useMemo(()=>overlayReady?detectTrendChannel(structure.bars):null,[overlayReady,structure]);
  useEffect(()=>{onPatternsChange?.(patterns);},[patterns,onPatternsChange]);
  const [buyZones,setBuyZones]=useState<ChartOverlays["buyZones"]>(null);
  useEffect(()=>{
    if(!ticker)return;
    const controller=new AbortController();
    fetch(`/api/live/levels?${new URLSearchParams({symbol:ticker,mode:"swing"})}`,{signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then((body:{zones?:{status:string;supports?:{low:number;high:number}[];resistances?:{low:number;high:number}[]}}|null)=>{
        const zones=body?.zones;
        setBuyZones(zones?.status==="ready"?{supports:zones.supports??[],resistances:zones.resistances??[]}:null);
      })
      .catch(()=>{ /* zones are optional on the chart */ });
    return()=>controller.abort();
  },[ticker]);
  const [readout, setReadout] = useState<CrosshairReadout | null>(null);
  const candlesticks = useMemo(() => toCandlestickSeries(bars), [bars]);
  const volumes = useMemo(() => toVolumeSeries(bars), [bars]);
  const insufficient = candlesticks.status === "insufficient" || volumes.status === "insufficient";

  useEffect(() => {
    const container = containerRef.current;
    if (!container || insufficient) return;

    const chart = createChart(container, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#0b0f16" }, textColor: "#8291aa" },
      grid: { vertLines: { color: "rgba(148,163,184,.06)" }, horzLines: { color: "rgba(148,163,184,.08)" } },
      rightPriceScale: { borderColor: "rgba(148,163,184,.15)" },
      timeScale: { borderColor: "rgba(148,163,184,.15)", timeVisible: true, secondsVisible: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      handleScroll: { pressedMouseMove: true, mouseWheel: true, horzTouchDrag: true, vertTouchDrag: false },
      crosshair: { vertLine: { labelBackgroundColor: "#0ea5e9" }, horzLine: { labelBackgroundColor: "#0ea5e9" } },
    });
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399",
      downColor: "#fb7185",
      wickUpColor: "#34d399",
      wickDownColor: "#fb7185",
      borderVisible: false,
      priceScaleId: "right",
    });
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    const primitive=new StructurePrimitive();
    candleSeries.attachPrimitive(primitive);
    primitiveRef.current=primitive;
    markersRef.current=createSeriesMarkers(candleSeries,[],{autoScale:false});
    indicatorRefs.current=["#38bdf8","#fbbf24","#c4b5fd","#94a3b8"].map(color=>chart.addSeries(LineSeries,{
      color,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,
      autoscaleInfoProvider:()=>null,
    }));
    candleSeries.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.28 } });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.76, bottom: 0 } });

    const crosshair = (param: MouseEventParams<Time>) => {
      if (!param.time) return setReadout(null);
      const candle = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
      const volume = param.seriesData.get(volumeSeries) as HistogramData<Time> | undefined;
      if (!candle || !("open" in candle)) return setReadout(null);
      setReadout({
        time: formatTime(param.time),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: volume && "value" in volume ? volume.value : null,
      });
    };
    chart.subscribeCrosshairMove(crosshair);

    chartRef.current = chart;
    candlesRef.current = candleSeries;
    volumeRef.current = volumeSeries;

    return () => {
      chart.unsubscribeCrosshairMove(crosshair);
      markersRef.current?.detach();
      candleSeries.detachPrimitive(primitive);
      chart.remove();
      markersRef.current=null;
      primitiveRef.current=null;
      indicatorRefs.current=[];
      chartRef.current = null;
      candlesRef.current = null;
      volumeRef.current = null;
    };
  }, [insufficient]);

  useEffect(() => {
    if (candlesticks.status !== "ready" || volumes.status !== "ready") return;
    candlesRef.current?.setData(candlesticks.data);
    volumeRef.current?.setData(volumes.data);
    chartRef.current?.timeScale().fitContent();
  }, [candlesticks, volumes]);

  useEffect(()=>{
    primitiveRef.current?.setData(overlayReady?structure:null,layers,{patterns,buyZones,channel});
    const momentumMarkers=overlayReady&&layers.momentum&&momentum?momentum.bars.slice(-12).map(bar=>({
      time:Math.floor(Date.parse(bar.date)/1000) as UTCTimestamp,
      position:bar.direction==="UP"?"belowBar" as const:"aboveBar" as const,
      shape:"circle" as const,size:0.6,
      color:bar.direction==="UP"?"#fbbf24":"#f97316",
      text:`⚡${bar.atrMultiple}x`,
    })):[];
    markersRef.current?.setMarkers([...(overlayReady?structureMarkers(structure,layers):[]),...momentumMarkers].sort((a,b)=>a.time-b.time));
    const points=[structure.lines.ema9,structure.lines.ema20,structure.lines.ema50,structure.lines.vwap];
    indicatorRefs.current.forEach((series,index)=>{
      series.setData(overlayReady?points[index].map(point=>({time:Math.floor(Date.parse(point.date)/1000) as UTCTimestamp,value:point.value})):[]);
      series.applyOptions({visible:layers.ema&&overlayReady});
    });
  },[structure,layers,overlayReady,insufficient,patterns,buyZones,channel,momentum]);

  if (insufficient) {
    return (
      <div className="grid h-48 place-items-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">
        Insufficient data / ข้อมูลไม่เพียงพอ (ต้องมีอย่างน้อย 2 แท่ง)
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={`interactive-price-chart min-w-0 max-w-full rounded-xl border border-white/7 bg-[#0b0f16] ${fullscreen?"flex h-screen flex-col overflow-y-auto":"overflow-hidden"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/7 px-3 py-2">
        <div className="flex flex-wrap gap-1" aria-label="Chart range / ช่วงเวลากราฟ">
          {views.map((candidate) => (
            <button
              key={candidate}
              type="button"
              onClick={() => onViewChange(candidate)}
              aria-pressed={candidate === view}
              className={`rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wide transition ${candidate === view ? "bg-sky-400/18 text-sky-200" : "text-slate-500 hover:bg-white/5 hover:text-slate-300"}`}
            >
              {VIEW_LABEL[candidate].short}
            </button>
          ))}
        </div>
        <div className="flex rounded-lg border border-white/10 p-0.5 text-[11px]" role="group" aria-label="โหมดกราฟ">
          {(["simple","technical"] as const).map(value=><button key={value} type="button" aria-pressed={mode===value} onClick={()=>setMode(value)} className={`rounded-md px-2.5 py-1 ${mode===value?"bg-white/10 font-bold text-white":"text-slate-500"}`}>{value==="simple"?"แบบง่าย":"แบบเทคนิค"}</button>)}
        </div>
      </div>
      <div className="min-h-8 border-b border-white/5 px-3 py-2 text-[11px] text-slate-400" aria-live="polite">
        {readout ? `${readout.time} · เปิด ${readout.open.toFixed(2)} · สูงสุด ${readout.high.toFixed(2)} · ต่ำสุด ${readout.low.toFixed(2)} · ปิด ${readout.close.toFixed(2)} · ปริมาณซื้อขาย ${readout.volume?.toLocaleString("en-US") ?? "—"}` : `กำลังดู ${VIEW_LABEL[view].plain} · เลื่อนเมาส์บนกราฟเพื่อดูราคาของแต่ละแท่ง`}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/5 px-3 py-2" aria-label="ชั้นวิเคราะห์กราฟ">
        {(mode==="simple"
          ?[{key:"buyZones",label:"โซนรับ / แนวต้าน"},{key:"channel",label:"กรอบแนวโน้ม"},{key:"momentum",label:"⚡ แท่งโมเมนตัม"},{key:"patterns",label:"รูปแบบกราฟอัตโนมัติ"}] as const
          :[{key:"buyZones",label:"โซนรับ / แนวต้าน"},{key:"channel",label:"กรอบแนวโน้ม"},{key:"momentum",label:"⚡ แท่งโมเมนตัม"},{key:"patterns",label:"รูปแบบกราฟ"},{key:"zones",label:"โซนแรงซื้อ-ขาย"},{key:"structure",label:"ทะลุ / กลับตัว"},{key:"divergence",label:"RSI ขัดแย้ง"},{key:"ema",label:interval==="1d"?"เส้นเฉลี่ย EMA":"เส้นเฉลี่ย EMA / VWAP"},{key:"trendLines",label:"เส้น Swing"}] as const
        ).map(item=><button key={item.key} type="button" aria-pressed={layers[item.key]} onClick={()=>toggle(item.key)} className={`rounded-md border px-2 py-1 text-[11px] ${layers[item.key]?"border-sky-400/30 bg-sky-400/10 text-sky-200":"border-white/7 text-slate-500"}`}>{item.label}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/5 px-3 py-2" aria-label="ซูมและขนาดกราฟ">
        <button type="button" className={zoomButton} onClick={()=>zoom(0.7)} aria-label="ซูมเข้า">＋ ซูมเข้า</button>
        <button type="button" className={zoomButton} onClick={()=>zoom(1.4)} aria-label="ซูมออก">－ ซูมออก</button>
        <button type="button" className={zoomButton} onClick={()=>chartRef.current?.timeScale().scrollToRealTime()}>ล่าสุด</button>
        <button type="button" className={zoomButton} onClick={()=>chartRef.current?.timeScale().fitContent()}>ดูทั้งหมด</button>
        <span className="ml-auto flex gap-1.5">
          {fullscreen?null:<div className="flex rounded-lg border border-white/10 p-0.5 text-[11px]" role="group" aria-label="ขนาดกราฟ">
            {(["normal","large"] as const).map(value=><button key={value} type="button" aria-pressed={size===value} onClick={()=>setSize(value)} className={`rounded-md px-2 py-0.5 ${size===value?"bg-white/10 font-bold text-white":"text-slate-500"}`}>{value==="normal"?"ปกติ":"ใหญ่"}</button>)}
          </div>}
          <button type="button" className={zoomButton} onClick={toggleFullscreen}>{fullscreen?"ออกจากเต็มจอ (Esc)":"⛶ เต็มจอ"}</button>
        </span>
      </div>
      <div ref={containerRef} className={`w-full shrink-0 ${fullscreen?"h-[calc(100vh-170px)] min-h-[420px]":SIZE_CLASS[size]}`} role="img" aria-label={`กราฟแท่งเทียน ${bars.length} แท่ง`} />
      <div className="space-y-3 border-t border-white/5 p-3 text-xs leading-relaxed">
        {!analysisEnabled?<p className="text-amber-300">รอข้อมูลของหุ้น/ช่วงเวลาที่เลือก · พักชั้นวิเคราะห์ไว้ก่อน</p>:!summary.usable?<p className="text-amber-300">ไม่มีข้อมูลจริงสำหรับชั้นวิเคราะห์</p>:structure.status!=="ready"?<p className="text-slate-400">{structure.reason}</p>:<>
          <div className="rounded-lg bg-white/5 p-3">
            <p className="text-sm text-slate-100">แนวโน้ม<strong>ระยะสั้น</strong>ในกราฟ {VIEW_LABEL[view].short} นี้: <strong className={summary.label==="ขาขึ้น"?"text-emerald-300":summary.label==="ขาลง"?"text-rose-300":"text-amber-200"}>{summary.label}</strong></p>
            <p className="mt-1 text-slate-400">เป็นคนละเรื่องกับ “ภาพใหญ่” ในแผงโซนรับด้านบนซึ่งดูรายสัปดาห์ — หุ้นอาจเด้งขึ้นระยะสั้นทั้งที่ภาพใหญ่ยังเป็นขาลง ให้ยึดภาพใหญ่ก่อนเสมอ · {summary.quality}</p>
          </div>
          {(layers.channel&&channel)||(layers.momentum&&momentum)?<div className="grid gap-3 lg:grid-cols-2">{layers.channel&&channel?<ChannelCard channel={channel} barLabel="แท่ง"/>:null}{layers.momentum&&momentum?<MomentumCard summary={momentum}/>:null}</div>:null}
          {layers.patterns?<div>
            <p className="text-sm font-bold text-white">รูปแบบกราฟที่ระบบตีให้อัตโนมัติ</p>
            {patterns.length?<div className="mt-2 grid gap-2 md:grid-cols-2">{patterns.map(pattern=><div key={pattern.kind} className={`rounded-lg border p-3 ${PATTERN_TONE[pattern.bias]}`}>
              <p className="text-sm font-bold text-white">{pattern.name}</p>
              <p className="mt-0.5 text-[11px] text-slate-300">สถานะ: {pattern.statusText}</p>
              <p className="mt-1 text-slate-300">{pattern.meaning}</p>
            </div>)}</div>:<p className="mt-1 text-slate-400">ยังไม่พบรูปแบบที่ชัดเจนในกราฟช่วงนี้ — ลองเปลี่ยนช่วงเวลาเป็น 3 เดือนหรือ 6 เดือน</p>}
            <p className="mt-2 text-[11px] text-slate-500">ลากจากจุดกลับตัวที่ยืนยันแล้ว (ต่ำ/สูงกว่า 2 แท่งซ้ายและขวา) เส้นเขียว = แนวรับ · เส้นแดง = แนวต้าน · เส้นประเหลือง = เส้นคอ · รูปแบบกราฟเป็นการตีความ หลายครั้งไม่เป็นไปตามตำรา ใช้ประกอบเท่านั้น</p>
          </div>:null}
          {mode==="technical"?<p className="text-[11px] text-slate-500">คำนวณจากแท่งปิดถึง {structure.asOf?new Date(structure.asOf).toLocaleString("th-TH",{timeZone:"Asia/Bangkok"}):"—"} · {structure.signals.length?"ลูกศรแสดงสัญญาณล่าสุด 8 จุด เป็นจุดที่เงื่อนไขเกิด ไม่ใช่จุดซื้อ/ขายอัตโนมัติ":"ยังไม่พบสัญญาณทะลุ/กลับตัวที่ยืนยันในช่วงนี้"}</p>:null}
          <details className="text-slate-400"><summary className="cursor-pointer text-slate-300">กราฟนี้อ่านยังไง (สำหรับมือใหม่)</summary><ul className="mt-2 space-y-1.5 leading-5">
            <li>• <span className="text-emerald-300">แท่งเขียว</span> = ช่วงเวลานั้นราคาปิดสูงกว่าตอนเปิด (ขึ้น) · <span className="text-rose-300">แท่งแดง</span> = ปิดต่ำกว่าตอนเปิด (ลง) · ไส้เทียนบน/ล่างคือราคาสูงสุด/ต่ำสุดในช่วงนั้น</li>
            <li>• แท่งเล็กด้านล่างคือ <strong>ปริมาณซื้อขาย</strong> แท่งสูงผิดปกติ = มีคนซื้อขายเยอะ มักเกิดตอนมีข่าวหรือราคาเคลื่อนแรง</li>
            <li>• <span className="text-sky-300">แถบฟ้า “โซนรับ”</span> = บริเวณที่ราคาเคยหยุดลงแล้วเด้งในอดีต (จากกราฟรายวัน) · <span className="text-amber-300">แถบเหลือง “แนวต้าน”</span> = บริเวณที่ราคาเคยขึ้นไม่ผ่าน</li>
            <li>• แต่ละปุ่มเวลาเปลี่ยนว่า 1 แท่งคือกี่นาที/วัน — ถ้าจะดูภาพกว้าง ใช้ 3 เดือนขึ้นไป</li>
            {mode==="technical"?<li>• ลูกศร “ทะลุขึ้น/หลุดลง” = ราคาปิดผ่านจุดสูง/ต่ำเดิม · “กลับตัวขึ้น/ลง” = ทะลุสวนทิศเดิมครั้งแรก · “แรงซื้ออ่อน/แรงขายอ่อน” = ราคาไปต่อแต่ RSI ไม่ตาม · เส้นฟ้า/เหลือง/ม่วง = เส้นเฉลี่ย 9/20/50 แท่ง</li>:<li>• อยากเห็นลูกศรสัญญาณและเส้นเฉลี่ย ให้กด “แบบเทคนิค” ด้านบนขวา</li>}
          </ul></details>
        </>}
        {ticker&&client&&analysisEnabled&&mode==="technical"?<button type="button" aria-expanded={showFrames} onClick={()=>setShowFrames(value=>!value)} className="rounded-md border border-white/10 px-2 py-1 text-sky-200">{showFrames?"ซ่อน":"ดู"}แนวโน้มหลายกรอบเวลา</button>:null}
        <details className="text-[11px] text-slate-500"><summary className="cursor-pointer text-slate-400">สูตรที่ใช้ (สำหรับคนที่อยากรู้ละเอียด)</summary><div className="mt-2 space-y-1">
          <p>Demand/Supply: ฐาน 1 แท่งก่อนแรงส่ง body ≥ 1.2 ATR14 และ volume ≥ 1.5 เท่าค่าเฉลี่ย 20 แท่งก่อนหน้า แสดงเฉพาะโซนที่ยังไม่ถูกปิดทะลุ พร้อมเผื่อ 0.1 ATR</p>
          <p>BOS: ราคาปิดทะลุ Swing ที่มีแท่งปิดยืนยันซ้าย/ขวาด้านละ 2 แท่ง; CHoCH: ทะลุในทิศตรงข้ามการทะลุครั้งก่อน แสดงที่แท่งยืนยัน ไม่ย้อนป้ายไปยอด/ฐานเดิม</p>
          <p>Bull RSI: ราคาทำฐานต่ำลงแต่ RSI14 สูงขึ้น; Bear RSI: ยอดราคาสูงขึ้นแต่ RSI ต่ำลง ต่างกันอย่างน้อย 3 จุด ห่างกัน 5–60 แท่ง และรอ Pivot ยืนยัน 2 แท่ง</p>
          <p><span className="text-sky-300">EMA9</span> · <span className="text-amber-300">EMA20</span> · <span className="text-violet-300">EMA50</span> · VWAP รีเซ็ตตามวันตลาดนิวยอร์ก เฉพาะกราฟระหว่างวัน เส้น Swing เชื่อม Pivot ที่ยืนยันแล้ว ไม่ลากทำนายอนาคต</p>
          <p>ใช้เฉพาะแท่งที่ปิดแล้ว ณ เวลาดึงข้อมูล ต้องอัปเดตกราฟก่อนยืนยันแท่งใหม่ เวลาใต้กราฟคือต้นแท่งตาม provider ไม่ใช่เวลาซื้อขาย</p>
          <p>เป็นสูตรของระบบ ไม่ใช่สูตร GTPro และยังไม่มีผลทดสอบรับรองความแม่นยำ · ข้อมูลเก่าใช้ดูย้อนหลังเท่านั้น · ตรวจ Halal ด้วยตนเองก่อนตัดสินใจ</p>
        </div></details>
      </div>
      {showFrames&&ticker&&client&&analysisEnabled?<TrendTimeframes key={ticker} ticker={ticker} client={client}/>:null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 px-3 py-2 text-[10px] text-slate-600">
        <span>ลากเพื่อเลื่อน · หมุนลูกกลิ้งหรือปุ่ม ＋/－ เพื่อซูม · ลากแกนราคาเพื่อยืด/หด · บีบนิ้วบนจอสัมผัส</span>
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="hover:text-slate-300">Charts by TradingView Lightweight Charts ↗</a>
      </div>
    </div>
  );
}
