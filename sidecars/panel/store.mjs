import { createHash } from 'node:crypto';
import { AntigravityClient } from './client.mjs';
import { quotaMetrics, trajectoryMetrics } from './metrics.mjs';
import { RATE_VERSION } from './rate-quality.mjs';
import { SessionHistory, usableMetrics, shouldKeepSaved } from './history.mjs';
import { extractProjectFromSummary } from './usage.mjs';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SETTLED_RUN = /IDLE|DONE|COMPLETED|CANCELLED|CANCELED|STOPPED|FAILED|ERROR/i;
function isSavedFreshForSummary(saved, summary) {
  if (!saved || !summary || !usableMetrics(saved.metrics)) return false;
  if (saved.metrics.rateVersion !== RATE_VERSION || saved.metrics.complete !== true) return false;
  if (typeof saved.metrics.workingSeconds !== 'number' || !saved.metrics.workBreakdown) return false;
  if (saved.metrics.requests > 0 && (!Array.isArray(saved.metrics.modelTps) || !saved.metrics.modelTps.length)) return false;
  if (!SETTLED_RUN.test(String(summary.status || ''))) return false;
  if (saved.metrics.liveTiming?.isRunning || (saved.metrics.status && !SETTLED_RUN.test(String(saved.metrics.status)))) return false;
  const count = Number(summary.stepCount);
  if (!Number.isSafeInteger(count) || count < 0 || saved.metrics.steps !== count) return false;
  const modMs = Date.parse(summary.lastModifiedTime || '');
  const savedMs = Date.parse(saved.savedAt || '');
  return Number.isFinite(modMs) && Number.isFinite(savedMs) && savedMs >= modMs + 2000;
}
export class MetricsStore {
  constructor(client = new AntigravityClient(), { history = new SessionHistory(), onTrajectory = null } = {}) { this.client = client; this.history = history; this.onTrajectory=onTrajectory; }
  quota = null;
  quotaAt = 0;
  identityAt = 0;
  quotaPending = null;
  quotaPendingForce = false;
  identity = null;
  serverPid = null;
  summaries = [];
  summariesAt = 0;
  conversationProjects = new Map();
  subagentMarks = new Map();
  subagentJobs = new Set();
  sessions = new Map();
  persistenceError = null;
  epoch = 0;

  projectForConversation(id) {
    if (typeof id !== 'string') return null;
    return this.conversationProjects.get(id.toLowerCase()) || null;
  }

  resolveProject(id, sm = this.client?.reader?.summaries) {
    if (typeof id !== 'string' || !id) return null;
    const low = id.toLowerCase();
    const cached = this.conversationProjects.get(low);
    if (cached) return cached;
    if (!sm || typeof sm !== 'object') return null;
    const entry = sm[id] || sm[low] || Object.entries(sm).find(([k]) => k.toLowerCase() === low)?.[1];
    const proj = extractProjectFromSummary(entry, sm, new Set(), id);
    if (proj) this.conversationProjects.set(low, proj);
    return proj;
  }

