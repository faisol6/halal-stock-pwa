import {lookup} from "node:dns/promises";
import {request} from "node:https";
import {isIP} from "node:net";
import type {DocumentClient,DocumentOptions} from "./contracts.ts";
type Address={address:string;family:number};
type Raw={status:number;headers:Record<string,string>;body:AsyncIterable<Uint8Array>};
type Transport=(url:URL,address:Address,headers:Record<string,string>,signal:AbortSignal)=>Promise<Raw>;
export function isPublicAddress(ip:string):boolean {
 if(isIP(ip)===4){const [a,b,c]=ip.split(".").map(Number);return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);}
 return isIP(ip)===6&&/^[23][0-9a-f]{3}:/i.test(ip)&&!/^2001:(?:0:|db8:|2:|10:|20:)/i.test(ip)&&!/^2002:/i.test(ip);
}
const transport:Transport=(url,address,headers,signal)=>new Promise((resolve,reject)=>{
 const req=request(url,{headers,signal,lookup:(_host,options,callback)=>{
   if(typeof options==="object"&&options.all)callback(null,[{address:address.address,family:address.family}]);
   else callback(null,address.address,address.family);
 }},res=>{
 const h:Record<string,string>={};for(const [k,v] of Object.entries(res.headers))if(v)h[k]=Array.isArray(v)?v.join(","):v;
 resolve({status:res.statusCode??0,headers:h,body:res});
 });req.on("error",reject);req.end();
});
export class SafeDocumentClient implements DocumentClient{
 private queue:Promise<unknown>=Promise.resolve();
 private flights=new Map<string,Promise<{text:string;contentType:string;url:string}>>();
 private readonly options:{lookup?:(host:string)=>Promise<Address[]>;transport?:Transport;delay?:(ms:number)=>Promise<void>;timeoutMs?:number};
 constructor(options:SafeDocumentClient["options"]={}){this.options=options;}
 read(url:URL,options:DocumentOptions){
 const id=JSON.stringify([url.href,[...options.allowedHosts].sort(),options.headers??{}]);
 if(!options.signal&&this.flights.has(id))return this.flights.get(id)!;
 const work=this.queue.then(()=>this.run(url,options));
 this.queue=work.catch(()=>{});if(!options.signal)this.flights.set(id,work);
 void work.finally(()=>{if(!options.signal)this.flights.delete(id);}).catch(()=>{});
 return work;
 }
 private async run(initial:URL,options:DocumentOptions){
 options.signal?.throwIfAborted();
 const controller=new AbortController();
 const abort=()=>controller.abort(options.signal?.reason??new Error("cancelled"));
 options.signal?.addEventListener("abort",abort,{once:true});
 const timeout=Math.min(this.options.timeoutMs??8000,8000);
 const timer=setTimeout(()=>controller.abort(new Error("Document request timed out")),timeout);
 const delay=this.options.delay??((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
 const operation=async()=>{
 let url=initial;let redirects=0;let retries=0;
 while(true){
 controller.signal.throwIfAborted();
 if(url.protocol!=="https:"||url.username||url.password||(url.port&&url.port!=="443")||!options.allowedHosts.has(url.hostname)||/%2f|%5c|%2e/i.test(url.pathname))throw new Error("Unsafe document URL");
 const addresses=await (this.options.lookup??(host=>lookup(host,{all:true})))(url.hostname);
 if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)))throw new Error("Unsafe document address");
 await delay(250);controller.signal.throwIfAborted();
 const response=await (this.options.transport??transport)(url,addresses[0],{Accept:"text/html,application/xml,text/plain,application/json",...options.headers},controller.signal);
 const chunks:Buffer[]=[];let bytes=0;
 for await(const chunk of response.body){controller.signal.throwIfAborted();bytes+=chunk.byteLength;if(bytes>2*1024*1024)throw new Error("Document size limit exceeded");chunks.push(Buffer.from(chunk));}
 if([301,302,303,307,308].includes(response.status)){
 if(++redirects>2||!response.headers.location)throw new Error("Document redirect limit exceeded");
 url=new URL(response.headers.location,url);continue;
 }
 if(response.status===429||response.status>=500){
 if(retries++>=1)throw new Error("Document provider unavailable");
 const after=response.headers["retry-after"];
 const wait=after?(/^\d+$/.test(after)?Number(after)*1000:Date.parse(after)-Date.now()):1000;
 if(!Number.isFinite(wait)||wait>1000)throw new Error("Provider rate limited; retry later");
 await delay(Math.max(1000,wait));continue;
 }
 if(response.status!==200)throw new Error(`Document HTTP ${response.status}`);
 return {text:Buffer.concat(chunks).toString("utf8"),contentType:response.headers["content-type"]??"",url:url.href};
 }
 };
 let listener:()=>void=()=>{};
 try{return await Promise.race([operation(),new Promise<never>((_resolve,reject)=>{listener=()=>reject(controller.signal.reason);controller.signal.addEventListener("abort",listener,{once:true});})]);}
 finally{clearTimeout(timer);controller.abort();controller.signal.removeEventListener("abort",listener);options.signal?.removeEventListener("abort",abort);}
 }
}
