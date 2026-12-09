import {realResearchSnapshot} from "../../lib/event-watch/research-context.ts";
import type {DataEnvelope} from "../../types/data-source.ts";
import type {MarketInterval,MarketRange,OhlcvBar} from "../../types/market.ts";
type GetHistory=(ticker:string,interval:MarketInterval,range:MarketRange)=>Promise<DataEnvelope<OhlcvBar[]>>;
export async function loadResearchHistory(ticker:string,getHistory:GetHistory,now=new Date()):Promise<DataEnvelope<OhlcvBar[]>>{
 try{
  const long=await getHistory(ticker,"1d","2y");
  if(long.data?.length&&realResearchSnapshot(long.meta,now,5*86400000))return long;
 }catch{/* A shorter saved real history still provides dated research context. */}
 return getHistory(ticker,"1d","1y");
}
