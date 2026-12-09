import test from "node:test";
import assert from "node:assert/strict";
import {SafeDocumentClient,isPublicAddress} from "./safe-document-client.ts";
const hosts=new Set(["example.com"]);
const body=async function*(value="ok"){yield Buffer.from(value);};
test("private, reserved and mapped addresses fail closed",()=>{
 for(const ip of ["127.0.0.1","10.1.2.3","169.254.169.254","192.168.1.1","100.64.0.1","::1","fc00::1","::ffff:127.0.0.1","2001:db8::1"])assert.equal(isPublicAddress(ip),false,ip);
 assert.equal(isPublicAddress("8.8.8.8"),true);assert.equal(isPublicAddress("2606:4700:4700::1111"),true);
});
test("unsafe URL or DNS is rejected before transport",async()=>{
 let requests=0;
 const client=new SafeDocumentClient({lookup:async()=>[{address:"127.0.0.1",family:4}],transport:async()=>{requests++;return {status:200,headers:{},body:body()};},delay:async()=>{}});
 for(const url of ["http://example.com","https://a:b@example.com","https://other.com","https://example.com"])await assert.rejects(client.read(new URL(url),{allowedHosts:hosts}));
 assert.equal(requests,0);
});
test("DNS pinning, redirect revalidation, retry bound and shared request",async()=>{
 let count=0;
 const client=new SafeDocumentClient({lookup:async()=>[{address:"8.8.8.8",family:4}],delay:async()=>{},transport:async(_u,ip)=>{assert.equal(ip.address,"8.8.8.8");count++;return {status:count===1?500:200,headers:{},body:body()};}});
 const values=await Promise.all([client.read(new URL("https://example.com"),{allowedHosts:hosts}),client.read(new URL("https://example.com"),{allowedHosts:hosts})]);
 assert.equal(count,2);assert.equal(values[0].text,"ok");
 const redirect=new SafeDocumentClient({lookup:async()=>[{address:"8.8.8.8",family:4}],delay:async()=>{},transport:async()=>({status:302,headers:{location:"https://127.0.0.1"},body:body()})});
 await assert.rejects(redirect.read(new URL("https://example.com"),{allowedHosts:hosts}));
});
test("size limit, body timeout, long Retry-After and cancelled request",async()=>{
 const client=(mode:string)=>new SafeDocumentClient({timeoutMs:20,lookup:async()=>[{address:"8.8.8.8",family:4}],delay:async()=>{},transport:async()=>({status:mode==="retry"?429:200,headers:{"retry-after":"100"},body:mode==="size"?body("x".repeat(2*1024*1024+1)):mode==="slow"?(async function*(){await new Promise(r=>setTimeout(r,50));yield Buffer.from("late");})():body()})});
 await assert.rejects(client("size").read(new URL("https://example.com"),{allowedHosts:hosts}),/size/);
 await assert.rejects(client("slow").read(new URL("https://example.com"),{allowedHosts:hosts}),/timed out/);
 await assert.rejects(client("retry").read(new URL("https://example.com"),{allowedHosts:hosts}),/retry later/i);
 await assert.rejects(client("ok").read(new URL("https://example.com"),{allowedHosts:hosts,signal:AbortSignal.abort()}));
});
