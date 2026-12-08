// Statistics-only acquisition. Host schemas accept offsets, not page sizes.
// Cached immutable prefixes are local numeric/structural projections only.
import { seconds, toolCategoryCode } from './metrics.mjs';
import { classifyErrorReason } from './trajectory-json.mjs';
const settled=s=>/IDLE|DONE|COMPLETED|CANCELLED|CANCELED|STOPPED|FAILED|ERROR/.test(String(s||''));
const settledStep=s=>/DONE|COMPLETED|CLEARED|CANCELLED|CANCELED|STOPPED|FAILED|ERROR|SKIPPED/i.test(String(s||''));
const pendingCheckpoint=s=>/CHECKPOINT/i.test(String(s?.type||''))&&(s?.status?!settledStep(s.status):Boolean((s?.metadata?.startedAt||s?.metadata?.createdAt)&&!s?.metadata?.completedAt));
const pendingPlanner=s=>/PLANNER_RESPONSE/i.test(String(s?.type||''))&&/RUNNING|IN_PROGRESS|GENERATING|STREAMING|PENDING/i.test(String(s?.status||''))&&!s?.metadata?.finishedGeneratingAt&&!s?.metadata?.completedAt;
const pendingTool=s=>!/PLANNER_RESPONSE/i.test(String(s?.type||''))&&!settledStep(s?.status)&&Boolean(s?.metadata&&(s.metadata.startedAt||s.metadata.createdAt)&&!(s.metadata.completedAt||typeof s.metadata.e==='number')&&
 (/SEARCH_WEB|BROWSE|RUN_COMMAND|COMMAND|READ|WRITE|EDIT|CODE_ACTION|TOOL|MCP|LIST|GREP|VIEW|FIND|TERMINAL/i.test(String(s.type||''))||s.metadata.toolCall));
