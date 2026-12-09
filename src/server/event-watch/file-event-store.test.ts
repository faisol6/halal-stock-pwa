import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,readdir} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {FileEventStore,emptyEventSnapshot} from "./file-event-store.ts";
test("store saves atomically and serializes writes",async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),"event-store-"));const store=new FileEventStore(dir);
 assert.equal(await store.load(),null);
 const a=emptyEventSnapshot(new Date());const b=structuredClone(a);b.progress.cursor=2;
 await Promise.all([store.save(a),store.save(b)]);
 assert.equal((await store.load())?.progress.cursor,2);assert.deepEqual(await readdir(dir),["event-watch-v1.json"]);
});
test("corrupt or unknown version is preserved and not overwritten",async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),"event-corrupt-"));const file=path.join(dir,"event-watch-v1.json");
 await writeFile(file,'{"version":99}');const store=new FileEventStore(dir);
 await assert.rejects(store.load(),/invalid|unsupported/i);
 await assert.rejects(store.save(emptyEventSnapshot(new Date())),/invalid|unsupported/i);
 assert.equal(await readFile(file,"utf8"),'{"version":99}');
});
