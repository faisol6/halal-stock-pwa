import {eventViews,priceBands} from "../../types/event-watch.ts";
import {isSameOriginRequest} from "./same-origin.ts";
import type {EventAction,EventView,PriceBand} from "../../types/event-watch.ts";
type Service={snapshot:(view:EventView,band:PriceBand)=>Promise<unknown>;run:(action:EventAction,size:number)=>Promise<unknown>;};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export function createEventWatchHandlers(service:Service){
 return {GET:async(request:Request)=>{
 try{const params=new URL(request.url).searchParams;const view=params.get("view")??"UPCOMING",band=params.get("band")??"ALL";
 if(!eventViews.includes(view as EventView)||!priceBands.includes(band as PriceBand))return json({error:"Invalid event view/price band"},400);
 return json(await service.snapshot(view as EventView,band as PriceBand));
 }catch{return json({error:"อ่านผลที่บันทึกไว้ไม่สำเร็จ ข้อมูลเดิมยังถูกเก็บไว้"},500);}
 },POST:async(request:Request)=>{
 try{
 if(!isSameOriginRequest(request))return json({error:"Cross-origin mutation rejected"},403);
 const text=await request.text();if(text.length>8192)return json({error:"Request too large"},400);
 let body:unknown;try{body=JSON.parse(text);}catch{return json({error:"Invalid JSON"},400);}
 if(!body||typeof body!=="object")return json({error:"Invalid command"},400);
 const {action,batchSize=10}=body as {action:EventAction;batchSize?:number};
 if(!["start","step","retry","pause","resume"].includes(action)||!Number.isInteger(batchSize)||batchSize<1||batchSize>10)return json({error:"Invalid action/batch size"},400);
 return json(await service.run(action,batchSize));
 }catch(error){return json({error:error instanceof Error&&/busy/i.test(error.message)?"สแกนกำลังทำงาน กรุณารอสักครู่":"สแกนไม่สำเร็จ ผลเดิมยังอยู่ กดลองใหม่"},error instanceof Error&&/busy/i.test(error.message)?409:500);}
 }};
}
