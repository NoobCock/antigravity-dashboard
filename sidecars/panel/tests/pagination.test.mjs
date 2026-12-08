import test from 'node:test';
import assert from 'node:assert/strict';
import { AntigravityClient } from '../client.mjs';
const id='test-id',summary=(n,status='CASCADE_RUN_STATUS_IDLE',modified='v1')=>({stepCount:n,status,lastModifiedTime:modified});
function fixture(){
 let now=0;const client=new AntigravityClient({now:()=>now});
 const state={steps:[{type:'USER_INPUT',i:0},{type:'PLANNER_RESPONSE',i:1},{type:'USER_INPUT',i:2},{type:'PLANNER_RESPONSE',i:3}],generators:[{i:0,stepIndices:[1]},{i:1,stepIndices:[3]}],summary:summary(4),calls:[],endpoint:{pid:42,port:1234,csrf:'fixture'}};
 client.discover=async()=>state.endpoint;
 client.call=async(method,body={})=>{
  state.calls.push([method,body]);
  if(method==='GetAllCascadeTrajectories')return {trajectorySummaries:{[id]:state.summary}};
  if(method==='GetCascadeTrajectorySteps'){assert.equal(body.trajectoryVerbosity,3);return {steps:state.steps.slice(body.stepOffset,body.stepOffset+1)};}
  assert.equal(method,'GetCascadeTrajectoryGeneratorMetadata','Never request a whole trajectory');
  assert.equal(body.includeMessages,false);assert.equal(Object.hasOwn(body,'trajectoryVerbosity'),false);
  return {generatorMetadata:state.generators.slice(body.generatorMetadataOffset,body.generatorMetadataOffset+1)};
 };
 return {client,state,tick:()=>now+=2000};
}
test('cold acquisition uses summary/step/metadata RPCs and the empty terminal metadata page',async()=>{
 const {client,state}=fixture();const r=await client.trajectory(id);
 assert.deepEqual(r.trajectory.steps.map(s=>s.i),[0,1,2,3]);assert.deepEqual(r.trajectory.generatorMetadata.map(g=>g.i),[0,1]);assert.equal(r.numTotalGeneratorMetadata,2);
 assert.deepEqual(state.calls.filter(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata').map(([,b])=>b.generatorMetadataOffset),[0,1,2]);
});
test('unchanged settled conversations skip downloads; new turns revalidate the preceding mutable tail',async()=>{
 const {client,state,tick}=fixture();await client.trajectory(id);state.calls=[];await client.trajectory(id);assert.equal(state.calls.length,0);
 tick();await client.trajectory(id);assert.deepEqual(state.calls.map(([m])=>m),['GetAllCascadeTrajectories']);
 state.steps.push({type:'USER_INPUT',i:4},{type:'PLANNER_RESPONSE',i:5});state.generators.push({i:2,stepIndices:[5]});state.summary=summary(6,'CASCADE_RUN_STATUS_IDLE','v2');tick();state.calls=[];
 const r=await client.trajectory(id);assert.deepEqual(r.trajectory.generatorMetadata.map(g=>g.i),[0,1,2]);
 assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,3);
 assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata')[1].generatorMetadataOffset,1);
});
test('busy same-length updates replace mutable metadata without duplicating requests',async()=>{
 const {client,state}=fixture();state.summary=summary(4,'CASCADE_RUN_STATUS_RUNNING');await client.trajectory(id);
 state.generators[1]={i:1,stepIndices:[3],chatModel:{usage:{outputTokens:200},chatStartMetadata:{contextWindowMetadata:{estimatedTokensUsed:500}}}};state.calls=[];
 const r=await client.trajectory(id);assert.equal(r.trajectory.generatorMetadata.length,2);assert.equal(r.trajectory.generatorMetadata[1].chatModel.usage.outputTokens,200);
 assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata')[1].generatorMetadataOffset,1);
});
test('rewinds and settled edits invalidate prefixes; explicit refresh reloads metadata',async()=>{
 const {client,state,tick}=fixture();await client.trajectory(id);state.steps=state.steps.slice(0,2);state.generators=state.generators.slice(0,1);state.summary=summary(2,'CASCADE_RUN_STATUS_IDLE','v2');tick();state.calls=[];
 let r=await client.trajectory(id);assert.equal(r.trajectory.steps.length,2);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,0);
 state.summary=summary(2,'CASCADE_RUN_STATUS_IDLE','v3');tick();state.calls=[];r=await client.trajectory(id);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata')[1].generatorMetadataOffset,0);
 state.calls=[];await client.trajectory(id,{force:true});assert.ok(state.calls.some(([m])=>m==='GetCascadeTrajectorySteps'));
});
test('incomplete pages never replace the last complete cached revision',async()=>{
 const {client,state,tick}=fixture();const saved=await client.trajectory(id);state.summary=summary(10,'CASCADE_RUN_STATUS_IDLE','v2');tick();
 await assert.rejects(client.trajectory(id),/分页/);assert.equal(client.reader.entries.get(id).data,saved);
});
test('provided historical summaries skip enumeration; missing counts use an empty terminal step page',async()=>{
 const {client,state}=fixture();delete state.summary.stepCount;const r=await client.trajectory(id,{summary:state.summary});
 assert.equal(r.trajectory.steps.length,4);assert.ok(!state.calls.some(([m])=>m==='GetAllCascadeTrajectories'));
 assert.equal(state.calls.filter(([m])=>m==='GetCascadeTrajectorySteps').at(-1)[1].stepOffset,4);
});
test('concurrent reads coalesce; account reset and endpoint replacement invalidate prefixes',async()=>{
 const {client,state}=fixture();const [a,b]=await Promise.all([client.trajectory(id),client.trajectory(id)]);assert.equal(a,b);
 assert.equal(state.calls.filter(([m])=>m==='GetAllCascadeTrajectories').length,1);
 state.calls=[];client.resetTrajectories();await client.trajectory(id);assert.ok(state.calls.some(([m])=>m==='GetCascadeTrajectorySteps'));
 state.calls=[];state.endpoint={...state.endpoint,pid:43};await client.trajectory(id);assert.ok(state.calls.some(([m])=>m==='GetCascadeTrajectorySteps'));
});
test('unknown metadata associations are re-read rather than skipping unseen records',async()=>{
 const {client,state}=fixture();state.summary=summary(4,'CASCADE_RUN_STATUS_RUNNING');state.generators[0]={i:0};await client.trajectory(id);state.calls=[];
 await client.trajectory(id);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata')[1].generatorMetadataOffset,0);
});
test('long running turns re-read only the latest model and any earlier unfinished tools',async()=>{
 const {client,state}=fixture();state.steps=[{type:'USER_INPUT'},{type:'PLANNER_RESPONSE'},{type:'RUN_COMMAND',metadata:{startedAt:'2026-10-13T01:00:00Z'}},{type:'PLANNER_RESPONSE'},{type:'PLANNER_RESPONSE'}];
 state.generators=[{stepIndices:[1]},{stepIndices:[3]},{stepIndices:[4]}];state.summary=summary(5,'CASCADE_RUN_STATUS_RUNNING');await client.trajectory(id);state.calls=[];
 await client.trajectory(id);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,2);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata')[1].generatorMetadataOffset,2);
 state.steps[2].metadata.completedAt='2026-10-13T01:00:05Z';await client.trajectory(id);state.calls=[];await client.trajectory(id);
 assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,4);
});
test('host growth during acquisition fails instead of caching mismatched steps',async()=>{
 const {client,state}=fixture();state.generators.push({stepIndices:[5]});await assert.rejects(client.trajectory(id),/仍在更新/);assert.equal(client.reader.entries.size,0);
});
test('idle caches periodically revalidate the tail even if summary timestamps did not change',async()=>{
 const {client,state,tick}=fixture();await client.trajectory(id);for(let i=0;i<5;i++)tick();state.generators[1]={i:1,stepIndices:[3],chatModel:{usage:{outputTokens:345}}};state.calls=[];
 const r=await client.trajectory(id);assert.equal(r.trajectory.generatorMetadata[1].chatModel.usage.outputTokens,345);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,3);
});
test('a planner created before its first metadata entry is revalidated when the request finishes',async()=>{
 const {client,state}=fixture();state.steps=[{type:'USER_INPUT'},{type:'PLANNER_RESPONSE'}];state.generators=[];state.summary=summary(2,'CASCADE_RUN_STATUS_RUNNING');await client.trajectory(id);
 state.steps[1]={type:'PLANNER_RESPONSE',plannerResponse:{toolCalls:[{}]}};state.generators=[{stepIndices:[1]}];state.calls=[];
 const r=await client.trajectory(id);assert.equal(r.trajectory.steps[1].plannerResponse.toolCalls.length,1);assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,1);
});
test('retained-statistics budget fails closed independently of discarded corpus size',async()=>{
 const {client}=fixture();client.reader.budgetBytes=20;await assert.rejects(client.trajectory(id),/内存预算/);assert.equal(client.reader.entries.size,0);assert.equal(client.reader.cachedBytes,0);
});
test('the shared LRU statistics budget evicts inactive prefixes without leaking old scope',async()=>{
 const {client,state}=fixture();await client.trajectory(id);const bytes=client.reader.cachedBytes;client.reader.budgetBytes=bytes+1;
 await client.trajectory('other-id',{summary:state.summary});assert.equal(client.reader.entries.size,1);assert.ok(client.reader.entries.has('other-id'));assert.ok(client.reader.cachedBytes<=client.reader.budgetBytes);
});
test('reset during an in-flight read rejects late old records and permits a fresh scope',async()=>{
 const {client,state}=fixture();const original=client.call.bind(client);let release,entered;
 const begun=new Promise(r=>entered=r),gate=new Promise(r=>release=r);let first=true;
 client.call=async(m,b)=>{if(m==='GetCascadeTrajectorySteps'&&first){first=false;entered();await gate;}return original(m,b);};
 const pending=client.trajectory(id);await begun;client.resetTrajectories();release();await assert.rejects(pending,/重新连接/);assert.equal(client.reader.entries.size,0);
 assert.equal((await client.trajectory(id)).trajectory.steps.length,state.steps.length);
});
test('in-flight checkpoint bypasses idle cache and re-reads until completed',async()=>{
 const {client,state,tick}=fixture();
 state.steps.push({type:'CORTEX_STEP_TYPE_USER_INPUT',i:4},{type:'CORTEX_STEP_TYPE_CHECKPOINT',status:'CORTEX_STEP_STATUS_RUNNING',metadata:{startedAt:'2026-11-21T13:52:24Z'},i:5});
 state.summary=summary(6,'CASCADE_RUN_STATUS_IDLE','v2');
 await client.trajectory(id);
 // Even when summary.status is already IDLE and lastModifiedTime has not changed,
 // a running checkpoint must be re-fetched until it completes.
 state.steps[5]={type:'CORTEX_STEP_TYPE_CHECKPOINT',status:'CORTEX_STEP_STATUS_DONE',metadata:{startedAt:'2026-11-21T13:52:24Z',completedAt:'2026-11-21T13:52:40Z'},checkpoint:{checkpointIndex:1,sessionSummary:4000},i:5};
 state.calls=[];tick();
 const done=await client.trajectory(id);
 assert.equal(done.trajectory.steps[5].status,'CORTEX_STEP_STATUS_DONE');
 assert.ok(state.calls.some(([m,b])=>m==='GetCascadeTrajectorySteps'&&b.stepOffset<=5));
 // Once settled to DONE, subsequent idle polls hit the cache again.
 state.calls=[];tick();
 await client.trajectory(id);
 assert.deepEqual(state.calls.map(([m])=>m),['GetAllCascadeTrajectories']);
});
test('CLEARED tool steps without completedAt do not rewind incremental reads, while GENERATING planners are refreshed',async()=>{
 const {client,state}=fixture();
 state.steps=[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',i:0},
  {type:'CORTEX_STEP_TYPE_GENERIC',status:'CORTEX_STEP_STATUS_CLEARED',metadata:{createdAt:'2026-11-24T11:10:28Z',startedAt:'2026-11-24T11:10:51Z',toolCall:true},i:1},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_DONE',metadata:{createdAt:'2026-11-28T05:36:53Z',finishedGeneratingAt:'2026-11-28T05:37:10Z'},i:2},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_GENERATING',metadata:{createdAt:'2026-11-28T05:37:19Z'},plannerResponse:{streamBytes:120},i:3},
 ];
 state.generators=[{stepIndices:[2]}];
 state.summary=summary(4,'CASCADE_RUN_STATUS_RUNNING');
 await client.trajectory(id);
 state.steps[3]={type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_GENERATING',metadata:{createdAt:'2026-11-28T05:37:19Z',viewableAt:'2026-11-28T05:37:26Z'},plannerResponse:{streamBytes:480},i:3};
 state.calls=[];
 const updated=await client.trajectory(id);
 assert.equal(state.calls.find(([m])=>m==='GetCascadeTrajectorySteps')[1].stepOffset,2);
 assert.equal(updated.trajectory.steps[3].plannerResponse.streamBytes,480);
});
test('aborting one waiter cancels only that caller while keeping shared waiters alive, and cancels RPC when no waiters remain',async()=>{
 const {client,state}=fixture();const original=client.call.bind(client);let release,entered;
 const begun=new Promise(r=>entered=r),gate=new Promise(r=>release=r);let first=true,abortedSignal=false;
 client.call=async(m,b,retry,sig)=>{
  if(m==='GetCascadeTrajectorySteps'&&first){
   first=false;entered();
   if(sig)sig.addEventListener('abort',()=>{abortedSignal=true;},{once:true});
   await gate;
  }
  return original(m,b);
 };
 const ac1=new AbortController(),ac2=new AbortController();
 const p1=client.trajectory(id,{signal:ac1.signal});
 const p2=client.trajectory(id,{signal:ac2.signal});
 await begun;
 ac1.abort();
 await assert.rejects(p1,e=>e.name==='AbortError');
 assert.equal(abortedSignal,false,'Shared waiter keeps underlying RPC alive');
 release();
 const r2=await p2;
 assert.equal(r2.trajectory.steps.length,4);
 // Now abort the sole waiter: underlying signal aborts immediately
 first=true;abortedSignal=false;
 const gate2=new Promise(()=>{});
 client.call=async(m,b,retry,sig)=>{
  if(m==='GetCascadeTrajectorySteps'&&first){
   first=false;
   return new Promise((_,rej)=>{sig?.addEventListener('abort',()=>{abortedSignal=true;const e=new Error('aborted');e.name='AbortError';rej(e);},{once:true});void gate2;});
  }
  return original(m,b);
 };
 const ac3=new AbortController();
 const p3=client.trajectory(id,{force:true,signal:ac3.signal});
 await new Promise(r=>setTimeout(r,15));
 ac3.abort();
 await assert.rejects(p3,e=>e.name==='AbortError');
 assert.equal(abortedSignal,true);
});
test('historical steps and non-tail generator context metadata compact losslessly with exact metrics and usage parity',async()=>{
 const {trajectoryMetrics}=await import('../metrics.mjs');
 const {usageRecords}=await import('../usage.mjs');
 const {client,state}=fixture();
 const rawSteps=[],rawGens=[];
 const baseMs=Date.parse('2026-11-28T01:00:00Z');
 for(let r=0;r<12;r++){
  const uIdx=rawSteps.length;
  rawSteps.push({type:'CORTEX_STEP_TYPE_USER_INPUT'});
  const pIdx=rawSteps.length;
  rawSteps.push({type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_DONE',
   metadata:{createdAt:new Date(baseMs+r*60000).toISOString(),viewableAt:new Date(baseMs+r*60000+1000).toISOString(),finishedGeneratingAt:new Date(baseMs+r*60000+5000).toISOString()},
   plannerResponse:{response:'ok',toolCalls:[{}]}});
  rawSteps.push({type:'CORTEX_STEP_TYPE_RUN_COMMAND',status:'CORTEX_STEP_STATUS_DONE',
   metadata:{startedAt:new Date(baseMs+r*60000+5000).toISOString(),completedAt:new Date(baseMs+r*60000+8000).toISOString(),toolCall:true}});
  rawGens.push({stepIndices:[pIdx],chatModel:{modelDisplayName:'Gemini 4 Carbon (High)',responseModel:'gemini-4-carbon',streamingDuration:'3s',timeToFirstToken:'1s',
   usage:{responseId:`req-${r}`,apiProvider:'API_PROVIDER_GOOGLE_GEMINI',inputTokens:'1000',cacheReadTokens:'9000',cacheWriteTokens:'0',outputTokens:'300',responseOutputTokens:'200',thinkingOutputTokens:'100'},
   chatStartMetadata:{startStepIndex:uIdx,contextWindowMetadata:{estimatedTokensUsed:10000+r*500,maxContextTokens:512000,...(r===2?{tokenBreakdown:{totalTokens:11000,groups:[{type:'TOKEN_TYPE_SYSTEM_PROMPT',numTokens:2000}]}}:{})}}}});
 }
 state.steps=rawSteps;state.generators=rawGens;state.summary=summary(rawSteps.length,'CASCADE_RUN_STATUS_IDLE');
 client.call=async(method,body={})=>{
  if(method==='GetAllCascadeTrajectories')return {trajectorySummaries:{[id]:state.summary}};
  if(method==='GetCascadeTrajectorySteps')return {steps:body.stepOffset===0?state.steps:[]};
  return {generatorMetadata:body.generatorMetadataOffset===0?state.generators:[]};
 };
 const compactRaw=await client.trajectory(id);
 const fullRaw={trajectory:{cascadeId:id,steps:rawSteps,generatorMetadata:rawGens},numTotalSteps:rawSteps.length,numTotalGeneratorMetadata:rawGens.length,status:'CASCADE_RUN_STATUS_IDLE'};
 assert.deepEqual(trajectoryMetrics(compactRaw),trajectoryMetrics(fullRaw));
 assert.deepEqual(usageRecords(compactRaw,id),usageRecords(fullRaw,id));
 assert.ok(Buffer.byteLength(JSON.stringify(compactRaw))<Buffer.byteLength(JSON.stringify(fullRaw)));
 assert.equal(compactRaw.trajectory.generatorMetadata[0].chatModel.chatStartMetadata,undefined);
 assert.ok(compactRaw.trajectory.generatorMetadata[2].chatModel.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown);
 assert.equal(client.reader.cachedBytes,Buffer.byteLength(JSON.stringify({steps:compactRaw.trajectory.steps,generatorMetadata:compactRaw.trajectory.generatorMetadata})));
 // Incremental append must preserve exact byte accounting and numeric parity.
 const nextU=rawSteps.length,nextP=nextU+1;
 state.steps=[...rawSteps,
  {type:'CORTEX_STEP_TYPE_USER_INPUT'},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_DONE',metadata:{createdAt:new Date(baseMs+12*60000).toISOString()},plannerResponse:{response:'ok'}},
 ];
 state.generators=[...rawGens,{stepIndices:[nextP],chatModel:{modelDisplayName:'Gemini 4 Carbon (High)',responseModel:'gemini-4-carbon',streamingDuration:'2s',timeToFirstToken:'1s',
  usage:{responseId:'req-12',apiProvider:'API_PROVIDER_GOOGLE_GEMINI',inputTokens:'1000',cacheReadTokens:'9000',cacheWriteTokens:'0',outputTokens:'300',responseOutputTokens:'200',thinkingOutputTokens:'100'},
  chatStartMetadata:{startStepIndex:nextU,contextWindowMetadata:{estimatedTokensUsed:16000,maxContextTokens:512000}}}}];
 state.summary=summary(state.steps.length,'CASCADE_RUN_STATUS_IDLE','2026-11-28T02:00:00Z');
 client.call=async(method,body={})=>{
  if(method==='GetAllCascadeTrajectories')return {trajectorySummaries:{[id]:state.summary}};
  if(method==='GetCascadeTrajectorySteps')return {steps:state.steps.slice(body.stepOffset)};
  return {generatorMetadata:state.generators.slice(body.generatorMetadataOffset)};
 };
 const incRaw=await client.trajectory(id,{summary:state.summary});
 const fullInc={trajectory:{cascadeId:id,steps:state.steps,generatorMetadata:state.generators},numTotalSteps:state.steps.length,numTotalGeneratorMetadata:state.generators.length,status:'CASCADE_RUN_STATUS_IDLE'};
 assert.deepEqual(trajectoryMetrics(incRaw),trajectoryMetrics(fullInc));
 assert.deepEqual(usageRecords(incRaw,id),usageRecords(fullInc,id));
 assert.equal(client.reader.cachedBytes,Buffer.byteLength(JSON.stringify({steps:incRaw.trajectory.steps,generatorMetadata:incRaw.trajectory.generatorMetadata})));
});
test('immutable historical generators without stepIndices do not rewind incremental metadata reads to 0',async()=>{
 const {client,state}=fixture();
 state.steps=[{type:'USER_INPUT',i:0}];
 state.generators=[];
 for(let r=0;r<10;r++){
  const p=state.steps.length;
  state.steps.push({type:'PLANNER_RESPONSE',i:p});
  // Generator 1 has no stepIndices (e.g. historical compaction call), far behind the tail.
  state.generators.push(r===1?{i:r}:{i:r,stepIndices:[p]});
 }
 state.summary=summary(state.steps.length,'CASCADE_RUN_STATUS_RUNNING');
 await client.trajectory(id);
 state.calls=[];
 await client.trajectory(id);
 const genCall=state.calls.find(([m])=>m==='GetCascadeTrajectoryGeneratorMetadata');
 const stepCall=state.calls.find(([m])=>m==='GetCascadeTrajectorySteps');
 assert.equal(genCall[1].generatorMetadataOffset,9);
 assert.equal(stepCall[1].stepOffset,10);
});
test('refreshSummary stays incremental and cold loads catch up trailing steps emitted mid-transfer',async()=>{
 const {client,state}=fixture();
 state.steps=[{type:'USER_INPUT',i:0},{type:'PLANNER_RESPONSE',i:1},{type:'RUN_COMMAND',i:2},{type:'PLANNER_RESPONSE',i:3}];
 state.generators=[{i:0,stepIndices:[1]},{i:1,stepIndices:[3]}];
 state.summary=summary(4,'CASCADE_RUN_STATUS_RUNNING');
 // Simulate a 5th step + 3rd generator arriving while cold fetchSteps(offset:0) is in flight
 let coldStepsDone=false;
 const orig=client.call.bind(client);
 client.call=async(m,b={})=>{
  if(m==='GetCascadeTrajectorySteps'&&b.stepOffset===0&&!coldStepsDone){
   coldStepsDone=true;
   const firstPage=state.steps.slice(0,4);
   state.steps.push({type:'PLANNER_RESPONSE',i:4});
   state.generators.push({i:2,stepIndices:[4]});
   return {steps:firstPage};
  }
  return orig(m,b);
 };
 const cold=await client.trajectory(id);
 assert.equal(cold.trajectory.steps.length,5,'Cold load catches up 1 trailing step instead of throwing away the whole transfer');
 assert.equal(cold.trajectory.generatorMetadata.length,3);
 // refreshSummary (used by forceSession) refreshes GetAllCascadeTrajectories while staying incremental
 state.calls=[];
 state.steps.push({type:'RUN_COMMAND',i:5});
 state.summary=summary(6,'CASCADE_RUN_STATUS_RUNNING','2026-10-13T01:05:00Z');
 const inc=await client.trajectory(id,{refreshSummary:true});
 assert.equal(inc.trajectory.steps.length,6);
 assert.ok(state.calls.some(([m])=>m==='GetAllCascadeTrajectories'));
 const stepCall=state.calls.find(([m])=>m==='GetCascadeTrajectorySteps');
 assert.ok(stepCall[1].stepOffset>0,`refreshSummary must stay incremental, got offset ${stepCall[1].stepOffset}`);
});
