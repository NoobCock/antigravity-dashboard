import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {TrajectoryJson} from '../trajectory-json.mjs';
import {AntigravityClient} from '../client.mjs';
import {trajectoryMetrics} from '../metrics.mjs';
import {usageRecords} from '../usage.mjs';
const id='11111111-1111-1111-1111-111111111111';
const record={trajectory:{cascadeId:id,steps:[{type:'USER_INPUT',userInput:{text:'PRIVATE PROMPT'}},
 {type:'PLANNER_RESPONSE',metadata:{createdAt:'2026-10-13T01:00:00Z'},plannerResponse:{response:'A short reply',toolCalls:[{arguments:'PRIVATE TOOL INPUT'}]}},
 {type:'RUN_COMMAND',metadata:{startedAt:'2026-10-13T01:00:00Z',completedAt:'2026-10-13T01:00:05Z',toolCall:{}},result:'PRIVATE OUTPUT'}],
 generatorMetadata:[{stepIndices:[1],chatModel:{messages:[{content:'PRIVATE CONTEXT'}],usage:{inputTokens:100,outputTokens:200,responseOutputTokens:200,cacheReadTokens:300,cacheWriteTokens:0,apiProvider:'API_PROVIDER_GOOGLE_GEMINI',responseId:'request-1'},
 modelDisplayName:'Gemini',streamingDuration:'2s',timeToFirstToken:{seconds:1,nanos:0},retryInfos:[{usage:{outputTokens:200}}],
 chatStartMetadata:{createdAt:'2026-10-13T01:00:00Z',contextWindowMetadata:{estimatedTokensUsed:400,maxContextTokens:10000}}}}]},numTotalSteps:3,numTotalGeneratorMetadata:1,status:'CASCADE_RUN_STATUS_IDLE'};
