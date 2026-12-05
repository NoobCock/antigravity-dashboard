// Local usage ledger. Never stores prompts, credentials or raw request IDs.
import {readFile,writeFile,mkdir,rename,readdir,unlink,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {tokenCount,requestCacheMetrics} from './metrics.mjs';
import {resolveModelPricing,tokenCostUsd,canonicalModelName,modelEffortTier} from './pricing.mjs';
import {platformPaths} from '../../compat/platform.mjs';
const HASH=/^[a-f0-9]{64}$/,GUID=/^[a-f0-9-]{36}$/i;
const hash=value=>createHash('sha256').update(value).digest('hex');
const identityHashCache=new Map();
const hashIdentity=value=>{
  let digest=identityHashCache.get(value);
  if(digest!==undefined)return digest;
  digest=hash(value);
  if(identityHashCache.size>=32768)identityHashCache.clear();
  identityHashCache.set(value,digest);
  return digest;
};
const sameRecords=(a,b)=>{
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++){
    const x=a[i],y=b[i];
    if(x.id!==y.id||x.at!==y.at||x.model!==y.model||x.uncached!==y.uncached||x.cacheRead!==y.cacheRead||x.cacheWrite!==y.cacheWrite||x.output!==y.output||x.partial!==y.partial||x.timeBasis!==y.timeBasis)return false;
  }
  return true;
};
const keys=['uncached','cacheRead','cacheWrite','output'];
const PROJECT_KEY=/^[a-f0-9]{16}$/;
export const UNASSIGNED_PROJECT_KEY='__unassigned__';
const cleanModel=value=>String(value||'Unknown').replace(/[\x00-\x1f\x7f]/g,'').slice(0,120);
const cleanLabel=(value,max=80)=>String(value||'').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,max);
export function normalizeProject(input){
  if(!input||typeof input!=='object')return null;
  const key=typeof input.key==='string'?input.key.trim().toLowerCase():'';
  const name=cleanLabel(input.name,80);
  if(!PROJECT_KEY.test(key)||!name)return null;
  const parent=cleanLabel(input.parent,60);
  return parent?{key,name,parent}:{key,name};
}
function projectFromUri(rawUri){
  if(typeof rawUri!=='string'||!rawUri.trim())return null;
  let str=rawUri.trim();
  try{str=decodeURIComponent(str);}catch{}
  const unc=str.startsWith('file://')&&!str.startsWith('file:///');
  if(str.startsWith('file://'))str=str.slice(7);
  str=str.replace(/\\/g,'/');
  if(!unc)str=str.replace(/^\/+([a-zA-Z]:\/)/,'$1');
  str=str.replace(/\/+$/,'');
  if(!str)return null;
  const normalized=(unc?'//':'')+str.replace(/^([a-zA-Z]):/,(_,d)=>d.toLowerCase()+':');
  const parts=normalized.split('/').filter(Boolean);
  if(!parts.length)return null;
  const name=cleanLabel(parts.at(-1),80);
  if(!name||/^[a-z]:$/i.test(name))return null;
  const parentRaw=parts.length>=2?parts.at(-2):'';
  const parent=parentRaw&&!/^[a-z]:$/i.test(parentRaw)?cleanLabel(parentRaw,60):'';
  const key=hashIdentity('project:'+normalized.toLowerCase()).slice(0,16);
  return parent?{key,name,parent}:{key,name};
}
function lookupSummary(map,id){
  if(!map||typeof id!=='string'||!id)return null;
  if(map instanceof Map)return map.get(id)||map.get(id.toLowerCase())||null;
  if(map[id])return map[id];
  const low=id.toLowerCase();
  if(map[low])return map[low];
  for(const k of Object.keys(map))if(k.toLowerCase()===low)return map[k];
  return null;
}
export function extractProjectFromSummary(summary,summaryMap=null,visited=new Set(),ownId=null){
  if(!summary||typeof summary!=='object')return null;
  const selfId=(typeof ownId==='string'&&ownId?ownId:typeof summary.trajectoryId==='string'?summary.trajectoryId:'').toLowerCase();
  if(selfId)visited.add(selfId);
  // Subagent branch/share workspaces spawn temp folders; inherit parent/root project first so tokens don't go AWOL.
  if(summaryMap&&typeof summaryMap==='object'){
    for(const refId of [summary.trajectoryMetadata?.rootConversationId,summary.trajectoryMetadata?.parentConversationId]){
      if(typeof refId!=='string'||!refId)continue;
      const refLow=refId.toLowerCase();
      if(refLow===selfId||visited.has(refLow))continue;
      const target=lookupSummary(summaryMap,refId);
      if(!target)continue;
      visited.add(refLow);
      const inherited=extractProjectFromSummary(target,summaryMap,visited,refId);
      if(inherited)return inherited;
    }
  }
  const wsList=[...(Array.isArray(summary.workspaces)?summary.workspaces:[]),...(Array.isArray(summary.trajectoryMetadata?.workspaces)?summary.trajectoryMetadata.workspaces:[])];
  for(const ws of wsList){
    const proj=projectFromUri(ws?.workspaceFolderAbsoluteUri||ws?.gitRootAbsoluteUri);
    if(proj)return proj;
  }
  const uris=Array.isArray(summary.trajectoryMetadata?.workspaceUris)?summary.trajectoryMetadata.workspaceUris:[];
  for(const uri of uris){
    const proj=projectFromUri(uri);
    if(proj)return proj;
  }
  for(const ws of wsList){
    const computed=cleanLabel(ws?.repository?.computedName,120);
    if(computed){
      const name=cleanLabel(computed.split('/').pop(),80);
      if(name)return {key:hashIdentity('repo:'+computed.toLowerCase()).slice(0,16),name};
    }
  }
  return null;
}
const validProject=p=>p===undefined||p===null||(typeof p==='object'&&PROJECT_KEY.test(p.key)&&typeof p.name==='string'&&p.name.length>0&&p.name.length<=80&&(p.parent===undefined||(typeof p.parent==='string'&&p.parent.length<=60)));
const sameProject=(a,b)=>(a?.key||null)===(b?.key||null)&&(a?.name||null)===(b?.name||null)&&(a?.parent||null)===(b?.parent||null);
const stamp=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=946684800000?value:typeof value==='string'&&/^20\d\d-\d\d-\d\dT/.test(value)&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
const sum=r=>keys.reduce((n,k)=>n+(r[k]??0),0);
const roundUsd=n=>Number((Number.isFinite(n)?n:0).toFixed(4));
const dateFormatters=new Map();
export function dateKey(time,zone='Asia/Shanghai'){
  if(zone==='Asia/Shanghai'&&typeof time==='number'&&Number.isFinite(time)&&time>=946684800000){
    return new Date(time+28800000).toISOString().slice(0,10);
  }
  let fmt=dateFormatters.get(zone);
  if(!fmt){
    fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
    dateFormatters.set(zone,fmt);
  }
  return fmt.format(time);
}
export function usageRecords(raw,conversationId){
  const trajectory=raw?.trajectory||{},rows=new Map(),steps=trajectory.steps||[];
  for(const [index,g] of (trajectory.generatorMetadata||[]).entries()){
    const chat=g.chatModel,u=chat?.usage;if(!u)continue;
    const output=tokenCount(u.outputTokens),cache=requestCacheMetrics(u);
    const uncached=cache?.uncachedTokens??tokenCount(u.inputTokens);
    const read=tokenCount(u.cacheReadTokens)??(u.cacheReadTokens===undefined?0:null);
    const write=tokenCount(u.cacheWriteTokens)??(u.cacheWriteTokens===undefined?0:null);
    // Empty failed-attempt records have no reported consumption.
    if([uncached,read,write,output].every(n=>n===null||n===0))continue;
    const planners=(g.stepIndices||[]).map(i=>Number.isInteger(i)&&i>=0?steps[i]:null).filter(s=>/PLANNER_RESPONSE/.test(String(s?.type||'')));
    const times=planners.map(s=>stamp(s.metadata?.c??s.metadata?.createdAt)).filter(t=>t!==null);
    const at=stamp(chat.chatStartMetadata?.createdAt)??(times.length?Math.min(...times):null);
    const identity=u.responseId?`response:${u.apiProvider||''}:${u.responseId}`:u.messageId?`message:${u.apiProvider||''}:${u.messageId}`:
      `fallback:${conversationId}:${JSON.stringify(g.stepIndices||[index])}:${at??'undated'}`;
    const row={id:hashIdentity(identity),at,model:cleanModel(chat.modelDisplayName||chat.responseModel||u.model||chat.model),
      uncached,cacheRead:read,cacheWrite:write,output,partial:uncached===null||read===null||write===null||output===null||!cache&&uncached>0,
      timeBasis:stamp(chat.chatStartMetadata?.createdAt)!==null?'request-start':at!==null?'planner-created':'unknown'};
    const old=rows.get(row.id);
    if(!old||sum(row)>sum(old))rows.set(row.id,row);
  }
  return [...rows.values()];
}
const validRow=r=>r&&HASH.test(r.id)&&typeof r.model==='string'&&r.model.length<=120&&
  (r.at===null||Number.isSafeInteger(r.at)&&r.at>=0)&&keys.every(k=>r[k]===null||Number.isSafeInteger(r[k])&&r[k]>=0);
