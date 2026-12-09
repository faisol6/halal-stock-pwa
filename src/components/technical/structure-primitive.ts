import type {IPrimitivePaneRenderer,IPrimitivePaneView,ISeriesPrimitive,SeriesAttachedParameter,Time,UTCTimestamp} from "lightweight-charts";
import type {ChartStructure} from "../../lib/chart-structure.ts";
import type {ChartPattern} from "../../lib/chart-patterns.ts";
import {CHANNEL_NAME,type TrendChannel} from "../../lib/trend-channel.ts";
import type {StructureLayers} from "./structure-model.ts";

export interface ChartOverlays {
 patterns:ChartPattern[];
 buyZones:{supports:{low:number;high:number}[];resistances:{low:number;high:number}[]}|null;
 channel?:TrendChannel|null;
}
type DrawLayers=Pick<StructureLayers,"zones"|"trendLines">&Partial<Pick<StructureLayers,"patterns"|"buyZones"|"channel">>;
const money=(value:number)=>`$${value.toFixed(value<1?4:2)}`;

// Native canvas primitive follows chart pan, zoom and device pixel ratio.
// No autoscale contribution: distant zones must not compress the candles.
export class StructurePrimitive implements ISeriesPrimitive<Time>{
 private attachment:SeriesAttachedParameter<Time>|null=null;
 private data:ChartStructure|null=null;
 private overlays:ChartOverlays={patterns:[],buyZones:null};
 private layers:DrawLayers={zones:false,trendLines:false};
 private readonly views:IPrimitivePaneView[]=[
  {zOrder:()=>"bottom",renderer:()=>({draw:target=>this.draw(target,"zones")})},
  {zOrder:()=>"top",renderer:()=>({draw:target=>this.draw(target,"lines")})},
 ];
 attached(parameter:SeriesAttachedParameter<Time>){this.attachment=parameter;}
 detached(){this.attachment=null;}
 paneViews(){return this.views;}
 setData(data:ChartStructure|null,layers:DrawLayers,overlays?:ChartOverlays){this.data=data;this.layers=layers;this.overlays=overlays??{patterns:[],buyZones:null};this.attachment?.requestUpdate();}
 private draw(target:Parameters<IPrimitivePaneRenderer["draw"]>[0],kind:"zones"|"lines"){
  const attachment=this.attachment,data=this.data;
  if(!attachment||!data)return;
  const x=(date:string)=>attachment.chart.timeScale().timeToCoordinate(Math.floor(Date.parse(date)/1000) as UTCTimestamp);
  const y=(price:number)=>attachment.series.priceToCoordinate(price);
  target.useMediaCoordinateSpace(({context:ctx,mediaSize})=>{
   ctx.save();
   if(kind==="zones"&&this.layers.buyZones&&this.overlays.buyZones){
    // Daily buy zones from the checklist, as full-width horizontal bands.
    const bands=[...this.overlays.buyZones.supports.map((zone,i)=>({...zone,label:`โซนรับ ${i+1}`,fill:"rgba(56,189,248,.10)",stroke:"rgba(56,189,248,.55)",text:"#7dd3fc"})),
     ...this.overlays.buyZones.resistances.map((zone,i)=>({...zone,label:`แนวต้าน ${i+1}`,fill:"rgba(251,191,36,.08)",stroke:"rgba(251,191,36,.5)",text:"#fcd34d"}))];
    const visible=bands.flatMap(band=>{
     const top=y(band.high),bottom=y(band.low);
     return top===null||bottom===null||bottom<0||top>mediaSize.height?[]:[{...band,top,bottom}];
    }).sort((a,b)=>a.top-b.top);
    for(const band of visible){
     ctx.fillStyle=band.fill;ctx.fillRect(0,band.top,mediaSize.width,Math.max(2,band.bottom-band.top));
     ctx.strokeStyle=band.stroke;ctx.strokeRect(0,band.top,mediaSize.width,Math.max(2,band.bottom-band.top));
    }
    // Stack labels top-to-bottom so nearby bands never print on top of each other.
    let lastLabel=-Infinity;
    for(const band of visible){
     const labelY=Math.max(12,band.top-4,lastLabel+13);
     lastLabel=labelY;
     const text=`${band.label} ${money(band.low)}–${money(band.high)}`;
     ctx.font="bold 11px sans-serif";
     const width=ctx.measureText?ctx.measureText(text).width:text.length*6;
     ctx.fillStyle="rgba(11,15,22,.8)";ctx.fillRect(4,labelY-11,width+8,14);
     ctx.fillStyle=band.text;ctx.fillText(text,8,labelY);
    }
   }
   const channel=this.overlays.channel;
   if(kind==="zones"&&this.layers.channel&&channel){
    // Regression channel: shaded band, red upper edge, green lower edge, dashed middle.
    const a=x(channel.from),b=x(channel.to);
    const pts=[y(channel.upperStart),y(channel.upperEnd),y(channel.lowerEnd),y(channel.lowerStart),y(channel.midStart),y(channel.midEnd)];
    if(a!==null&&b!==null&&pts.every(p=>p!==null)){
     const [us,ue,le,ls,ms,me]=pts as number[];
     ctx.fillStyle="rgba(167,139,250,.08)";
     ctx.beginPath();ctx.moveTo(a,us);ctx.lineTo(b,ue);ctx.lineTo(b,le);ctx.lineTo(a,ls);ctx.closePath();ctx.fill();
     ctx.lineWidth=1.5;
     ctx.strokeStyle="rgba(251,113,133,.9)";ctx.beginPath();ctx.moveTo(a,us);ctx.lineTo(b,ue);ctx.stroke();
     ctx.strokeStyle="rgba(52,211,153,.9)";ctx.beginPath();ctx.moveTo(a,ls);ctx.lineTo(b,le);ctx.stroke();
     ctx.setLineDash([6,5]);ctx.strokeStyle="rgba(167,139,250,.85)";ctx.beginPath();ctx.moveTo(a,ms);ctx.lineTo(b,me);ctx.stroke();ctx.setLineDash([]);
     const text=`${CHANNEL_NAME[channel.direction]} · ราคาอยู่ ${channel.positionPct}%`;
     ctx.font="bold 11px sans-serif";
     const width=ctx.measureText?ctx.measureText(text).width:text.length*6;
     const left=Math.max(4,Math.min(a+6,mediaSize.width-width-12));
     ctx.fillStyle="rgba(11,15,22,.8)";ctx.fillRect(left-4,Math.max(2,ls+6),width+8,16);
     ctx.fillStyle="#c4b5fd";ctx.fillText(text,left,Math.max(14,ls+18));
    }
   }
   if(kind==="zones"&&this.layers.zones){
    // Only currently unbroken zones, at most three of each type.
    for(const side of ["DEMAND","SUPPLY"] as const){
     const zones=data.zones.filter(z=>z.kind===side&&z.brokenAt===null).slice(-3);
     for(const zone of zones){
      const start=x(zone.confirmedAt),top=y(zone.high),bottom=y(zone.low);
      if(start===null||top===null||bottom===null||bottom<0||top>mediaSize.height)continue;
      const left=Math.max(0,start),width=mediaSize.width-left;
      if(width<=0)continue;
      ctx.fillStyle=side==="DEMAND"?"rgba(52,211,153,.09)":"rgba(251,113,133,.09)";
      ctx.fillRect(left,top,width,Math.max(1,bottom-top));
      ctx.strokeStyle=side==="DEMAND"?"rgba(52,211,153,.45)":"rgba(251,113,133,.45)";
      ctx.strokeRect(left,top,width,Math.max(1,bottom-top));
      ctx.font="10px sans-serif";ctx.fillStyle=side==="DEMAND"?"#6ee7b7":"#fda4af";
      ctx.fillText((side==="DEMAND"?"โซนแรงซื้อ ":"โซนแรงขาย ")+zone.low.toFixed(2)+"–"+zone.high.toFixed(2),left+6,Math.max(12,top+13));
     }
    }
   }
   if(kind==="lines"&&this.layers.trendLines){
    ctx.setLineDash([5,4]);ctx.lineWidth=1.5;
    for(const line of data.trendLines){
     const a=x(line.from),b=x(line.to),ya=y(line.fromPrice),yb=y(line.toPrice);
     if(a===null||b===null||ya===null||yb===null)continue;
     ctx.strokeStyle=line.direction==="UP"?"#7dd3fc":"#fda4af";
     ctx.beginPath();ctx.moveTo(a,ya);ctx.lineTo(b,yb);ctx.stroke();
    }
    ctx.setLineDash([]);
   }
   if(kind==="lines"&&this.layers.patterns){
    // Auto-drawn pattern lines, labelled in Thai at their right end.
    for(const pattern of this.overlays.patterns){
     for(const line of pattern.lines){
      const a=x(line.from),b=x(line.to),ya=y(line.fromPrice),yb=y(line.toPrice);
      if(a===null||b===null||ya===null||yb===null)continue;
      ctx.lineWidth=2;
      ctx.setLineDash(line.role==="NECKLINE"?[6,4]:[]);
      ctx.strokeStyle=line.role==="SUPPORT"?"#34d399":line.role==="RESISTANCE"?"#fb7185":"#fbbf24";
      ctx.beginPath();ctx.moveTo(a,ya);ctx.lineTo(b,yb);ctx.stroke();
     }
     const label=pattern.lines[0];
     const lx=label?x(label.to):null,ly=label?y(label.toPrice):null;
     if(lx!==null&&ly!==null){
      ctx.setLineDash([]);ctx.font="bold 11px sans-serif";
      const text=pattern.name,width=ctx.measureText?ctx.measureText(text).width:text.length*7;
      const left=Math.min(Math.max(4,lx-width-6),mediaSize.width-width-8);
      ctx.fillStyle="rgba(11,15,22,.85)";ctx.fillRect(left-4,ly-26,width+8,16);
      ctx.fillStyle="#f8fafc";ctx.fillText(text,left,ly-14);
     }
    }
    ctx.setLineDash([]);
   }
   ctx.restore();
  });
 }
}
