import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { safeContext } from './context.mjs';
import { RATE_VERSION, RATE_REASONS } from './rate-quality.mjs';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCOPE = /^[0-9a-f]{64}$/;
const numeric = ['steps','rounds','requests','measuredRequests','missingTiming','tps','latestTps','outputTps','latestOutputTps','workingTps','latestWorkingTps','workingSeconds','activeModelWorkingSeconds','activeModelOutputTokens','streamingSeconds','modelSeconds','toolSeconds','ttftSeconds','latestTtftSeconds','excludedTiming','rateWarnings'];
const counts = ['input','output','responseOutput','thinkingOutput','cacheRead','cacheWrite'];
const cache = ['inputTokens','cachedTokens','cacheWriteTokens','uncachedTokens','outputTokens','measuredRequests','missingRequests','totalTokens','hitRate'];
const PHASE_IDS = new Set(['wait','retry','thinking','output','read','edit','cmd','search','mcp','compacting','other']);
const TRACE_STAGES = new Set([...PHASE_IDS,'generating','tool-calling']);
const TRACE_KINDS = new Set(['tool','error','planner','compact','wait']);
const TRACE_STATUS = new Set(['running','done','error']);
const SAFE_CODE = /^[a-z0-9_.:\/-]{1,64}$/i;
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function safeMetrics(value, conversationId) {
  if (!GUID.test(conversationId) || !value || typeof value !== 'object') throw new Error('Invalid conversation statistics');
  const result = { conversationId, counts: {}, cache: {}, source: 'Antigravity request metadata' };
  for (const key of numeric) result[key] = number(value[key]) ? value[key] : null;
  for (const key of counts) result.counts[key] = number(value.counts?.[key]) ? value.counts[key] : 0;
  for (const key of cache) result.cache[key] = number(value.cache?.[key]) ? value.cache[key] : null;
  if (result.cache.hitRate > 1) result.cache.hitRate = null;
  for (const key of ['complete','latestShortSample']) result[key] = value[key] === true;
  result.cache.complete = value.cache?.complete === true;
  result.rateBasis = value.rateBasis === 'response' ? 'response' : 'all-output';
  result.model = typeof value.model === 'string' ? value.model.slice(0,256) : null;
  result.modelId = typeof value.modelId === 'string' ? value.modelId.slice(0,128) : null;
  result.activeModelKey = typeof value.activeModelKey === 'string' ? value.activeModelKey.slice(0,256) : null;
  result.status = typeof value.status === 'string' && /^[A-Z0-9_]+$/.test(value.status) ? value.status : null;
  result.context = safeContext(value.context) || null;
  result.tpsHistory = Array.isArray(value.tpsHistory)
    ? value.tpsHistory.slice(-30)
      .filter(p => p && typeof p === 'object' && number(p.tps) && number(p.duration))
      .map(p => ({ tps: p.tps, duration: p.duration }))
    : [];
  result.workingHistory = Array.isArray(value.workingHistory)
    ? value.workingHistory.slice(-30)
      .filter(p => p && typeof p === 'object' && number(p.tps) && number(p.duration))
      .map(p => ({ tps: p.tps, duration: p.duration, ...(number(p.tokens) ? { tokens: p.tokens } : {}) }))
    : [];
  result.modelTps = Array.isArray(value.modelTps)
    ? value.modelTps.slice(0, 24)
      .filter(m => m && typeof m === 'object' && typeof m.key === 'string' && m.key.length > 0)
      .map(m => ({
        key: m.key.slice(0, 256),
        model: typeof m.model === 'string' ? m.model.slice(0, 128) : 'Unknown',
        modelId: typeof m.modelId === 'string' && m.modelId ? m.modelId.slice(0, 128) : null,
        active: m.active === true,
        requests: number(m.requests) ? m.requests : 0,
        measuredRequests: number(m.measuredRequests) ? m.measuredRequests : 0,
        outputTokens: number(m.outputTokens) ? m.outputTokens : 0,
        workingSeconds: number(m.workingSeconds) ? m.workingSeconds : 0,
        workingTps: number(m.workingTps) ? m.workingTps : null,
        latestWorkingTps: number(m.latestWorkingTps) ? m.latestWorkingTps : null,
        workingHistory: Array.isArray(m.workingHistory)
          ? m.workingHistory.slice(-30).filter(p => p && typeof p === 'object' && number(p.tps) && number(p.duration)).map(p => ({ tps: p.tps, duration: p.duration, ...(number(p.tokens) ? { tokens: p.tokens } : {}) }))
          : [],
        tps: number(m.tps) ? m.tps : null,
        latestTps: number(m.latestTps) ? m.latestTps : null,
        outputTps: number(m.outputTps) ? m.outputTps : null,
        latestOutputTps: number(m.latestOutputTps) ? m.latestOutputTps : null,
        tpsHistory: Array.isArray(m.tpsHistory)
          ? m.tpsHistory.slice(-30).filter(p => p && typeof p === 'object' && number(p.tps) && number(p.duration)).map(p => ({ tps: p.tps, duration: p.duration }))
          : [],
        ttftSeconds: number(m.ttftSeconds) ? m.ttftSeconds : null,
        latestTtftSeconds: number(m.latestTtftSeconds) ? m.latestTtftSeconds : null,
        latestRateStatus: ['ok','missing','unreliable'].includes(m.latestRateStatus) ? m.latestRateStatus : 'missing',
      }))
    : [];
  result.workBreakdown = value.workBreakdown && typeof value.workBreakdown === 'object'
    ? {
        totalSeconds: number(value.workBreakdown.totalSeconds) ? value.workBreakdown.totalSeconds : 0,
        outputTokens: number(value.workBreakdown.outputTokens) ? value.workBreakdown.outputTokens : 0,
        streamSeconds: number(value.workBreakdown.streamSeconds) ? value.workBreakdown.streamSeconds : 0,
        streamTps: number(value.workBreakdown.streamTps) ? value.workBreakdown.streamTps : null,
        phases: Array.isArray(value.workBreakdown.phases)
          ? value.workBreakdown.phases
              .filter(ph => ph && typeof ph === 'object' && PHASE_IDS.has(ph.id) && number(ph.count) && number(ph.seconds))
              .slice(0, 16)
              .map(ph => ({ id: ph.id, count: ph.count, seconds: ph.seconds }))
          : [],
      }
    : null;
  result.recentTrace = Array.isArray(value.recentTrace)
    ? value.recentTrace.slice(-12)
      .filter(it => it && typeof it === 'object' && TRACE_KINDS.has(it.kind) && TRACE_STAGES.has(it.stage) && TRACE_STATUS.has(it.status))
      .map(it => ({
        kind: it.kind,
        stage: it.stage,
        status: it.status,
        ...(typeof it.tool === 'string' && SAFE_CODE.test(it.tool) ? { tool: it.tool } : {}),
        ...(number(it.attempt) ? { attempt: it.attempt } : {}),
        ...(typeof it.errKind === 'string' && /^[a-z0-9-]{1,32}$/.test(it.errKind) ? { errKind: it.errKind } : {}),
        ...(typeof it.errDetail === 'string' && /^[0-9a-zA-Z.:_-]{1,24}$/.test(it.errDetail) ? { errDetail: it.errDetail } : {}),
        ...(it.source === 'log' ? { source: 'log' } : {}),
        ...(typeof it.startedAt === 'string' && Number.isFinite(Date.parse(it.startedAt)) ? { startedAt: it.startedAt } : {}),
        ...(typeof it.completedAt === 'string' && Number.isFinite(Date.parse(it.completedAt)) ? { completedAt: it.completedAt } : {}),
        ...(number(it.durationSec) ? { durationSec: it.durationSec } : {}),
        ...(number(it.streamBytes) ? { streamBytes: it.streamBytes } : {}),
      }))
    : [];
  const pf = value.previousFailure;
  result.previousFailure = pf && typeof pf === 'object' && number(pf.count) && pf.count > 0
    ? {
        count: pf.count,
        kind: typeof pf.kind === 'string' && /^[a-z0-9-]{1,32}$/.test(pf.kind) ? pf.kind : 'api-error',
        ...(typeof pf.detail === 'string' && /^[0-9a-zA-Z.:_-]{1,24}$/.test(pf.detail) ? { detail: pf.detail } : {}),
        ...(typeof pf.lastAt === 'string' && Number.isFinite(Date.parse(pf.lastAt)) ? { lastAt: pf.lastAt } : {}),
      }
    : null;
  result.rateVersion = value.rateVersion === RATE_VERSION ? RATE_VERSION : 0;
  result.timingReasons = Object.fromEntries(RATE_REASONS.map(key=>[key,number(value.timingReasons?.[key]) ? value.timingReasons[key] : 0]));
  result.latestRateStatus = ['ok','missing','unreliable'].includes(value.latestRateStatus) ? value.latestRateStatus : 'missing';
  if (result.rateVersion !== RATE_VERSION) {
    // Old aggregates cannot be repaired without the raw trajectory. Retain
    // usage/context, but never present a legacy unvalidated rate as trustworthy.
    result.tps = result.latestTps = result.outputTps = result.latestOutputTps = result.workingTps = result.latestWorkingTps = result.workingSeconds = result.streamingSeconds = null;
    result.tpsHistory = [];
    result.workingHistory = [];
    result.modelTps = [];
    result.activeModelWorkingSeconds = null;
    result.activeModelOutputTokens = null;
    result.workBreakdown = null;
    result.measuredRequests = 0;
    result.latestRateStatus = 'legacy';
    result.latestShortSample = false;
  }
  return result;
}