const parseTs=v=>typeof v==='number'?(Number.isFinite(v)?v:NaN):Date.parse(v||'');
function parseDurMs(v){const s=seconds(v);return s!==null?Math.round(s*1000):NaN;}
const COMPACT_EMPTY=Object.freeze({});
const COMPACT_USER_INPUT=Object.freeze({type:'USER_INPUT'});
const COMPACT_PLANNER_PLAIN=Object.freeze({type:'PLANNER_RESPONSE'});
const COMPACT_TOOL_ONLY_PR=Object.freeze({toolCalls:Object.freeze([Object.freeze({})])});
const COMPACT_PLANNER_TOOL_ONLY=Object.freeze({type:'PLANNER_RESPONSE',plannerResponse:COMPACT_TOOL_ONLY_PR});
export function compactHistoricalStep(s){
 if(!s||typeof s!=='object'||pendingCheckpoint(s)||pendingPlanner(s))return s;
 const typeStr=String(s.type||'');
 if(/CHECKPOINT/i.test(typeStr))return s;
 if(/USER_INPUT/i.test(typeStr)){
  const meta=s.metadata&&typeof s.metadata==='object'?s.metadata:null;
  const c=parseTs(meta?.c??meta?.createdAt);
  return Number.isFinite(c)?{type:'USER_INPUT',metadata:{c}}:COMPACT_USER_INPUT;
 }
 const meta=s.metadata&&typeof s.metadata==='object'?s.metadata:null;
 if(/SYSTEM_MESSAGE/i.test(typeStr)){
  const compact=s.compact===true||/\/compact\b|compacting\b|summarize\s+the\s+conversation/i.test(String(s.systemMessage?.message||''));
  return compact?{type:'SYSTEM_MESSAGE',compact:true}:COMPACT_EMPTY;
 }
 if(/ERROR_MESSAGE/i.test(typeStr)){
  const c=parseTs(meta?.c??meta?.createdAt);
  const rawErr=s.error||(s.errorMessage?.error?(s.errorMessage.error.shortError?classifyErrorReason(s.errorMessage.error.shortError,s.errorMessage.error.code):classifyErrorReason('',s.errorMessage.error.code)):null);
  return Number.isFinite(c)?{type:'ERROR_MESSAGE',metadata:{c},...(rawErr?{error:rawErr}:{})}:COMPACT_EMPTY;
 }
 if(/PLANNER_RESPONSE/i.test(typeStr)){
  const pr=s.plannerResponse;
  const toolOnly=Boolean(pr&&typeof pr==='object'&&Array.isArray(pr.toolCalls)&&pr.toolCalls.length>0&&!String(pr.response||'').trim()&&!String(pr.modifiedResponse||'').trim());
  const c=parseTs(meta?.c??meta?.createdAt);
  const v=parseTs(meta?.viewableAt);
  const f=parseTs(meta?.finishedGeneratingAt);
  const endFallback=Number.isFinite(f)?f:parseTs(meta?.completedAt??meta?.e);
  const w=typeof meta?.w==='number'&&Number.isFinite(meta.w)
   ?meta.w
   :(Number.isFinite(c)&&Number.isFinite(v)&&v>c?Math.round(v-c):NaN);
  const g=typeof meta?.g==='number'&&Number.isFinite(meta.g)
   ?meta.g
   :(Number.isFinite(v)&&Number.isFinite(f)&&f-v>=250?f-v:NaN);
  const td=typeof meta?.td==='number'&&Number.isFinite(meta.td)
   ?meta.td
   :parseDurMs(pr?.thinkingDuration);
  const hasC=Number.isFinite(c),hasW=Number.isFinite(w)&&w>0&&w<3600000,hasG=Number.isFinite(g)&&g>=250;
  const needE=Number.isFinite(endFallback)&&!(hasC&&hasW&&hasG);
  const hasTd=Number.isFinite(td)&&td>0;
  if(!hasC&&!hasW&&!hasG&&!needE&&!hasTd)return toolOnly?COMPACT_PLANNER_TOOL_ONLY:COMPACT_PLANNER_PLAIN;
  const cm={};
  if(hasC)cm.c=c;
  if(hasW)cm.w=w;
  if(hasG)cm.g=g;
  if(needE)cm.e=endFallback;
  if(hasTd)cm.td=td;
  return toolOnly?{type:'PLANNER_RESPONSE',metadata:cm,plannerResponse:COMPACT_TOOL_ONLY_PR}:{type:'PLANNER_RESPONSE',metadata:cm};
 }
 const isTool=/SEARCH_WEB|BROWSE|RUN_COMMAND|COMMAND|READ|WRITE|EDIT|CODE_ACTION|TOOL|MCP|LIST|GREP|VIEW|FIND|TERMINAL/i.test(typeStr)||Boolean(meta?.toolCall);
 if(isTool){
  const endMs=parseTs(meta?.e??meta?.completedAt);
  if(Number.isFinite(endMs)){
   const startMs=parseTs(meta?.s??meta?.startedAt??meta?.createdAt);
   if(!Number.isFinite(startMs))return COMPACT_EMPTY;
   const k=meta?.k||toolCategoryCode(typeStr,meta?.toolCall?.name);
   const rawName=String(meta?.n??meta?.toolCall?.name??'').trim();
   const nm=/^[a-z0-9_.:-]{1,64}$/i.test(rawName)?rawName:'';
   const compactMeta={s:startMs,e:endMs};
   if(k!=='o')compactMeta.k=k;
   if(nm)compactMeta.n=nm;
   return {type:'TOOL',metadata:compactMeta};
  }
  return settledStep(s.status)?COMPACT_EMPTY:s;
 }
 return COMPACT_EMPTY;
}
function compactHistoricalGenerator(g){
 const csm=g?.chatModel?.chatStartMetadata;
 if(!csm||typeof csm!=='object')return g;
 if(!Object.hasOwn(csm,'contextWindowMetadata')&&!Object.hasOwn(csm,'startStepIndex')&&!Object.hasOwn(csm,'checkpointIndex'))return g;
 if(csm.createdAt!==undefined)return {...g,chatModel:{...g.chatModel,chatStartMetadata:{createdAt:csm.createdAt}}};
 const {chatStartMetadata:_drop,...nextChat}=g.chatModel;
 return {...g,chatModel:nextChat};
}
const GUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WRAPPER_BYTES=Buffer.byteLength('{"steps":[],"generatorMetadata":[]}')-4;
const SINGLETON_BYTES=new Map([
 [COMPACT_EMPTY,Buffer.byteLength(JSON.stringify(COMPACT_EMPTY))],
 [COMPACT_USER_INPUT,Buffer.byteLength(JSON.stringify(COMPACT_USER_INPUT))],
 [COMPACT_PLANNER_PLAIN,Buffer.byteLength(JSON.stringify(COMPACT_PLANNER_PLAIN))],
 [COMPACT_PLANNER_TOOL_ONLY,Buffer.byteLength(JSON.stringify(COMPACT_PLANNER_TOOL_ONLY))],
]);
const itemBytes=v=>SINGLETON_BYTES.get(v)??Buffer.byteLength(JSON.stringify(v));
const arrayBytes=(prev,prevBytes,offset)=>{
 if(typeof prevBytes==='number'&&prev.length-offset<=offset){
  let b=prevBytes;
  for(let i=offset;i<prev.length;i++)b-=itemBytes(prev[i])+(i>0?1:0);
  return b;
 }
 let b=2;
 for(let i=0;i<offset;i++)b+=itemBytes(prev[i])+(i>0?1:0);
 return b;
};
const unavailable=()=>new Error('后台已重新连接，请等待刷新');
export class TrajectoryReader {
 // Serialized statistics budget, not transcript/response size. Local resource
 // experiments cover 1K/8K/32K records; 8 MiB bounds retained objects well below
 // the 32K-record case (~100 MiB extra heap). See docs/LONG_CONVERSATIONS.md.
 constructor(client,{budgetBytes=24*1024*1024,idleRecheckMs=10000}={}){this.client=client;this.budgetBytes=budgetBytes;this.idleRecheckMs=idleRecheckMs;}
 entries=new Map();epoch=0;endpoint=null;summaries=null;summaryAt=-Infinity;summaryPending=null;cachedBytes=0;
 reset(){this.epoch++;this.entries.clear();this.summaries=null;this.summaryAt=-Infinity;this.summaryPending=null;this.cachedBytes=0;}
 trim(keep){for(const [key,e]of this.entries){if(this.cachedBytes<=this.budgetBytes)break;if(key===keep||e.pending)continue;this.cachedBytes-=e.bytes;this.entries.delete(key);}}
 async summary(id,provided,force){
  if(provided)return provided;
  const summaryTtl = !settled(this.summaries?.[id]?.status) ? 450 : 1800;
  if(force||!this.summaries||this.client.now()-this.summaryAt>=summaryTtl){
   if(!this.summaryPending){const epoch=this.epoch;
    const pending=this.client.call('GetAllCascadeTrajectories').then(r=>{
     if(epoch!==this.epoch)throw unavailable();this.summaries=r.trajectorySummaries||{};this.summaryAt=this.client.now();
    }).finally(()=>{if(this.summaryPending===pending)this.summaryPending=null;});this.summaryPending=pending;
   }
   await this.summaryPending;
  }
  const s=this.summaries[id];
  if(!s){
   if(GUID.test(id)&&this.client?.localSummaries&&this.client?.server)return {status:'CASCADE_RUN_STATUS_IDLE'};
   throw new Error('会话暂时没有可用统计');
  }
  return s;
 }
 async read(id,{summary:provided,force=false,refreshSummary=false,signal=null}={}){
  if(signal?.aborted){const err=new Error('请求已取消');err.name='AbortError';throw err;}
  const endpoint=await this.client.discover();
  if(!this.endpoint||['pid','port','csrf'].some(k=>this.endpoint[k]!==endpoint[k])){this.reset();this.endpoint=endpoint;}
  let entry=this.entries.get(id);
  const attachWaiter=(target,sig)=>{
    target.waiters=(target.waiters||0)+1;
    let released=false;
    const release=()=>{
      if(released)return;released=true;
      target.waiters=Math.max(0,(target.waiters||1)-1);
      if(target.waiters===0&&target.controller&&!target.controller.signal.aborted)target.controller.abort();
    };
    if(!sig)return target.pending.finally(release);
    return new Promise((resolve,reject)=>{
      const onAbort=()=>{release();const err=new Error('请求已取消');err.name='AbortError';reject(err);};
      if(sig.aborted){onAbort();return;}
      sig.addEventListener('abort',onAbort,{once:true});
      target.pending.then(v=>{sig.removeEventListener('abort',onAbort);release();resolve(v);},e=>{sig.removeEventListener('abort',onAbort);release();reject(e);});
    });
  };
  if(entry?.pending)return attachWaiter(entry,signal);
  entry||={data:null,bytes:0};this.entries.set(id,entry);
  const epoch=this.epoch,current=()=>epoch===this.epoch&&this.entries.get(id)===entry;
  const controller=new AbortController();
  entry.controller=controller;entry.waiters=0;
  const assertCurrent=()=>{
    if(controller.signal.aborted){const err=new Error('请求已取消');err.name='AbortError';throw err;}
    if(!current())throw unavailable();
  };
  entry.pending=(async()=>{
   const summary=await this.summary(id,provided,force||refreshSummary);assertCurrent();
   const count=summary.stepCount===undefined?null:Number(summary.stepCount);if(count!==null&&(!Number.isSafeInteger(count)||count<0))throw new Error('会话统计分页数量无效');
   const mark=JSON.stringify([count,summary.lastModifiedTime,summary.status,summary.lastUserInputStepIndex]);
   const old=entry.data;
   const same=old&&entry.mark===mark;
   const hasPendingCheckpoint=Boolean(old?.trajectory?.steps?.some(pendingCheckpoint));
   if(!force&&same&&!hasPendingCheckpoint&&settled(summary.status)&&summary.lastModifiedTime&&this.client.now()-entry.verifiedAt<this.idleRecheckMs){this.entries.delete(id);this.entries.set(id,entry);return old;}
   // A changed settled history with no append may have been edited/compacted.
   const incremental=old&&!force&&count!==null&&count>=old.trajectory.steps.length&&(count>old.trajectory.steps.length||!settled(entry.summary?.status)||same);
   let stepOffset=0,metadataOffset=0;
   if(incremental){
    const lastInput=old.trajectory.steps.findLastIndex(s=>/USER_INPUT/.test(String(s?.type||'')));
    // The submitted input is immutable within a running turn. Start after it
    // so a large corpus is not downloaded on each generation-state refresh.
    stepOffset=lastInput<0?0:lastInput+1;
    const gs=old.trajectory.generatorMetadata;
    const hasValidStepIndices=g=>Array.isArray(g?.stepIndices)&&g.stepIndices.length>0&&g.stepIndices.every(i=>Number.isInteger(i)&&i>=0);
    if(gs.length){
     let lastAssociatedIdx=-1;
     for(let i=gs.length-1;i>=0;i--){if(hasValidStepIndices(gs[i])){lastAssociatedIdx=i;break;}}
     if(lastAssociatedIdx>=0){
      metadataOffset=Math.max(0,gs.length-1);
      const associated=gs[lastAssociatedIdx].stepIndices.filter(i=>i<old.trajectory.steps.length&&!/USER_INPUT/.test(String(old.trajectory.steps[i]?.type||'')));
      stepOffset=associated.length?Math.min(...associated):old.trajectory.steps.length;
      // Only rewind for unassociated metadata in the recent mutable tail; immutable
      // historical entries without stepIndices (e.g. compaction calls) must never
      // force a full-history metadata re-download on every poll.
      const tailStart=Math.max(0,gs.length-4);
      for(let i=tailStart;i<gs.length;i++){
       if(!hasValidStepIndices(gs[i])){metadataOffset=Math.min(metadataOffset,i);break;}
      }
     }else{
      metadataOffset=0;
     }
    }
    // Background tools, active planners and in-flight compactions can finish after
    // newer model requests or after summary.status becomes idle. Refresh from the
    // earliest one in the recent window so ancient orphaned steps never rewind to 0.
    const pendingWindowStart=Math.max(0,old.trajectory.steps.length-256);
    for(let i=pendingWindowStart;i<old.trajectory.steps.length;i++){
     const s=old.trajectory.steps[i];
     if(pendingCheckpoint(s)||pendingPlanner(s)||pendingTool(s)){stepOffset=Math.min(stepOffset,i);break;}
    }
   }
   const steps=incremental?old.trajectory.steps.slice(0,stepOffset):[];
   const generators=incremental?old.trajectory.generatorMetadata.slice(0,metadataOffset):[];
   const deadline=this.client.now()+30000;
   const check=()=>{assertCurrent();if(this.client.now()>deadline)throw new Error('会话统计分页读取超时');};
   let stepBytes=incremental?arrayBytes(old.trajectory.steps,entry.stepBytes,stepOffset):2;
   let genBytes=incremental?arrayBytes(old.trajectory.generatorMetadata,entry.genBytes,metadataOffset):2;
   const enforceBudget=()=>{if(WRAPPER_BYTES+stepBytes+genBytes>this.budgetBytes)throw new Error('会话统计数据超过内存预算');};
   enforceBudget();
   const compactStepsRange=(startIdx,endIdx)=>{
    for(let i=startIdx;i<endIdx;i++){
     const before=steps[i],after=compactHistoricalStep(before);
     if(after!==before){
      stepBytes+=itemBytes(after)-itemBytes(before);
      steps[i]=after;
     }
    }
   };
   let lastBreakdownIdx=-1;
   for(let i=generators.length-1;i>=0;i--){if(generators[i]?.chatModel?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown){lastBreakdownIdx=i;break;}}
   const compactGeneratorsRange=(startIdx,endIdx)=>{
    for(let i=startIdx;i<endIdx;i++){
     if(i===lastBreakdownIdx)continue;
     const before=generators[i],after=compactHistoricalGenerator(before);
     if(after!==before){
      genBytes+=itemBytes(after)-itemBytes(before);
      generators[i]=after;
     }
    }
   };
   const appendSteps=items=>{
    const base=steps.length,total=base+items.length;
    const compactBefore=Math.max(0,(count!==null?Math.max(total,count):total)-16);
    if(compactBefore>0&&base>0)compactStepsRange(Math.max(0,base-32),Math.min(base,compactBefore));
    for(let i=0;i<items.length;i++){
     const idx=base+i;
     const item=idx<compactBefore?compactHistoricalStep(items[i]):items[i];
     stepBytes+=itemBytes(item)+(steps.length>0?1:0);
     enforceBudget();
     steps.push(item);
    }
   };
   const appendGenerators=items=>{
    const base=generators.length,total=base+items.length;
    const prevBreakdownIdx=lastBreakdownIdx;
    for(let i=items.length-1;i>=0;i--){
     if(items[i]?.chatModel?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown){lastBreakdownIdx=base+i;break;}
    }
    const compactBefore=total-2;
    if(prevBreakdownIdx>=0&&prevBreakdownIdx!==lastBreakdownIdx&&prevBreakdownIdx<base&&prevBreakdownIdx<compactBefore){
     compactGeneratorsRange(prevBreakdownIdx,prevBreakdownIdx+1);
    }
    if(compactBefore>0&&base>0)compactGeneratorsRange(Math.max(0,base-4),Math.min(base,compactBefore));
    for(let i=0;i<items.length;i++){
     const idx=base+i;
     const item=(idx<compactBefore&&idx!==lastBreakdownIdx)?compactHistoricalGenerator(items[i]):items[i];
     genBytes+=itemBytes(item)+(generators.length>0?1:0);
     enforceBudget();
     generators.push(item);
    }
   };
   const fetchSteps=async()=>{
    while(count===null||steps.length<count){
     check();const page=await this.client.call('GetCascadeTrajectorySteps',{cascadeId:id,stepOffset:steps.length,trajectoryVerbosity:3},true,controller.signal);check();
     const items=page.steps||[];if(!Array.isArray(items))throw new Error('会话统计分页格式无效');
     if(!items.length){if(count===null)break;throw new Error('完整会话统计分页暂不可用');}appendSteps(items);
    }
   };
   const fetchGenerators=async()=>{
    for(;;){
     check();const page=await this.client.call('GetCascadeTrajectoryGeneratorMetadata',{cascadeId:id,generatorMetadataOffset:generators.length,includeMessages:false},true,controller.signal);check();
     const items=page.generatorMetadata||page.generatorMetadatas||[];if(!Array.isArray(items))throw new Error('会话统计分页格式无效');
     if(!items.length)break;appendGenerators(items);
    }
   };
   // Fetch steps and generator metadata concurrently to halve cold-load latency.
   await Promise.all([fetchSteps(),fetchGenerators()]);
   // If the conversation emitted 1-2 new steps while a large cold load was in flight,
   // fetch just that tiny tail instead of throwing away 50+ MB of downloaded history.
   for(let pass=0;pass<2;pass++){
    let maxRef=-1;
    for(const g of generators){
     for(const idx of g?.stepIndices||[])if(Number.isInteger(idx)&&idx>maxRef)maxRef=idx;
    }
    if(maxRef<steps.length)break;
    check();
    const tail=await this.client.call('GetCascadeTrajectorySteps',{cascadeId:id,stepOffset:steps.length,trajectoryVerbosity:3},true,controller.signal);
    check();
    const items=tail.steps||[];
    if(!Array.isArray(items)||!items.length)break;
    appendSteps(items);
   }
   const bytes=WRAPPER_BYTES+stepBytes+genBytes;
   if(bytes>this.budgetBytes)throw new Error('会话统计数据超过内存预算');
   // A growing host may still return newer metadata than flushed steps.
   // Do not cache or persist a mixed/incomplete revision.
   if(generators.some(g=>(g.stepIndices||[]).some(i=>Number.isInteger(i)&&i>=steps.length)))throw new Error('会话仍在更新，请等待下一次刷新');
   const value={trajectory:{cascadeId:id,steps,generatorMetadata:generators},numTotalSteps:steps.length,numTotalGeneratorMetadata:generators.length,status:summary.status,...(summary.lastUserInputTime?{lastUserInputTime:summary.lastUserInputTime}:{})};
   assertCurrent();this.cachedBytes-=entry.bytes;entry.bytes=bytes;entry.stepBytes=stepBytes;entry.genBytes=genBytes;this.cachedBytes+=bytes;
   entry.data=value;entry.summary=summary;entry.mark=mark;entry.verifiedAt=this.client.now();this.entries.delete(id);this.entries.set(id,entry);
   this.trim(id);
   return value;
  })().finally(()=>{entry.pending=null;entry.controller=null;if(!entry.data&&current())this.entries.delete(id);if(current())this.trim(id);});
  // Suppress unhandled rejection when all waiters abort before settlement.
  entry.pending.catch(()=>{});
  return attachWaiter(entry,signal);
 }
}