const project=(text,size=1)=>{const p=new TrajectoryJson();for(let i=0;i<text.length;i+=size)p.write(text.slice(i,i+size));return p.end();};
test('all statistical values and usage identities survive projection across single-character chunks',()=>{
 const raw=JSON.stringify(record),small=project(raw);
 assert.deepEqual(trajectoryMetrics(small),trajectoryMetrics(record));assert.deepEqual(usageRecords(small,id),usageRecords(record,id));
 assert.ok(!JSON.stringify(small).includes('PRIVATE'));assert.equal(small.trajectory.steps.length,3);
 assert.deepEqual(small,project(raw,65));
});
test('escaped response text retains only its trimmed presence; tool calls retain presence, not arguments',()=>{
 for(const response of ['', ' \u2000\n', ' \u2000正文🧩']){
  const raw={trajectory:{steps:[{plannerResponse:{response,toolCalls:response?['private']:[]}}]}};
  const reduced=project(JSON.stringify(raw));const planner=reduced.trajectory.steps[0].plannerResponse;
  assert.equal(Boolean(planner.response.trim()),Boolean(response.trim()));assert.equal(planner.toolCalls.length,raw.trajectory.steps[0].plannerResponse.toolCalls.length);
 }
});
test('malformed JSON is rejected even in discarded fields',()=>{
 for(const text of ['{"ignored":"bad\\x"}','{"ignored":"bad\\uABQ1"}','{"ignored":[1,]}','{"ignored":{"x":1,}}','{"ignored":01}','{"trajectory":{}}garbage','{"ignored":"unterminated','{"ignored":"\n"}'])assert.throws(()=>project(text));
 const p=new TrajectoryJson({maxRetainedBytes:1});assert.throws(()=>p.write('{"trajectory":{}}'),/上限/);
 assert.deepEqual(project('{"__proto__":{"usage":"private"},"constructor":"private"}'),{});
});
test('step and generator page schemas preserve array offsets and distinct metadata spelling',()=>{
 assert.deepEqual(project(JSON.stringify({steps:record.trajectory.steps})).steps.length,3);
 assert.equal(project(JSON.stringify({generatorMetadatas:record.trajectory.generatorMetadata})).generatorMetadatas.length,1);
});
test('checkpoint summary is projected to UTF-8 byte length without retaining text and non-checkpoint steps strip status/modelUsage',()=>{
 const summaryText='PRIVATE SUMMARY 中文🧩\nline2';
 const compacted={trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',status:'CORTEX_STEP_STATUS_DONE',userInput:{text:'PRIVATE'}},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_DONE',metadata:{modelUsage:{outputTokens:'999'}},plannerResponse:{response:'ok'}},
  {type:'CORTEX_STEP_TYPE_USER_INPUT',status:'CORTEX_STEP_STATUS_DONE',userInput:{text:'/compact'}},
  {type:'CORTEX_STEP_TYPE_CHECKPOINT',status:'CORTEX_STEP_STATUS_DONE',metadata:{completedAt:'2026-11-21T14:03:09Z'},checkpoint:{checkpointIndex:3,includedStepIndexEnd:3,sessionSummary:summaryText}},
 ],generatorMetadata:[{stepIndices:[1],chatModel:{modelDisplayName:'Gemini',usage:{inputTokens:'100000',outputTokens:'200',responseOutputTokens:'200',apiProvider:'API_PROVIDER_GOOGLE_GEMINI',responseId:'r1'},streamingDuration:'2s',
  chatStartMetadata:{startStepIndex:0,checkpointIndex:2,contextWindowMetadata:{estimatedTokensUsed:100000,maxContextTokens:256000,tokenBreakdown:{totalTokens:100000,groups:[{name:'PRIVATE GROUP',type:'TOKEN_TYPE_SYSTEM_PROMPT',source:'TOKEN_SOURCE_SYSTEM',numTokens:5000,children:[{name:'PRIVATE CHILD',numTokens:5000}]},{name:'Chat Messages',type:'TOKEN_TYPE_CHAT_MESSAGES',numTokens:95000}]}}}}}]},numTotalSteps:4,numTotalGeneratorMetadata:1,status:'CASCADE_RUN_STATUS_IDLE'};
 const wire=JSON.stringify(compacted);
 const oneChar=project(wire,1),chunked=project(wire,37);
 assert.deepEqual(oneChar,chunked);
 assert.ok(!JSON.stringify(oneChar).includes('PRIVATE'));
 assert.equal(oneChar.trajectory.steps[1].status,undefined);
 assert.equal(oneChar.trajectory.steps[1].metadata?.modelUsage,undefined);
 assert.equal(oneChar.trajectory.steps[3].status,'CORTEX_STEP_STATUS_DONE');
 assert.equal(oneChar.trajectory.steps[3].checkpoint.sessionSummary,Buffer.byteLength(summaryText,'utf8'));
 assert.deepEqual(trajectoryMetrics(oneChar),trajectoryMetrics(compacted));
 assert.equal(trajectoryMetrics(oneChar).context.usedTokens,5000+Math.ceil(Buffer.byteLength(summaryText,'utf8')/4));
});
test('single-attempt retryInfos and redundant step timestamps are stripped while multi-attempt retry-scope detection is preserved',()=>{
 const multi={trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',metadata:{createdAt:'2026-11-24T01:00:00Z',startedAt:'2026-11-24T01:00:00Z',completedAt:'2026-11-24T01:00:01Z'}},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',metadata:{createdAt:'2026-11-24T01:00:02Z',startedAt:'2026-11-24T01:00:02Z',completedAt:'2026-11-24T01:00:04Z'},plannerResponse:{response:'ok'}},
  {type:'CORTEX_STEP_TYPE_RUN_COMMAND',metadata:{createdAt:'2026-11-24T01:00:04Z',startedAt:'2026-11-24T01:00:05Z',completedAt:'2026-11-24T01:00:10Z',toolCall:{}}},
 ],generatorMetadata:[
  {stepIndices:[1],chatModel:{modelDisplayName:'Gemini',streamingDuration:'2s',usage:{inputTokens:'100',outputTokens:'200',responseOutputTokens:'200',apiProvider:'API_PROVIDER_GOOGLE_GEMINI',responseId:'r1'},retryInfos:[{usage:{inputTokens:'100',outputTokens:'200',responseOutputTokens:'200',responseId:'r1'}}]}},
  {stepIndices:[1],chatModel:{modelDisplayName:'Gemini',streamingDuration:'2s',usage:{inputTokens:'100',outputTokens:'200',responseOutputTokens:'200',apiProvider:'API_PROVIDER_GOOGLE_GEMINI',responseId:'r2'},retryInfos:[{usage:{inputTokens:'100',outputTokens:'50',responseOutputTokens:'50',responseId:'r2-a'}},{usage:{inputTokens:'100',outputTokens:'200',responseOutputTokens:'200',responseId:'r2-b'}}]}},
 ]},numTotalSteps:3,numTotalGeneratorMetadata:2,status:'CASCADE_RUN_STATUS_IDLE'};
 const projected=project(JSON.stringify(multi),19);
 assert.equal(projected.trajectory.steps[0].metadata,undefined);
 assert.deepEqual(projected.trajectory.steps[1].metadata,{createdAt:'2026-11-24T01:00:02Z'});
 assert.deepEqual(projected.trajectory.steps[2].metadata,{startedAt:'2026-11-24T01:00:05Z',completedAt:'2026-11-24T01:00:10Z',toolCall:true});
 assert.equal(projected.trajectory.generatorMetadata[0].chatModel.retryInfos,undefined);
 assert.equal(projected.trajectory.generatorMetadata[1].chatModel.retryInfos.length,2);
 assert.equal(projected.trajectory.generatorMetadata[1].chatModel.retryInfos[0].usage.inputTokens,undefined);
 assert.deepEqual(trajectoryMetrics(projected),trajectoryMetrics(multi));
 assert.deepEqual(usageRecords(projected,id),usageRecords(multi,id));
 assert.equal(trajectoryMetrics(projected).timingReasons['retry-scope'],1);
});
test('a real HTTP step page above the old 32 MiB cap restores all metrics without whole-trajectory RPCs',async t=>{
 const head=JSON.stringify({steps:record.trajectory.steps}).slice(0,-1)+',"largeToolOutput":"',tail='"}',chunk='x'.repeat(64*1024);let wireBytes=0,scans=0;const methods=[];
 const server=createServer(async(req,res)=>{
  let text='';for await(const c of req)text+=c;const body=JSON.parse(text),method=req.url.split('/').at(-1);methods.push(method);res.writeHead(200,{'Content-Type':'application/json'});
  if(method==='GetAllCascadeTrajectories'){res.end(JSON.stringify({trajectorySummaries:{[id]:{stepCount:3,lastModifiedTime:'2026-10-13T01:00:00Z',status:record.status}}}));return;}
  if(method==='GetCascadeTrajectoryGeneratorMetadata'){assert.equal(body.includeMessages,false);res.end(JSON.stringify({generatorMetadata:body.generatorMetadataOffset===0?record.trajectory.generatorMetadata:[]}));return;}
  assert.equal(method,'GetCascadeTrajectorySteps');assert.equal(body.stepOffset,0);
  res.write(head);wireBytes+=Buffer.byteLength(head);
  for(let i=0;i<640;i++){wireBytes+=chunk.length;if(!res.write(chunk))await once(res,'drain');}
  res.end(tail);wireBytes+=Buffer.byteLength(tail);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections?.();return new Promise(r=>server.close(r));});
 const port=server.address().port,client=new AntigravityClient({paths:()=>({log:'fixture'}),readLog:async()=>`listening on random port at ${port} for HTTP\n`,
 processes:async()=>{scans++;return [{ProcessId:42,CommandLine:'language_server --standalone --csrf_token=fixture',Ports:[port]}];}});
 const raw=await client.trajectory(id);assert.ok(wireBytes>32*1024*1024);assert.ok(Buffer.byteLength(JSON.stringify(raw))<4096);assert.ok(!methods.includes('GetCascadeTrajectory'));
 assert.deepEqual(trajectoryMetrics(raw),trajectoryMetrics(record));assert.deepEqual(usageRecords(raw,id),usageRecords(record,id));assert.equal(scans,1);
 assert.equal(trajectoryMetrics(raw).tps,100);assert.equal(trajectoryMetrics(raw).cache.hitRate,.75);
 console.log(JSON.stringify({longConversationRegression:true,wireBytes,retainedBytes:Buffer.byteLength(JSON.stringify(raw)),context:trajectoryMetrics(raw).context.usedTokens,cache:trajectoryMetrics(raw).cache.hitRate}));
});
test('running/generating PLANNER_RESPONSE projects live streamBytes and incomplete CLEARED tools preserve status while completed tools strip status',()=>{
 const runningRaw={status:'CASCADE_RUN_STATUS_RUNNING',trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',userInput:{text:'SECRET PROMPT'}},
  {type:'CORTEX_STEP_TYPE_GENERIC',status:'CORTEX_STEP_STATUS_CLEARED',
   metadata:{createdAt:'2026-11-24T11:10:28Z',startedAt:'2026-11-24T11:10:51Z',toolCall:{args:'SECRET CLEARED'}},},
  {type:'CORTEX_STEP_TYPE_RUN_COMMAND',status:'CORTEX_STEP_STATUS_DONE',
   metadata:{createdAt:'2026-11-27T13:35:40Z',startedAt:'2026-11-27T13:35:41Z',completedAt:'2026-11-27T13:35:43Z',toolCall:{args:'SECRET DONE'}}},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_GENERATING',
   metadata:{createdAt:'2026-11-27T13:35:44Z',viewableAt:'2026-11-27T13:35:50Z'},
   plannerResponse:{thinking:'SECRET THINKING 思考链',response:'SECRET REPLY 回复',toolCalls:[{name:'edit_file',args:'SECRET CODE'}]}},
 ],generatorMetadata:[]}};
 const projected=project(JSON.stringify(runningRaw),17);
 assert.equal(JSON.stringify(projected).includes('SECRET'),false);
 assert.equal(projected.trajectory.steps[1].status,'CORTEX_STEP_STATUS_CLEARED');
 assert.equal(projected.trajectory.steps[2].status,undefined);
 assert.equal(projected.trajectory.steps[3].status,'CORTEX_STEP_STATUS_GENERATING');
 const mProj=trajectoryMetrics(projected),mRaw=trajectoryMetrics(runningRaw);
 assert.deepEqual(mProj,mRaw);
 assert.equal(mProj.liveTiming.activeToolStartedAt,null);
 assert.equal(mProj.liveTiming.activeModelStartedAt,'2026-11-27T13:35:44.000Z');
 assert.equal(mProj.liveStream.bytes>30,true);
 assert.equal(mProj.liveStream.hasFirstToken,true);
});
test('chatModel strips redundant messageId and duplicate model enums while preserving fallback identity',()=>{
 const sample={trajectory:{cascadeId:id,steps:[
  {type:'USER_INPUT'},
  {type:'PLANNER_RESPONSE',metadata:{createdAt:'2026-11-28T01:00:00Z'},plannerResponse:{response:'ok'}},
  {type:'PLANNER_RESPONSE',metadata:{createdAt:'2026-11-28T01:00:10Z'},plannerResponse:{response:'ok'}},
 ],generatorMetadata:[
  {stepIndices:[1],chatModel:{model:'MODEL_PLACEHOLDER_M35',modelDisplayName:'Claude Opus 4.6 (Thinking)',responseModel:'claude-opus-4-6-thinking',streamingDuration:'2s',
   usage:{inputTokens:'100',outputTokens:'200',responseOutputTokens:'200',cacheReadTokens:'300',apiProvider:'API_PROVIDER_ANTHROPIC_VERTEX',responseId:'req_1',messageId:'msg_1',model:'MODEL_PLACEHOLDER_M35'}}},
  {stepIndices:[2],chatModel:{model:'MODEL_PLACEHOLDER_M35',streamingDuration:'2s',
   usage:{inputTokens:'50',outputTokens:'100',responseOutputTokens:'100',apiProvider:'API_PROVIDER_ANTHROPIC_VERTEX',messageId:'msg_only_2',model:'MODEL_PLACEHOLDER_M35'}}},
 ]},numTotalSteps:3,numTotalGeneratorMetadata:2,status:'CASCADE_RUN_STATUS_IDLE'};
 const projected=project(JSON.stringify(sample),23);
 const [g0,g1]=projected.trajectory.generatorMetadata;
 assert.equal(g0.chatModel.usage.messageId,undefined);
 assert.equal(g0.chatModel.model,undefined);
 assert.equal(g0.chatModel.usage.model,undefined);
 assert.equal(g1.chatModel.usage.messageId,'msg_only_2');
 assert.equal(g1.chatModel.model,'MODEL_PLACEHOLDER_M35');
 assert.deepEqual(trajectoryMetrics(projected),trajectoryMetrics(sample));
 assert.deepEqual(usageRecords(projected,id),usageRecords(sample,id));
});
test('retains thinkingDuration, toolCall.name, and ERROR_MESSAGE createdAt without leaking USER_INPUT metadata or private args',()=>{
 const raw={trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',metadata:{createdAt:'2026-12-01T10:00:00Z'},userInput:{text:'PRIVATE USER PROMPT'}},
  {type:'CORTEX_STEP_TYPE_ERROR_MESSAGE',metadata:{createdAt:'2026-12-01T10:05:00Z',extra:'PRIVATE_ERR'},errorMessage:{error:{shortError:'PRIVATE STREAM TIMEOUT'}}},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',metadata:{createdAt:'2026-12-01T10:05:01Z',viewableAt:'2026-12-01T10:05:06Z',finishedGeneratingAt:'2026-12-01T10:05:16Z'},
   plannerResponse:{thinkingDuration:'10s',thinking:'PRIVATE THINKING',response:'PRIVATE REPLY',toolCalls:[{id:'c1',name:'edit_file',argumentsJson:'{"path":"C:/secret.txt"}'}]}},
  {type:'CORTEX_STEP_TYPE_GENERIC',status:'CORTEX_STEP_STATUS_RUNNING',metadata:{startedAt:'2026-12-01T10:05:16Z',toolCall:{name:'edit_file',argumentsJson:'SECRET'}}},
 ],generatorMetadata:[
  {stepIndices:[2],chatModel:{modelDisplayName:'Gemini 4 Carbon',streamingDuration:'10s',timeToFirstToken:'5s',
   usage:{inputTokens:'100',outputTokens:'400',responseOutputTokens:'200',thinkingOutputTokens:'200',apiProvider:'API_PROVIDER_GOOGLE_GEMINI',responseId:'tj1'}}},
 ]},numTotalSteps:4,numTotalGeneratorMetadata:1,status:'CASCADE_RUN_STATUS_RUNNING',lastUserInputTime:'2026-12-01T10:00:00Z'};
 const projected=project(JSON.stringify(raw),13);
 assert.ok(!JSON.stringify(projected).includes('PRIVATE'));
 assert.ok(!JSON.stringify(projected).includes('secret.txt'));
 assert.equal(projected.trajectory.steps[0].metadata,undefined);
 assert.deepEqual(projected.trajectory.steps[1].metadata,{createdAt:'2026-12-01T10:05:00Z'});
 assert.equal(projected.trajectory.steps[2].plannerResponse.thinkingDuration,'10s');
 assert.equal(projected.trajectory.steps[3].metadata.toolCall.name,'edit_file');
 assert.deepEqual(trajectoryMetrics(projected).workBreakdown,trajectoryMetrics(raw).workBreakdown);
 assert.equal(trajectoryMetrics(projected).liveActivity.stage,'edit');
});
test('projects sanitized ERROR_MESSAGE classifications and compact SYSTEM_MESSAGE flags without retaining secrets',()=>{
 const raw={trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',metadata:{createdAt:'2026-12-01T14:00:00Z'},userInput:{items:[{text:'/compact'}]}},
  {type:'CORTEX_STEP_TYPE_SYSTEM_MESSAGE',status:'CORTEX_STEP_STATUS_DONE',systemMessage:{message:'/compact SECRET_NOTE'}},
  {type:'CORTEX_STEP_TYPE_SYSTEM_MESSAGE',status:'CORTEX_STEP_STATUS_DONE',systemMessage:{message:'normal SECRET_SYSTEM_NOTE'}},
  {type:'CORTEX_STEP_TYPE_ERROR_MESSAGE',metadata:{createdAt:'2026-12-01T14:10:00Z'},errorMessage:{error:{userErrorMessage:'stream idle timeout (10m0s) calling https://secret-internal.example/v1?token=SECRET_KEY',shortError:'stream idle timeout (10m0s)'}}},
  {type:'CORTEX_STEP_TYPE_ERROR_MESSAGE',metadata:{createdAt:'2026-12-01T14:11:00Z'},errorMessage:{error:{shortError:'wsasend: An existing connection was forcibly closed by the remote host SECRET_HOST'}}},
 ],generatorMetadata:[]},status:'CASCADE_RUN_STATUS_IDLE'};
 const projected=project(JSON.stringify(raw),19);
 const s=JSON.stringify(projected);
 assert.equal(s.includes('SECRET'),false);
 assert.equal(s.includes('secret-internal.example'),false);
 assert.equal(projected.trajectory.steps[1].compact,true);
 assert.equal(projected.trajectory.steps[2].compact,undefined);
 assert.deepEqual(projected.trajectory.steps[3].error,{kind:'stream-timeout',detail:'10m0s'});
 assert.deepEqual(projected.trajectory.steps[4].error,{kind:'conn-closed',detail:'wsasend'});
 const traceBeforeFollowUp=trajectoryMetrics(projected).recentTrace;
 assert.equal(traceBeforeFollowUp[1].errKind,'stream-timeout');
 assert.equal(traceBeforeFollowUp[2].errKind,'conn-closed');
 const withNextTurn={...projected,trajectory:{...projected.trajectory,steps:[...projected.trajectory.steps,{type:'CORTEX_STEP_TYPE_USER_INPUT',metadata:{createdAt:'2026-12-01T14:12:00Z'}}]}};
 assert.deepEqual(trajectoryMetrics(withNextTurn).previousFailure,{count:2,kind:'conn-closed',detail:'wsasend',lastAt:'2026-12-01T14:11:00.000Z'});
});
test('modifiedResponse streaming activates generating stage without double-counting and 32K steps stay within budget',()=>{
 const modOnly={status:'CASCADE_RUN_STATUS_RUNNING',trajectory:{cascadeId:id,steps:[
  {type:'CORTEX_STEP_TYPE_USER_INPUT',metadata:{createdAt:'2026-12-01T15:00:00Z'}},
  {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',status:'CORTEX_STEP_STATUS_GENERATING',metadata:{createdAt:'2026-12-01T15:00:01Z'},
   plannerResponse:{thinking:'plan',modifiedResponse:'Streaming visible answer text'}},
 ],generatorMetadata:[]}};
 const projMod=project(JSON.stringify(modOnly),11);
 const mProj=trajectoryMetrics(projMod),mRaw=trajectoryMetrics(modOnly);
 assert.deepEqual(mProj,mRaw);
 assert.equal(mProj.liveTiming.waitingFirstToken,false);
 assert.equal(mProj.liveActivity.stage,'generating');
 assert.equal(mProj.liveStream.hasFirstToken,true);
 assert.equal(mProj.liveStream.bytes,Buffer.byteLength('plan','utf8')+Buffer.byteLength('Streaming visible answer text','utf8'));

 const bigSteps=[];
 for(let i=0;i<33000;i++){
  bigSteps.push({type:'CORTEX_STEP_TYPE_VIEW_FILE',status:'CORTEX_STEP_STATUS_DONE',metadata:{createdAt:'2026-12-01T10:00:00.000000Z',viewableAt:'2026-12-01T10:00:01.000000Z',finishedGeneratingAt:'2026-12-01T10:00:01.000000Z',startedAt:'2026-12-01T10:00:01.000000Z',completedAt:'2026-12-01T10:00:01.500000Z',toolCall:{name:'read_file',argumentsJson:'{"path":"x"}'}}});
 }
 const p=new TrajectoryJson();
 p.write(JSON.stringify({steps:bigSteps}));
 const bigProj=p.end();
 assert.equal(bigProj.steps.length,33000);
});
