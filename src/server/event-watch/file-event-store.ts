import {mkdir,readFile,writeFile,rename,unlink} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import path from "node:path";
import type {EventSnapshot} from "../../types/event-watch.ts";
import type {EventStore} from "./contracts.ts";
export function emptyEventSnapshot(now:Date):EventSnapshot{return {version:1,universe:[],evidence:{},revisions:{},progress:{runId:"",state:"IDLE",total:0,cursor:0,scanned:0,eligible:0,review:0,failed:0,updatedAt:now.toISOString(),failures:{}}};}
function valid(x:unknown):x is EventSnapshot{
 if(typeof x!=="object"||!x)return false;const v=x as EventSnapshot;
 return v.version===1&&Array.isArray(v.universe)&&v.universe.every(u=>typeof u.ticker==="string"&&typeof u.cik==="string")&&!!v.progress&&Number.isInteger(v.progress.cursor)&&!!v.progress.failures&&!!v.evidence&&!!v.revisions&&Object.values(v.revisions).every(Array.isArray);
}
export class FileEventStore implements EventStore{
 private readonly directory:string;private readonly file:string;private queue:Promise<void>=Promise.resolve();
 constructor(directory:string){this.directory=path.resolve(directory);this.file=path.join(this.directory,"event-watch-v1.json");}
 private async read(){try{const parsed:unknown=JSON.parse(await readFile(this.file,"utf8"));if(!valid(parsed))throw Error("Unsupported or invalid event snapshot; original preserved");return parsed;}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return null;throw e;}}
 async load(){await this.queue;return this.read();}
 save(snapshot:EventSnapshot){
 const frozen=JSON.stringify(snapshot);const operation=this.queue.then(async()=>{
 await this.read();if(!valid(snapshot))throw Error("Invalid event snapshot");
 await mkdir(this.directory,{recursive:true});const tmp=this.file+".tmp-"+randomUUID();
 try{await writeFile(tmp,frozen,{flag:"wx",encoding:"utf8"});await rename(tmp,this.file);}finally{await unlink(tmp).catch(e=>{if(e.code!=="ENOENT")throw e;});}
 });this.queue=operation.catch(()=>{});return operation;
 }
}