export function usableMetrics(metrics) {
  return number(metrics?.tps) && metrics.measuredRequests > 0 || metrics?.cache?.measuredRequests > 0 ||
    metrics?.requests > 0 && metrics?.counts?.output > 0 || !!safeContext(metrics?.context);
}

export function shouldKeepSaved(saved, fresh) {
  // A quality reclassification can intentionally reduce measuredRequests.
  // Protect raw coverage rather than retaining the older polluted TPS.
  return usableMetrics(saved) && (!usableMetrics(fresh) || fresh.complete === false ||
    fresh.requests < saved.requests || fresh.counts?.output < saved.counts?.output ||
    (fresh.cache?.measuredRequests || 0) < (saved.cache?.measuredRequests || 0));
}

export class SessionHistory {
  pending = new Map();
  constructor(directory = join(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR || join(homedir(),'.gemini','antigravity','sidecar_data','antigravity-pulse','panel','data'),'history-v1')) {
    this.directory = directory;
  }
  file(scope, id) {
    if (!SCOPE.test(scope) || !GUID.test(id)) throw new Error('Invalid history scope');
    return join(this.directory, scope, id.toLowerCase() + '.json');
  }
  async load(scope, id) {
    if (!scope) return null;
    try {
      const text = await readFile(this.file(scope,id),'utf8');
      if (text.length > 131072) return null;
      const record = JSON.parse(text);
      if (record.schema !== 1 || record.account !== scope || record.conversationId !== id.toLowerCase() || !Number.isFinite(Date.parse(record.savedAt))) return null;
      const metrics = safeMetrics(record.metrics,id);
      return usableMetrics(metrics) ? { metrics, savedAt: record.savedAt } : null;
    } catch { return null; }
  }
  async save(scope, id, value) {
    if (!scope) return null;
    const key = this.file(scope,id);
    const previous = this.pending.get(key) || Promise.resolve();
    const pending = previous.catch(()=>{}).then(()=>this.write(scope,id,value));
    this.pending.set(key,pending);
    try { return await pending; }
    finally { if (this.pending.get(key) === pending) this.pending.delete(key); }
  }
  async write(scope, id, value) {
    const metrics = safeMetrics(value,id), file = this.file(scope,id);
    if (!usableMetrics(metrics)) return null;
    const previous = await this.load(scope,id);
    if (previous && shouldKeepSaved(previous.metrics,metrics)) {
      // Regression guards protect cumulative TPS/cache. A valid current context
      // can shrink after compaction; it must still replace the prior snapshot.
      if (!metrics.context) return previous;
      Object.assign(metrics,previous.metrics,{context:metrics.context});
    }
    if (previous && JSON.stringify(previous.metrics) === JSON.stringify(metrics)) return previous;
    const record = {schema:1,account:scope,conversationId:id.toLowerCase(),savedAt:new Date().toISOString(),metrics};
    const temporary = file + '.' + randomUUID() + '.tmp';
    await mkdir(join(this.directory,scope),{recursive:true});
    try { await writeFile(temporary,JSON.stringify(record),{encoding:'utf8',mode:0o600}); await rename(temporary,file); }
    catch (error) { await unlink(temporary).catch(()=>{}); throw error; }
    return {metrics,savedAt:record.savedAt};
  }
}