  trackSubagents(scope, epoch, id, fallbackProj = null) {
    if (!this.onTrajectory || !scope) return;
    const sm = this.client?.reader?.summaries;
    if (!sm || typeof sm !== 'object') return;
    const low = id.toLowerCase();
    const curSum = sm[id] || sm[low];
    const rootLow = String(curSum?.trajectoryMetadata?.rootConversationId || id).toLowerCase();
    const job = (async () => {
      for (const [subId, s] of Object.entries(sm)) {
        if (scope !== this.identity || epoch !== this.epoch) return;
        const sLow = subId.toLowerCase();
        if (sLow === low || !GUID.test(subId)) continue;
        const m = s?.trajectoryMetadata;
        const pLow = typeof m?.parentConversationId === 'string' ? m.parentConversationId.toLowerCase() : '';
        const rLow = typeof m?.rootConversationId === 'string' ? m.rootConversationId.toLowerCase() : '';
        const isSub = (pLow && pLow !== sLow) || (rLow && rLow !== sLow);
        if (!isSub || (pLow !== low && rLow !== low && rLow !== rootLow)) continue;
        const proj = this.resolveProject(subId, sm) || fallbackProj || null;
        const markKey = `${scope}:${sLow}`;
        const mark = `${s.stepCount ?? ''}:${s.lastModifiedTime ?? ''}:${s.status ?? ''}:${proj?.key ?? ''}`;
        if (this.subagentMarks.get(markKey) === mark && SETTLED_RUN.test(String(s.status || ''))) continue;
        try {
          const subRaw = await this.client.trajectory(subId, { summary: s });
          if (scope !== this.identity || epoch !== this.epoch) return;
          await this.onTrajectory(scope, subId, subRaw, proj, s.lastModifiedTime || null);
          this.subagentMarks.set(markKey, mark);
        } catch {}
      }
    })();
    this.subagentJobs.add(job);
    job.finally(() => this.subagentJobs.delete(job));
  }

  async flushSubagents() {
    if (!this.subagentJobs.size) return;
    await Promise.allSettled([...this.subagentJobs]);
  }

  async cachedSession(id) {
    if (!GUID.test(id) || !this.identity) return null;
    const scope = this.identity, epoch = this.epoch;
    const entry = this.sessions.get(id);
    if (usableMetrics(entry?.data)) return { ...entry.data, restoredFromHistory: true, savedAt: entry.savedAt || null };
    const saved = await this.history.load(scope,id);
    if (scope !== this.identity || epoch !== this.epoch) return null;
    if (!saved) return null;
    if (!this.sessions.has(id)) this.sessions.set(id,{data:saved.metrics,savedAt:saved.savedAt,updatedAt:0});
    return {...saved.metrics,restoredFromHistory:true,savedAt:saved.savedAt};
  }

  async refreshQuota(force = false) {
    const now = Date.now();
    const hasPassedReset = Array.isArray(this.quota) && this.quota.some(g => Object.values(g.windows || {}).some(w => w?.available && w.resetAt && Date.parse(w.resetAt) <= now));
    const quotaFresh = Boolean(this.quota && now - this.quotaAt < (hasPassedReset ? 4000 : 15000));
    if (!force && quotaFresh && now - this.identityAt < 4000) return;
    const epoch = this.epoch;
    if (this.quotaPending) {
      if (!force || this.quotaPendingForce) return this.quotaPending;
      await this.quotaPending.catch(() => {});
      if (epoch !== this.epoch) throw new Error('后台已重新连接，请等待刷新');
    }
    this.quotaPendingForce = Boolean(force);
    this.quotaPending = (async () => {
      const user = await this.client.call('GetUserStatus');
      if (epoch !== this.epoch) throw new Error('后台已重新连接，请等待刷新');
      this.identityAt = Date.now();
      const email = user.userStatus?.email;
      const identity = email ? createHash('sha256').update(email).digest('hex') : null;
      const identityChanged = identity !== this.identity;
      if (identityChanged) { this.client.resetTrajectories?.(); this.quota = null; this.quotaAt = 0; this.sessions.clear(); this.summaries = []; this.summariesAt = 0; this.conversationProjects.clear(); this.subagentMarks.clear(); }
      this.identity = identity;
      if (!force && quotaFresh && !identityChanged) return;
      const response = await this.client.call('RetrieveUserQuotaSummary');
      if (epoch !== this.epoch || identity !== this.identity) throw new Error('后台已重新连接，请等待刷新');
      this.quota = quotaMetrics(response);
      this.quotaAt = Date.now();
    })().finally(() => { this.quotaPending = null; this.quotaPendingForce = false; });
    return this.quotaPending;
  }