export class UsageLedger{
  constructor(directory=join(platformPaths().data,'usage-v1'),{timeZone='Asia/Shanghai',source='desktop-local'}={}){this.directory=directory;this.timeZone=timeZone;this.source=source;}
  queue=Promise.resolve();revision=0;cache=null;recordsCache=null;allRecordsCache=null;fileCache=new Map();ingestMarks=new Map();projectMarks=new Map();foreignSyncMarks=new Map();scopeDirsCache={at:0,list:[]};
  file(scope,id){if(!HASH.test(scope)||!GUID.test(id))throw Error('Invalid usage scope');return join(this.directory,scope,hash(id.toLowerCase())+'.json');}
  async siblingScopes(scope){
    const now=Date.now();
    if(now-this.scopeDirsCache.at>5000){
      let dirs=[];try{dirs=(await readdir(this.directory)).filter(d=>HASH.test(d));}catch{}
      this.scopeDirsCache={at:now,list:dirs};
    }
    return this.scopeDirsCache.list.filter(d=>d!==scope);
  }
  async otherOwnedRowIds(scope,convFileName){
    const others=await this.siblingScopes(scope),owned=new Set();
    for(const other of others){
      const full=join(this.directory,other,convFileName);
      try{
        const info=await stat(full),cached=this.fileCache.get(full);
        if(cached&&cached.mtimeMs===info.mtimeMs&&cached.ctimeMs===info.ctimeMs&&cached.size===info.size){
          for(const r of cached.records)owned.add(r.id);
          continue;
        }
        if(info.size>16*1024*1024)continue;
        const parsed=JSON.parse(await readFile(full,'utf8'));
        if(parsed?.schema===1&&parsed.account===other&&Array.isArray(parsed.records)){
          for(const r of parsed.records)if(r?.id)owned.add(r.id);
        }
      }catch{}
    }
    return owned;
  }
  async hasSynced(scope,id,modifiedAt){
    if(!scope||!HASH.test(scope)||!GUID.test(id))return false;
    const modMs=stamp(modifiedAt);if(modMs===null)return false;
    const fMark=this.foreignSyncMarks.get(`${scope}:${id.toLowerCase()}`);
    if(fMark!==undefined&&fMark>=modMs)return true;
    try{
      const file=this.file(scope,id),info=await stat(file);
      return info.size>2&&info.mtimeMs>=modMs;
    }catch{return false;}
  }
  setProject(scope,id,project){
    const normProj=normalizeProject(project);
    if(!scope||!normProj||!HASH.test(scope)||!GUID.test(id))return Promise.resolve();
    const markKey=`${scope}:${id.toLowerCase()}`,projMark=`${normProj.key}:${normProj.name}:${normProj.parent||''}`;
    if(this.projectMarks.get(markKey)===projMark)return Promise.resolve();
    const file=this.file(scope,id);
    const pending=this.queue.catch(()=>{}).then(async()=>{
      let previous;try{previous=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw Error('Usage ledger cannot be read');}
      if(!previous||previous.schema!==1||previous.account!==scope||!Array.isArray(previous.records)||!previous.records.every(validRow)||!validProject(previous.project))return;
      if(sameProject(previous.project,normProj)){this.projectMarks.set(markKey,projMark);return;}
      const payload={schema:1,account:scope,project:normProj,records:previous.records};
      const temp=file+'.'+randomUUID()+'.tmp';
      try{await writeFile(temp,JSON.stringify(payload),{mode:0o600});await rename(temp,file);}
      catch(e){await unlink(temp).catch(()=>{});throw e;}
      try{const info=await stat(file);this.fileCache.set(file,{mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,size:info.size,records:previous.records,project:normProj});}catch{this.fileCache.delete(file);}
      this.projectMarks.set(markKey,projMark);
      this.revision++;this.cache=null;this.recordsCache=null;this.allRecordsCache=null;
    });this.queue=pending;return pending;
  }
  ingest(scope,id,raw,project=null,modifiedAt=null){
    if(!scope)return Promise.resolve();
    const rows=usageRecords(raw,id),convFileName=hash(id.toLowerCase())+'.json',file=this.file(scope,id),normProj=normalizeProject(project);
    const markKey=`${scope}:${id.toLowerCase()}`;
    let totalSum=0,atSum=0,undated=0,partialCount=0;
    for(const r of rows){totalSum+=sum(r);if(r.at===null)undated++;else atSum+=r.at;if(r.partial)partialCount++;}
    const projSig=normProj?`${normProj.key}:${normProj.name}:${normProj.parent||''}`:'';
    const mark=`${rows.length}:${rows[0]?.id||''}:${rows.at(-1)?.id||''}:${totalSum}:${atSum}:${undated}:${partialCount}`;
    const prevMark=this.ingestMarks.get(markKey);
    if(prevMark&&prevMark.mark===mark&&(!projSig||prevMark.projSig===projSig))return Promise.resolve();
    const modMs=stamp(modifiedAt);
    const pending=this.queue.catch(()=>{}).then(async()=>{
      let previous;try{previous=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('Usage ledger cannot be read');}
      if(previous&&(previous.schema!==1||previous.account!==scope||!Array.isArray(previous.records)||!previous.records.every(validRow)||!validProject(previous.project)))throw Error('Invalid usage ledger');
      // GetAllCascadeTrajectories dumps every local chat regardless of which account paid for it;
      // filter rows already claimed by sibling scopes so switching accounts doesn't dupe loot.
      const otherOwned=await this.otherOwnedRowIds(scope,convFileName);
      const merged=new Map((previous?.records||[]).map(r=>[r.id,r]));
      for(const row of rows){
        const old=merged.get(row.id);
        if(!old&&otherOwned.has(row.id))continue;
        const record={...row,at:row.at??old?.at??null,timeBasis:row.at===null&&old?.at!==null&&old?.at!==undefined?old.timeBasis:row.timeBasis};
        for(const key of keys)record[key]=row[key]??old?.[key]??null;
        merged.set(row.id,record);
      }
      const records=[...merged.values()].sort((a,b)=>a.id.localeCompare(b.id));
      const mergedProject=normProj??normalizeProject(previous?.project)??null;
      const mergedProjSig=mergedProject?`${mergedProject.key}:${mergedProject.name}:${mergedProject.parent||''}`:'';
      if(!previous&&records.length===0){
        this.ingestMarks.set(markKey,{mark,projSig:mergedProjSig});
        if(modMs!==null)this.foreignSyncMarks.set(markKey,modMs);
        return;
      }
      this.foreignSyncMarks.delete(markKey);
      if(previous&&sameRecords(previous.records,records)&&sameProject(previous.project,mergedProject)){
        this.ingestMarks.set(markKey,{mark,projSig:mergedProjSig});
        if(mergedProjSig)this.projectMarks.set(markKey,mergedProjSig);
        return;
      }
      await mkdir(join(this.directory,scope),{recursive:true});
      if(!this.scopeDirsCache.list.includes(scope))this.scopeDirsCache.list.push(scope);
      const temp=file+'.'+randomUUID()+'.tmp';
      const payload=mergedProject?{schema:1,account:scope,project:mergedProject,records}:{schema:1,account:scope,records};
      try{await writeFile(temp,JSON.stringify(payload),{mode:0o600});await rename(temp,file);}
      catch(e){await unlink(temp).catch(()=>{});throw e;}
      try{const info=await stat(file);this.fileCache.set(file,{mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,size:info.size,records,project:mergedProject});}catch{this.fileCache.delete(file);}
      this.ingestMarks.set(markKey,{mark,projSig:mergedProjSig});
      if(mergedProjSig)this.projectMarks.set(markKey,mergedProjSig);
      this.revision++;this.cache=null;this.recordsCache=null;this.allRecordsCache=null;
    });this.queue=pending;return pending;
  }
  async readScopeFiles(scope){
    const scopeDir=join(this.directory,scope);
    let files=[];try{files=await readdir(scopeDir);}catch(e){if(e.code!=='ENOENT')throw e;}
    const validNames=files.filter(name=>/^[a-f0-9]{64}\.json$/.test(name));
    const activePaths=new Set(validNames.map(name=>join(scopeDir,name)));
    const prefix=scopeDir.endsWith('\\')||scopeDir.endsWith('/')?scopeDir:scopeDir+'\\';
    const prefixAlt=scopeDir.endsWith('\\')||scopeDir.endsWith('/')?scopeDir:scopeDir+'/';
    for(const key of this.fileCache.keys())if((key.startsWith(prefix)||key.startsWith(prefixAlt))&&!activePaths.has(key))this.fileCache.delete(key);
    const parsedFiles=[];
    for(let i=0;i<validNames.length;i+=32){
      const batch=validNames.slice(i,i+32);
      const loaded=await Promise.all(batch.map(async name=>{
        const full=join(scopeDir,name),convHash=name.slice(0,16);
        try{
          const info=await stat(full);
          const cached=this.fileCache.get(full);
          if(cached&&cached.mtimeMs===info.mtimeMs&&cached.ctimeMs===info.ctimeMs&&cached.size===info.size)return {records:cached.records,project:cached.project||null,convHash};
          if(info.size>16*1024*1024)throw Error('Ledger too large');
          const text=await readFile(full,'utf8');if(text.length>16*1024*1024)throw Error('Ledger too large');
          const record=JSON.parse(text);if(record.schema!==1||record.account!==scope||!Array.isArray(record.records)||!record.records.every(validRow)||!validProject(record.project))throw Error('Invalid ledger');
          const project=normalizeProject(record.project);
          this.fileCache.set(full,{mtimeMs:info.mtimeMs,ctimeMs:info.ctimeMs,size:info.size,records:record.records,project});
          return {records:record.records,project,convHash};
        }catch{this.fileCache.delete(full);return null;}
      }));
      parsedFiles.push(...loaded);
    }
    return parsedFiles;
  }
  mergeParsedFiles(parsedFiles){
    const seen=new Map();let unreadable=0;
    for(const entry of parsedFiles){
      if(!entry){unreadable++;continue;}
      for(const r of entry.records){
        const previous=seen.get(r.id);
        const better=!previous||sum(r)>sum(previous)||(sum(r)===sum(previous)&&!previous.project&&Boolean(entry.project));
        if(better)seen.set(r.id,{...r,project:entry.project||previous?.project||null,convHash:entry.convHash});
      }
    }
    return {records:[...seen.values()],unreadableFiles:unreadable};
  }
  async records(scope){
    await this.queue.catch(()=>{});
    if(!scope||!HASH.test(scope))return null;
    if(this.recordsCache?.scope===scope&&this.recordsCache.revision===this.revision)return this.recordsCache.value;
    const value=this.mergeParsedFiles(await this.readScopeFiles(scope));
    this.recordsCache={scope,revision:this.revision,value};return value;
  }
  async allRecords(){
    await this.queue.catch(()=>{});
    if(this.allRecordsCache?.revision===this.revision)return this.allRecordsCache.value;
    let dirs=[];try{dirs=(await readdir(this.directory)).filter(d=>HASH.test(d)).sort();}catch(e){if(e.code!=='ENOENT')throw e;}
    this.scopeDirsCache={at:Date.now(),list:dirs};
    const parsedFiles=[];
    for(const dir of dirs)parsedFiles.push(...await this.readScopeFiles(dir));
    // Token usage totals belong to the user across all accounts; per-account billing stays on records(scope).
    const value=this.mergeParsedFiles(parsedFiles);
    this.allRecordsCache={revision:this.revision,value};return value;
  }
  async summary(scope,now=Date.now(),{pricingOptions=null,pricingKey='',scopeOnly=false}={}){
    await this.queue.catch(()=>{});
    if(!scope||!HASH.test(scope))return null;
    const today=dateKey(now,this.timeZone),wStart=weekStart(today),mPrefix=today.slice(0,7),cacheKey=`${scopeOnly?'scope':'all'}:${scope}:${today}:${pricingKey}`;
    if(this.cache?.key===cacheKey&&this.cache.revision===this.revision)return this.cache.value;
    const loaded=scopeOnly?await this.records(scope):await this.allRecords();if(!loaded)return null;
    const daily=new Map(),models=new Set(),projMap=new Map();let unknownTokens=0,unknownCostUsd=0,unknownRequests=0,partialRequests=0;
    const addCounts=(target,r,tok,cost)=>{for(const key of keys)target[key]+=r[key]??0;target.total+=tok;target.requests++;target.costUsd+=cost;};
    const newBucket=()=>({uncached:0,cacheRead:0,cacheWrite:0,output:0,total:0,requests:0,costUsd:0});
    for(const r of loaded.records){
      models.add(r.model);if(r.partial)partialRequests++;
      const tok=sum(r);
      const pricing=resolveModelPricing(r.model,r.at??now,pricingOptions);
      const cost=pricing?tokenCostUsd(r,pricing):0;
      const pKey=r.project?.key||UNASSIGNED_PROJECT_KEY;
      let pEntry=projMap.get(pKey);
      if(!pEntry){
        pEntry={key:pKey,name:r.project?.name||null,parent:r.project?.parent||null,unassigned:pKey===UNASSIGNED_PROJECT_KEY,
          ...newBucket(),todayTokens:0,todayCostUsd:0,weekTokens:0,weekCostUsd:0,monthTokens:0,monthCostUsd:0,
          firstDate:null,lastDate:null,convs:new Set(),models:{}};
        projMap.set(pKey,pEntry);
      }else if(!pEntry.name&&r.project?.name){
        pEntry.name=r.project.name;pEntry.parent=r.project.parent||null;
      }
      if(r.convHash)pEntry.convs.add(r.convHash);
      addCounts(pEntry,r,tok,cost);
      pEntry.models[r.model]||=newBucket();
      addCounts(pEntry.models[r.model],r,tok,cost);
      if(r.at===null){unknownTokens+=tok;unknownCostUsd+=cost;unknownRequests++;continue;}
      const date=dateKey(r.at,this.timeZone);
      if(!pEntry.firstDate||date<pEntry.firstDate)pEntry.firstDate=date;
      if(!pEntry.lastDate||date>pEntry.lastDate)pEntry.lastDate=date;
      if(date===today){pEntry.todayTokens+=tok;pEntry.todayCostUsd+=cost;}
      if(date>=wStart&&date<=today){pEntry.weekTokens+=tok;pEntry.weekCostUsd+=cost;}
      if(date.slice(0,7)===mPrefix&&date<=today){pEntry.monthTokens+=tok;pEntry.monthCostUsd+=cost;}
      if(!daily.has(date))daily.set(date,{date,models:{},projects:{}});
      const day=daily.get(date);
      day.models[r.model]||=newBucket();
      addCounts(day.models[r.model],r,tok,cost);
      day.projects[pKey]||={...newBucket(),models:{}};
      const dp=day.projects[pKey];
      addCounts(dp,r,tok,cost);
      dp.models[r.model]||=newBucket();
      addCounts(dp.models[r.model],r,tok,cost);
    }
    const days=[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date));
    for(const day of days){
      for(const bucket of Object.values(day.models))bucket.costUsd=roundUsd(bucket.costUsd);
      for(const dp of Object.values(day.projects)){
        dp.costUsd=roundUsd(dp.costUsd);
        for(const mb of Object.values(dp.models))mb.costUsd=roundUsd(mb.costUsd);
      }
    }
    const nameCounts=new Map();
    for(const p of projMap.values()){
      if(p.unassigned||!p.name)continue;
      const low=p.name.toLowerCase();
      nameCounts.set(low,(nameCounts.get(low)||0)+1);
    }
    const projects=[...projMap.values()].map(p=>{
      const modelsOut={};
      for(const [m,b]of Object.entries(p.models))modelsOut[m]={...b,costUsd:roundUsd(b.costUsd)};
      const dup=!p.unassigned&&p.name&&(nameCounts.get(p.name.toLowerCase())||0)>1&&p.parent;
      const item={
        key:p.key,name:p.name,...(dup?{displayName:`${p.parent}/${p.name}`}:{}),...(p.unassigned?{unassigned:true}:{}),
        conversations:p.convs.size,requests:p.requests,total:p.total,uncached:p.uncached,cacheRead:p.cacheRead,cacheWrite:p.cacheWrite,output:p.output,
        costUsd:roundUsd(p.costUsd),todayTokens:p.todayTokens,todayCostUsd:roundUsd(p.todayCostUsd),
        weekTokens:p.weekTokens,weekCostUsd:roundUsd(p.weekCostUsd),monthTokens:p.monthTokens,monthCostUsd:roundUsd(p.monthCostUsd),
        firstDate:p.firstDate,lastDate:p.lastDate,models:modelsOut,
      };
      return item;
    }).sort((a,b)=>b.total-a.total||b.requests-a.requests||(a.name||'').localeCompare(b.name||''));
    const total=day=>Object.values(day.models).reduce((n,r)=>n+r.total,0);
    const dayCost=day=>Object.values(day.models).reduce((n,r)=>n+(r.costUsd||0),0);
    const sortedModels=[...models].sort();
    const modelAliases=Object.fromEntries(sortedModels.map(m=>[m,canonicalModelName(m,pricingOptions)]));
    const modelTiers=Object.fromEntries(sortedModels.map(m=>[m,modelEffortTier(m)]));
    const value={accountKey:scope,timeZone:this.timeZone,today,days,projects,models:sortedModels,modelAliases,modelTiers,
      todayTokens:days.filter(d=>d.date===today).reduce((n,d)=>n+total(d),0),
      weekTokens:days.filter(d=>d.date>=wStart&&d.date<=today).reduce((n,d)=>n+total(d),0),
      monthTokens:days.filter(d=>d.date.slice(0,7)===mPrefix&&d.date<=today).reduce((n,d)=>n+total(d),0),
      totalTokens:days.reduce((n,d)=>n+total(d),0)+unknownTokens,
      todayCostUsd:roundUsd(days.filter(d=>d.date===today).reduce((n,d)=>n+dayCost(d),0)),
      weekCostUsd:roundUsd(days.filter(d=>d.date>=wStart&&d.date<=today).reduce((n,d)=>n+dayCost(d),0)),
      monthCostUsd:roundUsd(days.filter(d=>d.date.slice(0,7)===mPrefix&&d.date<=today).reduce((n,d)=>n+dayCost(d),0)),
      totalCostUsd:roundUsd(days.reduce((n,d)=>n+dayCost(d),0)+unknownCostUsd),
      unknownTokens,unknownCostUsd:roundUsd(unknownCostUsd),unknownRequests,partialRequests,unreadableFiles:loaded.unreadableFiles,
      requests:loaded.records.length,firstDate:days[0]?.date||null,updatedAt:new Date(now).toISOString(),source:this.source};
    this.cache={key:cacheKey,revision:this.revision,value};return value;
  }
}
export function weekStart(date){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);}

