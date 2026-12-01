import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SessionHistory } from '../history.mjs';
import { MetricsStore } from '../store.mjs';
import { trajectoryMetrics } from '../metrics.mjs';
import { serverFromDiscovery } from '../client.mjs';

const id='11111111-1111-1111-1111-111111111111', other='22222222-2222-2222-2222-222222222222';
const scope=email=>createHash('sha256').update(email).digest('hex');
const raw=(n=1)=>({trajectory:{cascadeId:id,generatorMetadata:Array.from({length:n},(_,i)=>({chatModel:{usage:{messageId:String(i),inputTokens:'1000',outputTokens:'100',responseOutputTokens:'100',apiProvider:'API_PROVIDER_GOOGLE_GEMINI'},streamingDuration:'2s'}})),steps:[]}});
async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'ag-history-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  return {dir,history:new SessionHistory(dir)};
}
const client=(trajectory=async()=>raw())=>({discover:async()=>({pid:1}),trajectory,call:async method=>method==='GetUserStatus'?{userStatus:{email:'a@example.test'}}:method==='GetAllCascadeTrajectories'?{trajectorySummaries:{[id]:{summary:'private title'}}}:{response:{groups:[]}}});

test('restart restores per-conversation TPS and valid zero cache; records contain no prompts or credentials',async t=>{
  const {dir,history}=await fixture(t);
  const store=new MetricsStore(client(),{history}); const first=await store.snapshot({conversationId:id});
  assert.equal(first.speed.tps,50);assert.equal(first.speed.cache.hitRate,0);
  const record=await readFile(history.file(scope('a@example.test'),id),'utf8');
  for(const secret of ['private title','a@example.test','csrf','tokenBreakdown','prompt']) assert.equal(record.includes(secret),false);
  const restarted=new MetricsStore(client(async()=>{throw new Error('trajectory unavailable');}),{history:new SessionHistory(dir)});
  const restored=await restarted.snapshot({conversationId:id});
  assert.equal(restored.speed.tps,50);assert.equal(restored.speed.cache.hitRate,0);assert.equal(restored.speed.restoredFromHistory,true);assert.ok(restored.speed.savedAt);
  assert.equal((await restarted.snapshot({conversationId:other})).speed,null);
});
test('empty or regressing backend results cannot overwrite useful history; newer requests update it',async t=>{
  const {history}=await fixture(t);let n=2;
  const store=new MetricsStore(client(async()=>raw(n)),{history});await store.snapshot({conversationId:id});
  n=0;assert.equal((await store.snapshot({conversationId:id,force:true})).speed.requests,2);
  n=1;assert.equal((await store.snapshot({conversationId:id,force:true})).speed.requests,2);
  n=3;const updated=await store.snapshot({conversationId:id,force:true});assert.equal(updated.speed.requests,3);assert.equal(updated.speed.restoredFromHistory,false);
  assert.equal((await history.load(scope('a@example.test'),id)).metrics.requests,3);
});