  async listConversations(force = false) {
    if (!force && Date.now() - this.summariesAt < 5000) return this.summaries;
    const scope = this.identity, epoch = this.epoch;
    const response = await this.client.call('GetAllCascadeTrajectories');
    if (scope !== this.identity || epoch !== this.epoch) throw new Error('后台已重新连接，请等待刷新');
    const rawMap = response.trajectorySummaries || {};
    this.summaries = Object.entries(rawMap).map(([id, value]) => {
      const project = extractProjectFromSummary(value, rawMap, new Set(), id);
      if (project) this.conversationProjects.set(id.toLowerCase(), project);
      return {
        id, title: value.summary || '未命名会话', modifiedAt: value.lastModifiedTime, status: value.status, stepCount: value.stepCount, lastUserInputStepIndex: value.lastUserInputStepIndex, project,
      };
    }).sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
    this.summariesAt = Date.now();
    return this.summaries;
  }

  async session(id, force = false, { preferCached = false, forceSession = false, signal = null } = {}) {
    if (!GUID.test(id)) throw new Error('会话标识无效');
    if (signal?.aborted) { const err = new Error('请求已取消'); err.name = 'AbortError'; throw err; }
    const bypassCache = Boolean(force || forceSession);
    const scope = this.identity, epoch = this.epoch;
    let entry = this.sessions.get(id);
    const cacheTtlMs = entry?.data?.liveTiming?.isRunning ? 450 : 1800;
    const ramFresh = Boolean(!bypassCache && entry?.data && Date.now() - entry.updatedAt < cacheTtlMs);
    if (ramFresh) return entry.data;
    const reader = this.client?.reader;
    const nowFn = () => typeof this.client?.now === 'function' ? this.client.now() : Date.now();
    const summaryFresh = Boolean(reader?.summaries && (typeof reader.summaryAt !== 'number' || nowFn() - reader.summaryAt < 1800));
    const cachedSummary = summaryFresh ? (reader.summaries[id] || null) : null;
    if (preferCached && !bypassCache) {
      if (usableMetrics(entry?.data)) {
        const upToDate = Boolean(cachedSummary && isSavedFreshForSummary({ metrics: entry.data, savedAt: entry.savedAt || new Date(entry.updatedAt || 0).toISOString() }, cachedSummary));
        return { ...entry.data, conversationId: id, speedRefreshing: !upToDate };
      }
      if (scope) {
        const saved = await this.history.load(scope, id);
        if (scope !== this.identity || epoch !== this.epoch) throw new Error('后台已重新连接，请等待刷新');
        if (saved && usableMetrics(saved.metrics)) {
          entry ||= {};
          this.sessions.set(id, entry);
          if (!entry.data) { entry.data = { ...saved.metrics, conversationId: id }; entry.savedAt = saved.savedAt; }
          const upToDate = isSavedFreshForSummary(saved, cachedSummary);
          if (upToDate) entry.updatedAt = Date.now();
          return { ...entry.data, conversationId: id, restoredFromHistory: false, savedAt: entry.savedAt || saved.savedAt, speedRefreshing: !upToDate };
        }
      }
      return null;
    }
    if (entry?.pending) {
      if (!bypassCache) {
        if (!signal) return entry.pending;
        return new Promise((resolve, reject) => {
          const onAbort = () => { const err = new Error('请求已取消'); err.name = 'AbortError'; reject(err); };
          if (signal.aborted) { onAbort(); return; }
          signal.addEventListener('abort', onAbort, { once: true });
          entry.pending.then(v => { signal.removeEventListener('abort', onAbort); resolve(v); }, e => { signal.removeEventListener('abort', onAbort); reject(e); });
        });
      }
      await entry.pending.catch(() => {});
      if (scope !== this.identity || epoch !== this.epoch) throw new Error('后台已重新连接，请等待刷新');
    }
    entry ||= {};
    this.sessions.set(id, entry);
    const current = () => scope === this.identity && epoch === this.epoch && this.sessions.get(id) === entry;
    entry.pending = (async () => {
      let loadedSaved = null;
      if (!entry.data && scope) {
        const saved = await this.history.load(scope,id);
        if (!current()) throw new Error('后台已重新连接，请等待刷新');
        if (saved) { loadedSaved = saved; entry.data = saved.metrics; entry.savedAt = saved.savedAt; }
      }
      const summaryNow = !bypassCache
        ? (typeof reader?.summary === 'function' ? await reader.summary(id, null, false).catch(() => null) : cachedSummary)
        : null;
      if (!current()) throw new Error('后台已重新连接，请等待刷新');
      if (!bypassCache && summaryNow && isSavedFreshForSummary(loadedSaved || (entry.data ? { metrics: entry.data, savedAt: entry.savedAt } : null), summaryNow)) {
        if (this.onTrajectory && scope) this.trackSubagents(scope, epoch, id, this.resolveProject(id));
        entry.data = { ...entry.data, conversationId: id, contextRestored: false, restoredFromHistory: false };
        entry.updatedAt = Date.now();
        return entry.data;
      }
      let raw = await this.client.trajectory(id,{force:Boolean(force),refreshSummary:Boolean(forceSession),summary:bypassCache?undefined:(summaryNow||undefined),signal});
      if (!current()) throw new Error('后台已重新连接，请等待刷新');
      if(this.onTrajectory&&scope){try{const proj=this.resolveProject(id);await this.onTrajectory(scope,id,raw,proj,summaryNow?.lastModifiedTime||this.client?.reader?.summaries?.[id]?.lastModifiedTime||null);this.trackSubagents(scope,epoch,id,proj);if(current())this.usagePersistenceError=false;}catch{if(current())this.usagePersistenceError=true;}}
      if (!current()) throw new Error('后台已重新连接，请等待刷新');
      const isRunningNow = /RUNNING|EXECUTING|IN_PROGRESS|GENERATING|STREAMING|PENDING|QUEUED|WORKING|STARTING/i.test(String(raw?.status || summaryNow?.status || ''));
      const recentSteps = Array.isArray(raw?.trajectory?.steps) ? raw.trajectory.steps : [];
      const hasCompact = recentSteps.some((s, idx, arr) => idx >= arr.length - 6 && (/SYSTEM_MESSAGE/i.test(String(s?.type || '')) && s?.compact || /CHECKPOINT/i.test(String(s?.type || ''))));
      const hasRecentCheckpoint = recentSteps.some((s, idx, arr) => idx >= arr.length - 6 && /CHECKPOINT/i.test(String(s?.type || '')));
      if ((isRunningNow || hasRecentCheckpoint) && typeof this.client.recentRetryLogs === 'function') {
        const uiMs = Date.parse(raw?.lastUserInputTime || summaryNow?.lastUserInputTime || '');
        if (Number.isFinite(uiMs) && (Date.now() - uiMs >= 10000 || hasCompact)) {
          const logRetries = await this.client.recentRetryLogs(uiMs).catch(() => []);
          if (!current()) throw new Error('后台已重新连接，请等待刷新');
          if (logRetries.length) raw = { ...raw, logRetries };
        }
      }
      const fresh = trajectoryMetrics(raw);
      if (shouldKeepSaved(entry.data,fresh)) {
        entry.updatedAt = Date.now();
        entry.data = {
          ...entry.data,
          status: fresh.status ?? entry.data.status,
          liveTiming: fresh.liveTiming,
          liveActivity: fresh.liveActivity,
          liveStream: fresh.liveStream,
          recentTrace: fresh.recentTrace,
          previousFailure: fresh.previousFailure,
          ttftSeconds: fresh.requests >= (entry.data.requests || 0) && fresh.ttftSeconds != null ? fresh.ttftSeconds : entry.data.ttftSeconds,
          latestTtftSeconds: fresh.latestTtftSeconds ?? entry.data.latestTtftSeconds ?? null,
          ...(fresh.requests >= (entry.data.requests || 0) && typeof fresh.workingSeconds === 'number'
            ? {
                workingTps: fresh.workingTps,
                latestWorkingTps: fresh.latestWorkingTps,
                workingSeconds: fresh.workingSeconds,
                workingHistory: fresh.workingHistory,
                activeModelKey: fresh.activeModelKey,
                activeModelWorkingSeconds: fresh.activeModelWorkingSeconds,
                activeModelOutputTokens: fresh.activeModelOutputTokens,
                model: fresh.model ?? entry.data.model,
                modelId: fresh.modelId ?? entry.data.modelId,
                modelTps: fresh.modelTps,
                workBreakdown: fresh.workBreakdown,
              }
            : {}),
          context: fresh.context,
          contextRestored: false,
          restoredFromHistory: true,
          liveTimingFresh: true,
          savedAt: entry.savedAt || null,
        };
        if (fresh.context) {
          try { const saved=await this.history.save(scope,id,entry.data); if(saved)entry.savedAt=saved.savedAt; if(current())this.persistenceError=null; }
          catch { this.persistenceError='统计暂时无法保存到本地'; }
        }
        if (!current()) throw new Error('后台已重新连接，请等待刷新');
        return entry.data;
      }
      entry.data = {...fresh,conversationId:id,contextRestored:false,restoredFromHistory:false}; entry.updatedAt = Date.now();
      try { const saved = await this.history.save(scope,id,entry.data); if (saved) entry.savedAt = saved.savedAt; if (current()) this.persistenceError = null; }
      catch { this.persistenceError = '统计暂时无法保存到本地'; }
      if (!current()) throw new Error('后台已重新连接，请等待刷新');
      return entry.data;
    })().catch(error => {
      if (error?.name === 'AbortError' || signal?.aborted) throw error;
      if (current() && usableMetrics(entry.data)) { entry.updatedAt = Date.now(); entry.data = {...entry.data,restoredFromHistory:true,savedAt:entry.savedAt || null}; return entry.data; }
      throw error;
    }).finally(() => { entry.pending = null; });
    return entry.pending;
  }

