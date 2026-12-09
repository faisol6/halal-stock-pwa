import test from "node:test";
import assert from "node:assert/strict";
import {createEventWatchHandlers} from "./event-watch-handlers.ts";
import {emptyEventSnapshot} from "../event-watch/file-event-store.ts";
const service={snapshot:async()=>({data:{progress:emptyEventSnapshot(new Date()).progress,cards:[],historicalCards:[],coverage:{companies:0,officialSources:0,documents:0,errors:[]}},meta:{}}),run:async()=>{throw Error("busy");}};
test("event API validates query, command and cross-origin mutations",async()=>{
 const h=createEventWatchHandlers(service);
 assert.equal((await h.GET(new Request("http://localhost/api?view=BAD"))).status,400);
 assert.equal((await h.GET(new Request("http://localhost/api?view=UPCOMING&band=ALL"))).status,200);
 for(const view of ["DAILY","WEEKLY"])assert.equal((await h.GET(new Request("http://localhost/api?view="+view+"&band=ALL"))).status,200);
 for(const payload of [{action:"BAD"},{action:"step",batchSize:11}]){
 assert.equal((await h.POST(new Request("http://localhost/api",{method:"POST",body:JSON.stringify(payload)}))).status,400);}
 assert.equal((await h.POST(new Request("http://localhost/api",{method:"POST",headers:{origin:"https://evil.com"},body:'{"action":"start","batchSize":10}'}))).status,403);
 assert.equal((await h.POST(new Request("http://localhost/api",{method:"POST",body:'{"action":"start","batchSize":10}'}))).status,409);
});