test('corrected IDE response deduplication replaces old zero-cache history and survives restart',async t=>{
  const {history}=await fixture(t);
  const model=(responseId,input,read)=>({executionId:'shared-turn',chatModel:{usage:{responseId,apiProvider:'API_PROVIDER_GOOGLE_GEMINI',inputTokens:String(input),cacheReadTokens:String(read),outputTokens:'100',responseOutputTokens:'100'},streamingDuration:'2s'}});
  const trajectory={trajectory:{cascadeId:id,generatorMetadata:[model('first',1000,0),model('next',100,900)],steps:[]}};
  // Represent the old collector's undercounted saved conversation.
  await history.save(scope('a@example.test'),id,trajectoryMetrics({trajectory:{cascadeId:id,generatorMetadata:trajectory.trajectory.generatorMetadata.slice(0,1)}}));
  const corrected=await new MetricsStore(client(async()=>trajectory),{history}).snapshot({conversationId:id});
  assert.equal(corrected.speed.cache.hitRate,.45);assert.equal(corrected.speed.requests,2);
  const restored=await new MetricsStore(client(async()=>{throw Error('offline');}),{history:new SessionHistory(history.directory)}).snapshot({conversationId:id});
  assert.equal(restored.speed.cache.hitRate,.45);assert.equal(restored.speed.requests,2);assert.equal(restored.speed.restoredFromHistory,true);
});
test('account isolation, malformed files, invalid paths and unknown schemas fail closed',async t=>{
  const {history}=await fixture(t);const a=scope('a');await history.save(a,id,trajectoryMetrics(raw()));
  assert.equal(await history.load(scope('b'),id),null);assert.throws(()=>history.file(a,'../escape'));
  await writeFile(history.file(a,id),'{broken');assert.equal(await history.load(a,id),null);
  await writeFile(history.file(a,id),JSON.stringify({schema:2,account:a,conversationId:id,savedAt:new Date().toISOString(),metrics:trajectoryMetrics(raw())}));assert.equal(await history.load(a,id),null);
});
test('concurrent saves are atomic and cannot regress counts',async t=>{
  const {dir,history}=await fixture(t);const a=scope('a');
  await Promise.all([history.save(a,id,trajectoryMetrics(raw(3))),history.save(a,id,trajectoryMetrics(raw(1)))]);
  assert.equal((await history.load(a,id)).metrics.requests,3);
  assert.deepEqual(await readdir(join(dir,a)),[id+'.json']);
});
test('quota or conversation-list failure does not block live conversation statistics',async t=>{
  const {history}=await fixture(t);const c=client();const call=c.call;c.call=async name=>{if(name!=='GetUserStatus')throw new Error('quota/list unavailable');return call(name);};
  const result=await new MetricsStore(c,{history}).snapshot({conversationId:id});assert.equal(result.speed.tps,50);assert.ok(result.error);
});
test('failed disk write keeps live metrics and surfaces a persistence warning',async()=>{
  const history={load:async()=>null,save:async()=>{throw new Error('disk full');}};
  const result=await new MetricsStore(client(),{history}).snapshot({conversationId:id});assert.equal(result.speed.tps,50);assert.ok(result.persistenceError);
});

test('an explicit conversation ID does not wait for unrelated conversation enumeration',async t=>{
  const {history}=await fixture(t);const c=client();const call=c.call;let lists=0;
  c.call=async name=>{if(name==='GetAllCascadeTrajectories'){lists++;throw new Error('list must not be needed');}return call(name);};
  const store=new MetricsStore(c,{history});
  const result=await store.snapshot({conversationId:id});
  assert.equal(result.speed.conversationId,id);assert.equal(result.speed.tps,50);assert.equal(lists,0);assert.equal(result.error,null);
  await store.snapshot();assert.equal(lists,1,'Unselected panel still requests its conversation list');
});
test('parallel session requests merge; an account switch rejects an in-flight old result',async t=>{
  const {history}=await fixture(t);let finish,calls=0;
  const c=client(()=>{calls++;return new Promise(resolve=>{finish=resolve;});});const store=new MetricsStore(c,{history});await store.refreshQuota(true);
  const p=store.session(id),q=store.session(id);while(!finish)await new Promise(resolve=>setImmediate(resolve));
  store.identity=scope('b');store.sessions.clear();finish(raw());
  const results=await Promise.allSettled([p,q]);assert.equal(calls,1);assert.ok(results.every(r=>r.status==='rejected'));assert.equal(await history.load(scope('b'),id),null);
});
test('current standalone token is paired only with HTTP ports owned by that process',()=>{
  const log='listening on random port at 1234 for HTTP\nlistening on random port at 9999 for HTTP\n';
  const rows=[{ProcessId:10,CommandLine:'language_server.exe --standalone --csrf_token="current-test"',Ports:[1234,5000]},{ProcessId:11,CommandLine:'language_server.exe --csrf_token=sidecar-test',Ports:[9999]}];
  assert.deepEqual(serverFromDiscovery(log,rows),{pid:10,port:1234,csrf:'current-test'});
  assert.throws(()=>serverFromDiscovery(log,[{...rows[0],Ports:[5000]}]));
  assert.throws(()=>serverFromDiscovery(log,[rows[0],{...rows[0],ProcessId:12}]));
});