  async snapshot({ conversationId, force = false, preferCached = false, forceSession = false, signal = null } = {}) {
    let connection = 'live', error = null, speed = null, sessionError = null;
    try {
      const server = await this.client.discover();
      if (server.pid !== this.serverPid) {
        this.epoch++; this.quota = null; this.quotaAt = 0; this.identityAt = 0; this.sessions.clear(); this.identity = null; this.summaries = []; this.summariesAt = 0; this.conversationProjects.clear(); this.subagentMarks.clear(); this.serverPid = server.pid;
      }
      try { await this.refreshQuota(force); }
      catch (e) { connection = this.quota ? 'stale' : 'offline'; error = e.message; }
      let summaries = this.summaries;
      // The inline composer already supplies its exact ID. Enumerating every
      // conversation first adds unrelated RPC latency to a route transition.
      if (!conversationId) {
        try { summaries = await this.listConversations(force); }
        catch (e) { connection = this.quota ? 'stale' : 'offline'; error ||= e.message; }
      }
      const selected = conversationId || summaries[0]?.id;
      if (selected) {
        try { speed = await this.session(selected, force, { preferCached, forceSession, signal }); }
        catch (e) { if (e?.name === 'AbortError') throw e; sessionError = e.message; }
      }
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      connection = this.quota ? 'stale' : 'offline'; error = e.message;
      if (conversationId) speed = await this.cachedSession(conversationId);
    }
    return {
      connection, error, sessionError, serverTime: new Date().toISOString(),
      quotaUpdatedAt: this.quotaAt ? new Date(this.quotaAt).toISOString() : null,
      groups: this.quota || [], speed, conversations: this.summaries,
      persistenceError: this.persistenceError,
      source: 'Antigravity local API',
    };
  }
}