export class DesktopUsage{
  constructor(store,ledger=new UsageLedger()){this.store=store;this.ledger=ledger;this.fingerprints=new Map();}
  syncing=false;lastSync=0;status='waiting';missingConversations=0;scope=null;
  async ingest(scope,id,raw,project=null,modifiedAt=null){await this.ledger.ingest(scope,id,raw,project??this.store.projectForConversation?.(id)??null,modifiedAt);}
  sync(){
    if(!this.store.identity)return Promise.resolve();
    if(this.pending)return this.pending;
    const syncScope=this.store.identity,syncEpoch=this.store.epoch;
    this.syncing=true;this.status='syncing';
    const isActiveStatus=s=>Boolean(s&&!/IDLE|DONE|COMPLETED|CANCELLED|CANCELED|STOPPED|FAILED|ERROR/i.test(String(s)));
    this.pending=(async()=>{
      const scope=this.store.identity,epoch=this.store.epoch;if(!scope)return;
      const current=()=>scope===this.store.identity&&epoch===this.store.epoch;
      const conversations=await this.store.listConversations(true);let missing=0;
      for(const c of conversations){
        if(!current())return;
        const projKey=c.project?.key||'';
        const key=scope+':'+c.id,mark=c.modifiedAt+':'+c.status+':'+projKey;
        const active=isActiveStatus(c.status);
        if(this.fingerprints.get(key)===mark&&!active)continue;
        if(!active&&await this.ledger.hasSynced?.(scope,c.id,c.modifiedAt)){
          if(c.project)await this.ledger.setProject?.(scope,c.id,c.project);
          this.fingerprints.set(key,mark);
          continue;
        }
        try{const raw=await this.store.client.trajectory(c.id,{summary:{stepCount:c.stepCount,lastModifiedTime:c.modifiedAt,status:c.status,lastUserInputStepIndex:c.lastUserInputStepIndex}});if(!current())return;await this.ingest(scope,c.id,raw,c.project||null,c.modifiedAt);this.fingerprints.set(key,mark);}
        catch{missing++;}
      }
      if(current()){this.missingConversations=missing;this.status=missing?'partial':'ready';this.lastSync=Date.now();}
    })().catch(()=>{if(syncScope===this.store.identity&&syncEpoch===this.store.epoch)this.status='offline';}).finally(()=>{this.lastSync=syncScope===this.store.identity&&syncEpoch===this.store.epoch?Date.now():0;this.syncing=false;this.pending=null;});return this.pending;
  }
  async snapshot(options={}){
    if(!this.store.identity)return null;
    if(this.scope!==this.store.identity){this.scope=this.store.identity;this.lastSync=0;this.status='waiting';this.missingConversations=0;}
    await this.store.flushSubagents?.();
    if(options?.force||Date.now()-this.lastSync>60000){
      const p=this.sync();
      if(options?.force)await Promise.race([p,new Promise(r=>setTimeout(r,2500))]);
    }
    const scope=this.store.identity,value=await this.ledger.summary(scope,Date.now(),options);
    return scope===this.store.identity?{...value,syncing:this.syncing,status:this.status,missingConversations:this.missingConversations,persistenceError:this.store.usagePersistenceError===true}:null;
  }
}