test('legacy rates are masked offline, then fully recalculated without dropping tokens or cache',async t=>{
  const {history}=await fixture(t),a=scope('a@example.test');
  const good=raw(2),bad=good.trajectory.generatorMetadata[1];
  bad.stepIndices=[0];bad.chatModel.streamingDuration='0.349271s';
  bad.chatModel.timeToFirstToken='106s';bad.chatModel.usage.responseOutputTokens='17776';bad.chatModel.usage.outputTokens='17776';
  good.trajectory.steps=[{type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',plannerResponse:{toolCalls:[{}]}}];
  const fresh=trajectoryMetrics(good),legacy={...fresh,tps:7600,latestTps:50894,measuredRequests:2};
  delete legacy.rateVersion;delete legacy.latestRateStatus;
  await history.save(a,id,legacy);
  const offline=await new MetricsStore(client(async()=>{throw Error('offline');}),{history}).snapshot({conversationId:id});
  assert.equal(offline.speed.tps,null);assert.equal(offline.speed.latestRateStatus,'legacy');assert.equal(offline.speed.counts.output,17876);
  const fixed=await new MetricsStore(client(async()=>good),{history}).snapshot({conversationId:id});
  assert.equal(fixed.speed.tps,50);assert.equal(fixed.speed.excludedTiming,1);assert.equal(fixed.speed.measuredRequests,1);
  assert.equal(fixed.speed.cache.outputTokens,17876);assert.equal(fixed.speed.restoredFromHistory,false);
  const saved=await history.load(a,id);assert.equal(saved.metrics.rateVersion,2);assert.equal(saved.metrics.tps,50);
});

test('same coverage quality correction with fewer eligible samples replaces saved rates',async t=>{
  const {history}=await fixture(t),a=scope('a');const old=trajectoryMetrics(raw(2)),fresh={...old,measuredRequests:1,excludedTiming:1,tps:40,latestTps:null,latestRateStatus:'unreliable'};
  await history.save(a,id,old);await history.save(a,id,fresh);
  assert.equal((await history.load(a,id)).metrics.tps,40);
  const incomplete={...fresh,complete:false,tps:1};await history.save(a,id,incomplete);
  assert.equal((await history.load(a,id)).metrics.tps,40);
});

test('preferCached returns SessionHistory immediately and unchanged idle summaries skip redundant cold RPCs',async t=>{
  const {history}=await fixture(t),a=scope('a@example.test');
  const savedRecord=await history.save(a,id,trajectoryMetrics(raw(2)));
  let rpcCalls=0;
  const c=client(async()=>{rpcCalls++;return raw(2);});
  c.reader={summaries:{[id]:{status:'CASCADE_RUN_STATUS_IDLE',stepCount:0,lastModifiedTime:new Date(Date.parse(savedRecord.savedAt)-5000).toISOString()}}};
  const store=new MetricsStore(c,{history});
  const fast=await store.snapshot({conversationId:id,preferCached:true});
  assert.equal(fast.speed.tps,50);
  assert.equal(fast.speed.speedRefreshing,false);
  assert.equal(rpcCalls,0);
  // Even a non-preferCached live snapshot skips cold RPC when idle summary proves history is up to date
  const store2=new MetricsStore(c,{history});
  const freshIdle=await store2.snapshot({conversationId:id});
  assert.equal(freshIdle.speed.tps,50);
  assert.equal(rpcCalls,0);
  // Force refresh still hits live RPC
  await store2.snapshot({conversationId:id,force:true});
  assert.equal(rpcCalls,1);

  // Regression: when a settled conversation starts running after reader.summaryAt expires,
  // non-forced polls must refresh reader.summary() rather than looping on stale IDLE summaries,
  // and forceSession bypasses RAM cache immediately without forcing account quota refresh.
  let currentSummary={status:'CASCADE_RUN_STATUS_IDLE',stepCount:0,lastModifiedTime:new Date(Date.parse(savedRecord.savedAt)-5000).toISOString()};
  let summaryCalls=0,trajCalls=0,nowMs=100000;
  const liveRaw={
    status:'CASCADE_RUN_STATUS_RUNNING',
    trajectory:{
      cascadeId:id,
      steps:[
        {type:'CORTEX_STEP_TYPE_USER_INPUT'},
        {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_GENERATING',metadata:{createdAt:'2026-12-01T11:43:20.000Z'},plannerResponse:{}},
      ],
      generatorMetadata:raw(2).trajectory.generatorMetadata,
    },
  };
  const cLive=client(async()=>{trajCalls++;return currentSummary.status==='CASCADE_RUN_STATUS_RUNNING'?liveRaw:raw(2);});
  cLive.now=()=>nowMs;
  cLive.reader={
    summaries:{[id]:currentSummary},
    summaryAt:nowMs,
    async summary(cid,_prov,forceFlag){
      if(forceFlag||nowMs-this.summaryAt>=1800){
        summaryCalls++;
        this.summaries={[cid]:currentSummary};
        this.summaryAt=nowMs;
      }
      return this.summaries[cid];
    },
  };
  const store3=new MetricsStore(cLive,{history});
  const sIdle=await store3.snapshot({conversationId:id});
  assert.equal(sIdle.speed.liveTiming?.isRunning??false,false);
  assert.equal(trajCalls,0);

  // User sends a message -> host transitions to RUNNING
  currentSummary={status:'CASCADE_RUN_STATUS_RUNNING',stepCount:2,lastModifiedTime:new Date().toISOString()};
  const sForceSession=await store3.snapshot({conversationId:id,forceSession:true});
  assert.equal(sForceSession.speed.liveTiming.isRunning,true);
  assert.equal(sForceSession.speed.liveTiming.waitingFirstToken,true);
  assert.equal(trajCalls,1);

  // Even without forceSession, once TTL elapses, reader.summary() refreshes and detects RUNNING
  const store4=new MetricsStore(cLive,{history});
  currentSummary={status:'CASCADE_RUN_STATUS_IDLE',stepCount:0,lastModifiedTime:new Date(Date.parse(savedRecord.savedAt)-5000).toISOString()};
  cLive.reader.summaries={[id]:currentSummary};
  cLive.reader.summaryAt=nowMs;
  await store4.snapshot({conversationId:id});
  currentSummary={status:'CASCADE_RUN_STATUS_RUNNING',stepCount:2,lastModifiedTime:new Date().toISOString()};
  nowMs+=2000;
  store4.sessions.get(id).updatedAt=Date.now()-2000;
  const sPolled=await store4.snapshot({conversationId:id});
  assert.equal(summaryCalls>=1,true);
  assert.equal(sPolled.speed.liveTiming.isRunning,true);
  assert.equal(sPolled.speed.liveTiming.waitingFirstToken,true);
});

test('SessionHistory preserves workingTps, workingHistory, and validated workBreakdown while stripping unknown phases',async t=>{
  const {history}=await fixture(t),a=scope('work-test@example.test');
  const metrics={
    ...trajectoryMetrics(raw(2)),
    workingTps:24.5,latestWorkingTps:18.2,workingSeconds:120,
    workingHistory:[{tps:22.1,duration:10,tokens:221},{tps:0,duration:30,tokens:0}],
    workBreakdown:{
      totalSeconds:120,outputTokens:2940,streamSeconds:18,streamTps:163.33,
      phases:[{id:'wait',count:2,seconds:40},{id:'edit',count:3,seconds:20},{id:'bogus_phase',count:9,seconds:99}],
    },
  };
  await history.save(a,id,metrics);
  const loaded=await history.load(a,id);
  assert.equal(loaded.metrics.workingTps,24.5);
  assert.equal(loaded.metrics.latestWorkingTps,18.2);
  assert.equal(loaded.metrics.workingSeconds,120);
  assert.deepEqual(loaded.metrics.workingHistory,[{tps:22.1,duration:10,tokens:221},{tps:0,duration:30,tokens:0}]);
  assert.deepEqual(loaded.metrics.workBreakdown.phases,[{id:'wait',count:2,seconds:40},{id:'edit',count:3,seconds:20}]);
});
