import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {failover, dispatchRemote} from '../server/routing.js';
import {createWorker} from '../server/worker.js';

test('failover records rate limit and skips until cooldown expires', async()=>{
 const ledger=new Map(); let calls=0, now=1000;
 const providers=[{id:'first',run:async()=>{calls++;const e=new Error('rate limit');e.status=429;e.retryAfterMs=500;throw e;}},{id:'second',run:async()=> 'ok'}];
 assert.equal(await failover(providers,{ledger,now:()=>now}),'ok');
 assert.equal(await failover(providers,{ledger,now:()=>now}),'ok'); assert.equal(calls,1);
 now=1500; await failover(providers,{ledger,now:()=>now}); assert.equal(calls,2);
});
test('all provider failures are reported',async()=>assert.rejects(failover([{id:'one',run:async()=>{throw Error('offline');}}],{ledger:new Map()}),/one: offline/));
test('remote worker checks authentication, capacity and dispatches a prompt',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pipeline-test-')); const server=createWorker({token:'test-token',execute:async job=>`done: ${job.prompt}`});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try {
  const url=`http://127.0.0.1:${server.address().port}`, config=join(dir,'nodes.json');
  await writeFile(config,JSON.stringify([{url,tokenEnv:'TOKEN'}]));
  assert.equal((await fetch(`${url}/health`)).status,401);
  assert.equal(await dispatchRemote('hello',{config,env:{TOKEN:'test-token'},minFreeBytes:0}),'done: hello');
  await assert.rejects(dispatchRemote('hello',{config,env:{TOKEN:'test-token'},minFreeBytes:Number.MAX_SAFE_INTEGER}),/capacity/);
 } finally {await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});}
});
