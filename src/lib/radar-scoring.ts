import type { CatalystAssessment } from "./catalyst-evidence.ts";
import type { HalalAssessment } from "./halal.ts";
import type { DiscoveryComponent, DiscoveryMetrics } from "../types/discovery.ts";
const clamp=(value:number)=>Math.max(0,Math.min(1,value));
// Event radar ranks market evidence only. Halal is reviewed manually by the user.
export function scoreMarketRadar(m:DiscoveryMetrics,news:CatalystAssessment){
 const recovering=(m.return5d??-1)>0&&(m.macdHistogram??-1)>=0;
 const deep=(m.drawdownFrom52WeekHighPct??0)<=-20;
 const structure=recovering?(deep?1:m.emaAlignment==="BULLISH"?.85:.5):0;
 const liquidity=clamp((m.averageDollarVolume20d??0)/5e6);
 const risk=m.atrPercent14===null?0:1-clamp(m.atrPercent14/20);
 const inputs:[string,number,number][]=[
  ["ข่าวและหลักฐานต้นทาง",30,news.negativeRisk?0:news.strength],
  ["ฐานราคาและการฟื้นตัว",25,structure],
  ["ปริมาณซื้อขาย",20,clamp(((m.relativeVolume??0)-.5)/1.5)],
  ["สภาพคล่องและความผันผวน",15,liquidity*risk],
  ["โมเมนตัม",10,m.emaAlignment==="BULLISH"&&(m.rsi14??0)>=50&&(m.rsi14??100)<75?1:.3],
 ];
 const components:DiscoveryComponent[]=inputs.map(([name,weight,ratio])=>({name,weight,score:Math.round(weight*clamp(ratio))}));
 if(news.negativeRisk)components.push({name:"ข่าวความเสี่ยง",weight:0,score:-25});
 const score=Math.max(0,components.reduce((sum,item)=>sum+item.score,0));
 const waitFor=news.negativeRisk?"รอตรวจข่าวความเสี่ยงให้ชัดเจน":(m.return5d??0)>15?"รอย่อและยืนได้ หลีกเลี่ยงการไล่ราคา":!recovering?"รอแรงซื้อกลับและการยืนเหนือฐานราคา":deep?"รอทดสอบฐานแล้วยืนได้ พร้อมปริมาณซื้อขายหนุน":"รอทดสอบแนวรับหรือ breakout ที่ยืนยันด้วยราคาปิด";
 return {score,components,waitFor};
}
export function scoreRadar(m:DiscoveryMetrics,halal:HalalAssessment,news:CatalystAssessment){
  const recovering=(m.return5d??-1)>0&&(m.macdHistogram??-1)>=0;
  const deep=(m.drawdownFrom52WeekHighPct??0)<=-20;
  const structure=recovering?(deep?1:m.emaAlignment==="BULLISH"?.85:.5):0;
  const financials=halal.criteria.filter((criterion)=>criterion.key!=="businessActivity"&&!criterion.informational);
  const evidence=financials.filter((criterion)=>criterion.status==="PASS"&&typeof criterion.value==="number").length/3;
  const liquidity=clamp((m.averageDollarVolume20d??0)/5e6);
  const risk=m.atrPercent14===null?0:1-clamp(m.atrPercent14/20);
  const inputs:[string,number,number][]=[
    ["ข่าว: เหตุการณ์ ความใหม่ แหล่งอ้างอิง",30,news.negativeRisk?0:news.strength],
    ["หลักฐานงบที่ใช้คัดกรอง Halal (ไม่ใช่มูลค่ากิจการ)",20,evidence],
    ["โครงสร้างราคา / สัญญาณฟื้นตัว",20,structure],
    ["ปริมาณซื้อขายยืนยัน",15,clamp(((m.relativeVolume??0)-.5)/1.5)],
    ["สภาพคล่องและความผันผวน",15,liquidity*risk],
  ];
  const components:DiscoveryComponent[]=inputs.map(([name,weight,ratio])=>({name,weight,score:Math.round(weight*clamp(ratio))}));
  if(news.negativeRisk)components.push({name:"หักความเสี่ยงจากข่าวลบ",weight:0,score:-25});
  const score=Math.max(0,components.reduce((sum,item)=>sum+item.score,0));
  const waitFor=news.negativeRisk?"รอประเมินผลข่าวลบและเงื่อนไขใหม่ก่อน":(m.return5d??0)>15?"ราคาวิ่งแรงแล้ว — รอสร้างฐานหรือย่อพร้อมแรงซื้อยืนยัน":!recovering?"รอราคาหยุดทำจุดต่ำใหม่และมีแรงซื้อยืนยัน":deep?"ย่อลึกและเริ่มฟื้น — ตรวจแนวรับ ปริมาณซื้อขาย และจุดตัดขาดทุนใน Analysis":"รอแท่งราคายืนยันแนวรับหรือ breakout และตรวจผลตอบแทนต่อความเสี่ยงใน Analysis";
  return {score,components,waitFor};
}
