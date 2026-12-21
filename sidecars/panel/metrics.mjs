// Pure transforms. No credentials, prompts, or message text enter the public result.
import { contextMetrics } from './context.mjs';
import { classifyRates, RATE_VERSION, RATE_REASONS } from './rate-quality.mjs';
import { classifyErrorReason } from './trajectory-json.mjs';
export function seconds(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && /^\d+(?:\.\d+)?s$/.test(value)) {
    const n = Number(value.slice(0, -1));
    return Number.isFinite(n) ? n : null;
  }
  if (value && typeof value === 'object') {
    if (value.seconds === undefined && value.nanos === undefined) return null;
    const whole = Number(value.seconds ?? 0), nanos = Number(value.nanos ?? 0);
    if (!Number.isSafeInteger(whole) || whole < 0 || !Number.isInteger(nanos) || nanos < 0 || nanos >= 1e9) return null;
    const n = whole + nanos / 1e9;
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

export function tokenCount(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function requestCacheMetrics(usage) {
  const input = tokenCount(usage.inputTokens);
  if ((usage.cacheReadTokens !== undefined && tokenCount(usage.cacheReadTokens) === null) ||
      (usage.cacheWriteTokens !== undefined && tokenCount(usage.cacheWriteTokens) === null)) return null;
  const read = tokenCount(usage.cacheReadTokens) ?? 0;
  const write = tokenCount(usage.cacheWriteTokens) ?? 0;
  const provider = String(usage.apiProvider || '');
  if (input === null || !/GOOGLE_GEMINI|OPENAI|ANTHROPIC/.test(provider)) return null;
  // Antigravity ModelUsageStats normalizes inputTokens to uncached input,
  // including Gemini (verified against live records with cacheRead > input).
  // These are NOT upstream Gemini/OpenAI prompt_tokens. Add the separate
  // cache read/write counts exactly once for this local interface.
  const total = input + read + write;
  if (!Number.isSafeInteger(total) || total <= 0 || read + write > total) return null;
  return { inputTokens:total, cachedTokens:read, cacheWriteTokens:write, uncachedTokens:total-read-write };
}

const tsMs = v => typeof v === 'number' ? (Number.isFinite(v) ? v : NaN) : Date.parse(v || '');

const TOOL_CATEGORY_MAP = Object.freeze({ r: 'read', e: 'edit', c: 'cmd', s: 'search', m: 'mcp', o: 'other' });
const PHASE_ORDER = Object.freeze(['wait', 'retry', 'thinking', 'output', 'read', 'edit', 'cmd', 'search', 'mcp', 'compacting', 'other']);

export function toolCategoryCode(typeStr, name) {
  const tag = `${typeStr || ''} ${name || ''}`;
  if (/\bMCP\b|MCP_TOOL|CALL_MCP_TOOL/i.test(tag)) return 'm';
  if (/RUN_COMMAND|COMMAND_STATUS|SEND_COMMAND_INPUT|READ_TERMINAL|TERMINAL/i.test(tag)) return 'c';
  if (/CODE_ACTION|WRITE_FILE|EDIT_FILE|REPLACE_FILE|WRITE_TO_FILE|MULTI_REPLACE|\bWRITE\b|\bEDIT\b/i.test(tag)) return 'e';
  if (/SEARCH_WEB|GREP|FIND|BROWSE|READ_URL|\bSEARCH\b/i.test(tag)) return 's';
  if (/VIEW_FILE|VIEW_CODE|VIEW_OUTLINE|READ_FILE|LIST_DIR|READ_RESOURCE|LIST_RESOURCES|(?:^|[\s_.-])(?:VIEW|READ|LIST)(?:$|[\s_.-])/i.test(tag)) return 'r';
  return 'o';
}

function toolCategory(step) {
  const code = step?.metadata?.k;
  if (code && TOOL_CATEGORY_MAP[code]) return TOOL_CATEGORY_MAP[code];
  return TOOL_CATEGORY_MAP[toolCategoryCode(step?.type, step?.metadata?.toolCall?.name)] || 'other';
}

const SAFE_TOOL_NAME_RE = /^[a-z0-9_.:-]{1,64}$/i;
function safeToolName(step) {
  const raw = String(step?.metadata?.n ?? step?.metadata?.toolCall?.name ?? '').trim();
  return SAFE_TOOL_NAME_RE.test(raw) ? raw : null;
}

function stepErrorInfo(step) {
  if (step?.error && typeof step.error === 'object') return step.error;
  const err = step?.errorMessage?.error;
  if (!err || typeof err !== 'object') return null;
  return err.shortError ? classifyErrorReason(err.shortError, err.code) : classifyErrorReason('', err.code);
}

function isCompactSystemStep(step) {
  if (!/SYSTEM_MESSAGE/i.test(String(step?.type || ''))) return false;
  return step?.compact === true || /\/compact\b|compacting\b|summarize\s+the\s+conversation/i.test(String(step?.systemMessage?.message || ''));
}

function plannerStepTtft(step) {
  const meta = step?.metadata;
  if (!meta || typeof meta !== 'object') return null;
  const cMs = tsMs(meta.c ?? meta.createdAt);
  const vMs = tsMs(meta.viewableAt);
  const fMs = tsMs(meta.finishedGeneratingAt ?? meta.e ?? meta.completedAt);
  const rawW = typeof meta.w === 'number' && Number.isFinite(meta.w) && meta.w > 0 && meta.w < 3600000
    ? meta.w
    : (Number.isFinite(cMs) && Number.isFinite(vMs) && vMs > cMs && vMs - cMs < 3600000 ? Math.round(vMs - cMs) : NaN);
  if (!Number.isFinite(rawW) || rawW <= 0) return null;
  const gMs = typeof meta.g === 'number' && Number.isFinite(meta.g) && meta.g >= 0 ? meta.g
    : (Number.isFinite(vMs) && Number.isFinite(fMs) && fMs >= vMs ? fMs - vMs : NaN);
  const tdMs = typeof meta.td === 'number' && Number.isFinite(meta.td) && meta.td > 0 ? meta.td
    : (() => { const sec = seconds(step?.plannerResponse?.thinkingDuration); return sec !== null && sec > 0 ? Math.round(sec * 1000) : NaN; })();
  if (Number.isFinite(tdMs) && Number.isFinite(gMs) && tdMs > gMs) {
    const preThink = Math.min(rawW, tdMs);
    const rem = rawW - preThink;
    return rem > 0 ? Math.round(rem) / 1000 : 0.05;
  }
  return rawW / 1000;
}

function mergeIntervals(intervals) {
  const sorted = intervals.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of sorted) {
    if (!merged.length || a > merged.at(-1)[1]) merged.push([a, b]);
    else merged.at(-1)[1] = Math.max(merged.at(-1)[1], b);
  }
  return merged;
}

function intervalsMs(merged) {
  let total = 0;
  for (const [a, b] of merged) total += b - a;
  return total;
}

function unionSeconds(intervals) {
  return intervalsMs(mergeIntervals(intervals)) / 1000;
}

function subtractIntervals(intervals, subMerged) {
  const base = mergeIntervals(intervals);
  if (!base.length || !subMerged.length) return base;
  const out = [];
  let j = 0;
  for (const [a, b] of base) {
    let cur = a;
    while (j < subMerged.length && subMerged[j][1] <= cur) j++;
    for (let k = j; k < subMerged.length && subMerged[k][0] < b; k++) {
      const [sa, sb] = subMerged[k];
      if (sa > cur) out.push([cur, sa]);
      cur = Math.max(cur, sb);
      if (cur >= b) break;
    }
    if (cur < b) out.push([cur, b]);
  }
  return out;
}

function utf8ByteLength(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value === 'string') return Buffer.byteLength(value, 'utf8');
  return null;
}

function rawValueStringBytes(val) {
  if (typeof val === 'string') return Buffer.byteLength(val, 'utf8');
  if (Array.isArray(val)) return val.reduce((s, item) => s + rawValueStringBytes(item), 0);
  if (val && typeof val === 'object') return Object.values(val).reduce((s, v) => s + rawValueStringBytes(v), 0);
  return 0;
}

function plannerStreamBytes(pr) {
  if (!pr || typeof pr !== 'object') return 0;
  const sb = pr.streamBytes ?? pr._streamBytes;
  if (typeof sb === 'number' && Number.isFinite(sb) && sb >= 0) return sb;
  const respBytes = Math.max(utf8ByteLength(pr.response) || 0, utf8ByteLength(pr.modifiedResponse) || 0);
  return (utf8ByteLength(pr.thinking) || 0) + respBytes + rawValueStringBytes(pr.toolCalls);
}

function isCompletedCheckpoint(step) {
  if (!/CHECKPOINT/i.test(String(step?.type || ''))) return false;
  const status = String(step?.status || '');
  if (status) return /DONE|COMPLETED/i.test(status);
  return Boolean(step?.metadata?.completedAt || step?.checkpoint);
}

function checkpointSummaryTokens(step) {
  const usage = step?.metadata?.modelUsage;
  if (usage && typeof usage === 'object') {
    const out = tokenCount(usage.outputTokens);
    const vis = tokenCount(usage.responseOutputTokens);
    const think = tokenCount(usage.thinkingOutputTokens);
    const response = vis ?? (out !== null && think !== null ? Math.max(0, out - think) : out);
    if (response !== null && response > 0) return response;
  }
  const bytes = utf8ByteLength(step?.checkpoint?.sessionSummary);
  if (bytes !== null && bytes > 0) return Math.ceil(bytes / 4);
  return null;
}

function latestBreakdown(generators, lastChat) {
  return lastChat?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown
    || [...generators].reverse().find(g => g?.chatModel?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown)
      ?.chatModel?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown
    || null;
}

function systemBreakdownGroups(generators, lastChat) {
  const breakdown = latestBreakdown(generators, lastChat);
  const groups = breakdown?.groups;
  if (!Array.isArray(groups) || !groups.length) return null;
  return groups.filter(group => group && typeof group === 'object' && String(group.type || '') !== 'TOKEN_TYPE_CHAT_MESSAGES');
}

function systemBreakdownTokens(generators, lastChat) {
  const groups = systemBreakdownGroups(generators, lastChat);
  if (!groups) return null;
  let sum = 0, found = false;
  for (const group of groups) {
    const n = tokenCount(group.numTokens);
    if (n !== null) { sum += n; found = true; }
  }
  return found ? sum : null;
}

function fitBreakdown(raw, targetTotal) {
  const groups = raw?.groups;
  if (!Array.isArray(groups) || !groups.length || !(targetTotal > 0)) return raw;
  const nonChat = groups.filter(g => g && typeof g === 'object' && String(g.type || '') !== 'TOKEN_TYPE_CHAT_MESSAGES');
  const nonChatSum = nonChat.reduce((s, g) => s + (tokenCount(g.numTokens) ?? 0), 0);
  if (targetTotal >= nonChatSum) {
    const chatTokens = targetTotal - nonChatSum;
    return {
      totalTokens: targetTotal,
      groups: [...nonChat, ...(chatTokens > 0 ? [{ type: 'TOKEN_TYPE_CHAT_MESSAGES', numTokens: chatTokens }] : [])],
    };
  }
  const all = groups.filter(g => g && typeof g === 'object' && (tokenCount(g.numTokens) ?? 0) > 0);
  const allSum = all.reduce((s, g) => s + (tokenCount(g.numTokens) ?? 0), 0);
  if (!(allSum > 0)) return null;
  const ratio = targetTotal / allSum;
  return {
    totalTokens: targetTotal,
    groups: all.map(g => ({ ...g, numTokens: Math.max(1, Math.round(tokenCount(g.numTokens) * ratio)) })).filter(g => g.numTokens > 0),
  };
}

function latestContext(steps, generators, lastGen, lastChat) {
  const rawMeta = lastChat?.chatStartMetadata?.contextWindowMetadata;
  const model = lastChat?.modelDisplayName || lastChat?.responseModel || String(lastChat?.model || '');
  const rawBreakdown = latestBreakdown(generators, lastChat);
  const usagePrompt = rawMeta && lastChat?.usage ? (requestCacheMetrics(lastChat.usage)?.inputTokens ?? null) : null;
  const baseUsed = usagePrompt !== null && usagePrompt > 0 ? usagePrompt : tokenCount(rawMeta?.estimatedTokensUsed);
  const baseBreakdown = usagePrompt !== null && usagePrompt > 0 ? fitBreakdown(rawBreakdown, usagePrompt) : rawBreakdown;
  const baseContext = rawMeta
    ? contextMetrics(
      { estimatedTokensUsed: baseUsed, maxContextTokens: rawMeta.maxContextTokens },
      {
        model,
        sampledAt: lastChat?.chatStartMetadata?.createdAt,
        breakdown: baseBreakdown,
        estimated: !(usagePrompt !== null && usagePrompt > 0),
        source: usagePrompt !== null && usagePrompt > 0 ? 'Antigravity request usage' : 'Antigravity context window metadata',
      },
    )
    : null;
  if (!rawMeta || !Array.isArray(steps) || !steps.length) return baseContext;

  let cpIndex = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (isCompletedCheckpoint(steps[i])) { cpIndex = i; break; }
  }
  if (cpIndex < 0) return baseContext;
  const cpStep = steps[cpIndex];

  const genSteps = (lastGen?.stepIndices || []).filter(i => Number.isInteger(i) && i >= 0);
  const lastGenMaxStep = genSteps.length ? Math.max(...genSteps) : -1;
  const lastGenCpIdx = Number.isInteger(lastChat?.chatStartMetadata?.checkpointIndex) ? lastChat.chatStartMetadata.checkpointIndex : null;
  const stepCpIdx = Number.isInteger(cpStep?.checkpoint?.checkpointIndex) ? cpStep.checkpoint.checkpointIndex : null;
  const lastGenStartStep = tokenCount(lastChat?.chatStartMetadata?.startStepIndex);

  let afterLastGen = false;
  if (lastGenMaxStep >= 0) {
    afterLastGen = cpIndex > lastGenMaxStep;
  } else if (lastGenCpIdx !== null && stepCpIdx !== null) {
    afterLastGen = stepCpIdx > lastGenCpIdx;
  } else if (lastGenStartStep !== null) {
    afterLastGen = cpIndex > lastGenStartStep;
  } else {
    const cpAt = Date.parse(cpStep?.metadata?.completedAt || cpStep?.metadata?.createdAt || '');
    const chatAt = Date.parse(lastChat?.chatStartMetadata?.createdAt || '');
    afterLastGen = Number.isFinite(cpAt) && Number.isFinite(chatAt) && cpAt > chatAt
      && !steps.slice(cpIndex + 1).some(s => /PLANNER_RESPONSE/.test(String(s?.type || '')));
  }
  if (!afterLastGen) return baseContext;

  const sysGroups = systemBreakdownGroups(generators, lastChat);
  const sysTokens = systemBreakdownTokens(generators, lastChat);
  const summaryTokens = checkpointSummaryTokens(cpStep);
  if (sysTokens === null && summaryTokens === null) return null;
  const combined = (sysTokens ?? 0) + (summaryTokens ?? 0);
  const preUsed = baseUsed;
  const usedTokens = preUsed !== null ? Math.min(preUsed, combined) : combined;
  const compactGroups = [
    ...(sysGroups || []),
    ...(summaryTokens ? [{ type: 'TOKEN_TYPE_CHAT_MESSAGES', numTokens: summaryTokens }] : []),
  ];
  return contextMetrics(
    { estimatedTokensUsed: usedTokens, maxContextTokens: rawMeta.maxContextTokens },
    {
      model,
      sampledAt: cpStep?.metadata?.completedAt || cpStep?.metadata?.createdAt || lastChat?.chatStartMetadata?.createdAt,
      breakdown: compactGroups.length ? { totalTokens: usedTokens, groups: compactGroups } : null,
    },
  );
}

export function trajectoryMetrics(response) {
  const trajectory = response.trajectory || {};
  const generators = trajectory.generatorMetadata || [];
  const samples = [], ids = new Map(), sampleByPlannerStep = new Map();
  const steps = trajectory.steps || [];
  const counts = { input: 0, output: 0, responseOutput: 0, thinkingOutput: 0, cacheRead: 0, cacheWrite: 0 };
  let modelSeconds = 0, missingTiming = 0;
  const ttftValues = [];
  const cache = { inputTokens:0, cachedTokens:0, cacheWriteTokens:0, uncachedTokens:0, outputTokens:0, measuredRequests:0, missingRequests:0 };
  for (const [index, generator] of generators.entries()) {
    const chat = generator.chatModel;
    if (!chat?.usage) continue;
    const usage = chat.usage;
    // IDE executionId identifies a planner run/turn, not an individual model
    // request: tool follow-ups share it while having distinct responseIds.
    // Never collapse those follow-ups, even when no request ID was returned.
    const id = usage.responseId ? `response:${usage.apiProvider||''}:${usage.responseId}`
      : usage.messageId ? `message:${usage.messageId}` : `index:${index}`;
    const signature = JSON.stringify([usage.outputTokens,usage.responseOutputTokens,usage.thinkingOutputTokens,
      seconds(chat.streamingDuration),seconds(chat.timeToFirstToken),chat.responseModel,chat.model,usage.model]);
    if (ids.has(id)) {
      const previous = ids.get(id);
      if (previous.signature !== signature && !previous.sample.reasons.includes('duplicate-scope')) previous.sample.reasons.push('duplicate-scope');
      continue;
    }
    const cached = requestCacheMetrics(usage);
    if(cached) {
      for(const key of ['inputTokens','cachedTokens','cacheWriteTokens','uncachedTokens'])cache[key]+=cached[key];
      cache.outputTokens+=tokenCount(usage.outputTokens)??0;
      cache.measuredRequests++;
    } else cache.missingRequests++;
    const output = tokenCount(usage.outputTokens);
    const visible = tokenCount(usage.responseOutputTokens);
    const thinking = tokenCount(usage.thinkingOutputTokens);
    // Gemini may finish thinking before the first visible streaming token. Pair the
    // response token count with streamingDuration; do not charge thinking to that span.
    const responseTokens = visible ?? (output !== null && thinking !== null ? Math.max(0, output - thinking) : output);
    const duration = seconds(chat.streamingDuration);
    const rawChatTtft = seconds(chat.timeToFirstToken);
    const chatTtft = rawChatTtft !== null && rawChatTtft > 0 ? rawChatTtft : null;
    const planners = (generator.stepIndices || []).map(i=>Number.isInteger(i) && i >= 0 ? steps[i] : null)
      .filter(step=>/PLANNER_RESPONSE/.test(String(step?.type || '')));
    let stepTtft = null, rawStepWaitSec = 0, preViewThinkSec = 0;
    for (const p of planners) {
      const w = plannerStepTtft(p);
      if (w !== null && stepTtft === null) stepTtft = w;
      const pm = p?.metadata;
      const cMs = tsMs(pm?.c ?? pm?.createdAt);
      const vMs = tsMs(pm?.viewableAt);
      const fMs = tsMs(pm?.finishedGeneratingAt ?? pm?.e ?? pm?.completedAt);
      const wMs = typeof pm?.w === 'number' && Number.isFinite(pm.w) && pm.w > 0 ? pm.w
        : (Number.isFinite(cMs) && Number.isFinite(vMs) && vMs > cMs ? vMs - cMs : 0);
      const gMs = typeof pm?.g === 'number' && Number.isFinite(pm.g) && pm.g >= 0 ? pm.g
        : (Number.isFinite(vMs) && Number.isFinite(fMs) && fMs >= vMs ? fMs - vMs : NaN);
      const tdMs = typeof pm?.td === 'number' && Number.isFinite(pm.td) && pm.td > 0 ? pm.td
        : (() => { const sec = seconds(p?.plannerResponse?.thinkingDuration); return sec !== null && sec > 0 ? Math.round(sec * 1000) : NaN; })();
      rawStepWaitSec += wMs / 1000;
      if (wMs > 0 && Number.isFinite(tdMs) && Number.isFinite(gMs) && tdMs > gMs) {
        preViewThinkSec += Math.min(wMs, tdMs) / 1000;
      }
    }
    const adjChatTtft = chatTtft !== null && preViewThinkSec > 0 ? Math.max(0.05, chatTtft - preViewThinkSec) : chatTtft;
    const ttft = stepTtft !== null && adjChatTtft !== null ? Math.max(adjChatTtft, stepTtft) : (stepTtft ?? adjChatTtft);
    counts.input += tokenCount(usage.inputTokens) ?? 0;
    counts.output += output ?? 0;
    counts.responseOutput += responseTokens ?? 0;
    counts.thinkingOutput += thinking ?? 0;
    counts.cacheRead += tokenCount(usage.cacheReadTokens) ?? 0;
    counts.cacheWrite += tokenCount(usage.cacheWriteTokens) ?? 0;
    if (ttft !== null) ttftValues.push(ttft);
    const totalWallStepTtft = rawStepWaitSec > 0 ? Math.max(rawStepWaitSec, chatTtft ?? 0) : (chatTtft ?? 0);
    modelSeconds += totalWallStepTtft + (duration ?? 0);
    const reasons = [];
    if (['outputTokens','responseOutputTokens','thinkingOutputTokens'].some(key=>usage[key] !== undefined && tokenCount(usage[key]) === null) ||
        output !== null && (visible !== null && visible > output || thinking !== null && thinking > output ||
          visible !== null && thinking !== null && visible + thinking > output)) reasons.push('token-scope');
    // One retryInfos entry is the ordinary attempt record, not evidence of a retry.
    // Multiple differing usage records lack attempt-specific timing in this API.
    const attempts = (Array.isArray(chat.retryInfos) ? chat.retryInfos : []).filter(info=>info?.usage);
    if (attempts.length > 1 && attempts.some(info=>['outputTokens','responseOutputTokens','thinkingOutputTokens'].some(key=>
        tokenCount(info.usage[key]) !== tokenCount(usage[key])))) reasons.push('retry-scope');
    const toolOnly = planners.length > 0 && planners.every(step=>step.plannerResponse?.toolCalls?.length > 0 &&
      !String(step.plannerResponse?.response || '').trim() && !String(step.plannerResponse?.modifiedResponse || '').trim());
    const basis = visible !== null || thinking !== null ? 'response' : 'all-output';
    const totalOut = output ?? ((responseTokens ?? 0) + (thinking ?? 0));
    let fullGenSeconds = null;
    for (const p of planners) {
      const pm = p?.metadata;
      const cMs = tsMs(pm?.c ?? pm?.createdAt);
      const vMs = tsMs(pm?.viewableAt);
      const fMs = tsMs(pm?.finishedGeneratingAt ?? pm?.e ?? pm?.completedAt);
      const wMs = typeof pm?.w === 'number' && Number.isFinite(pm.w) && pm.w > 0 ? pm.w
        : (Number.isFinite(cMs) && Number.isFinite(vMs) && vMs > cMs ? vMs - cMs : 0);
      const tdMs = typeof pm?.td === 'number' && Number.isFinite(pm.td) && pm.td > 0 ? pm.td
        : (() => { const sec = seconds(p?.plannerResponse?.thinkingDuration); return sec !== null && sec > 0 ? Math.round(sec * 1000) : NaN; })();
      let gMs = null;
      if (typeof pm?.g === 'number' && Number.isFinite(pm.g) && pm.g >= 250) {
        gMs = pm.g;
      } else if (Number.isFinite(vMs) && Number.isFinite(fMs) && fMs - vMs >= 250) {
        gMs = fMs - vMs;
      }
      if (gMs !== null) {
        const preThinkMs = wMs > 0 && Number.isFinite(tdMs) && tdMs > gMs ? Math.min(wMs, tdMs) : 0;
        fullGenSeconds = (fullGenSeconds ?? 0) + (gMs + preThinkMs) / 1000;
      }
    }
    if (fullGenSeconds !== null && duration !== null) fullGenSeconds = Math.max(fullGenSeconds, duration + preViewThinkSec);
    if (fullGenSeconds === null && (duration === null || duration >= 0.25)) {
      if ((thinking ?? 0) > 0 && ttft !== null && ttft > 0) fullGenSeconds = ttft + (duration ?? 0);
      else if (duration !== null && duration > 0) fullGenSeconds = duration;
    }
    const outputTps = totalOut !== null && totalOut > 0 && fullGenSeconds !== null && fullGenSeconds >= 0.25 && fullGenSeconds < 7200
      ? totalOut / fullGenSeconds
      : null;
    const PLACEHOLDER_MODEL_RE = /^MODEL_PLACEHOLDER_M\d+$/i;
    const realModelStr = v => { const s = String(v || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 120); return s && !PLACEHOLDER_MODEL_RE.test(s) ? s : ''; };
    const rawDisplay = realModelStr(chat.modelDisplayName) || realModelStr(chat.responseModel) || realModelStr(chat.model) || realModelStr(usage.model);
    const rawModelId = realModelStr(chat.responseModel) || realModelStr(usage.model) || realModelStr(chat.model);
    const hasTokens = Boolean((tokenCount(usage.inputTokens) ?? 0) > 0 || (tokenCount(usage.cacheReadTokens) ?? 0) > 0 || (tokenCount(usage.cacheWriteTokens) ?? 0) > 0 || (output ?? 0) > 0 || (responseTokens ?? 0) > 0 || (thinking ?? 0) > 0);
    const isEmptyStub = !hasTokens && !(duration > 0) && !(fullGenSeconds > 0) && ttft === null;
    const hadPlaceholderOnly = !rawDisplay && !rawModelId && [chat.modelDisplayName, chat.responseModel, chat.model, usage.model].some(v => PLACEHOLDER_MODEL_RE.test(String(v || '').trim()));
    const modelKey = `${rawDisplay}|${rawModelId}`;
    const sample = { responseTokens, thinkingTokens: thinking, totalOut, fullGenSeconds, outputTps, duration, ttft, reasons, toolOnly, isEmptyStub, hadPlaceholderOnly,
      createdAtMs: tsMs(chat.chatStartMetadata?.createdAt),
      tps: responseTokens !== null && duration > 0 ? responseTokens / duration : null,
      model: rawDisplay, modelId: rawModelId || null, modelKey, basis,
      profile: JSON.stringify([usage.apiProvider || '',chat.responseModel || usage.model || chat.model || chat.modelDisplayName || '',basis]) };
    samples.push(sample);
    ids.set(id,{signature,sample});
    for (const idx of generator.stepIndices || []) {
      if (Number.isInteger(idx) && idx >= 0 && !sampleByPlannerStep.has(idx) && /PLANNER_RESPONSE/i.test(String(steps[idx]?.type || ''))) {
        sampleByPlannerStep.set(idx, sample);
      }
    }
  }
  classifyRates(samples);
  const accepted = samples.filter(sample=>sample.status === 'ok');
  missingTiming = samples.filter(sample=>sample.status === 'missing' && sample.responseTokens > 0).length;
  const excludedTiming = samples.filter(sample=>sample.status === 'unreliable').length;
  const rateWarnings = samples.filter(sample=>sample.status === 'ok' && (sample.duration < 1 || sample.outlier)).length;
  const timingReasons = Object.fromEntries(RATE_REASONS.map(reason=>[reason,samples.filter(sample=>sample.reasons.includes(reason)).length]));
  const streamingSeconds = accepted.reduce((sum, s) => sum + s.duration, 0);
  const sampledTokens = accepted.reduce((sum, s) => sum + s.responseTokens, 0);
  const basisSamples = accepted.length ? accepted : samples;
  const PLANNER_STEP_RE = /PLANNER_RESPONSE/i;
  const TOOL_STEP_RE = /SEARCH_WEB|BROWSE|RUN_COMMAND|COMMAND|READ|WRITE|EDIT|CODE_ACTION|TOOL|MCP|LIST|GREP|VIEW|FIND|TERMINAL/i;
  const IDLE_WAIT_TOOL_RE = /^(?:ask_question|schedule)$/i;
  const ACTIVE_PLANNER_STATUS_RE = /RUNNING|IN_PROGRESS|GENERATING|STREAMING|PENDING|WAITING|QUEUED|EXECUTING/i;
  const ACTIVE_TOOL_STATUS_RE = /RUNNING|EXECUTING|IN_PROGRESS|PENDING|QUEUED|WAITING/i;
  const SETTLED_STEP_STATUS_RE = /DONE|COMPLETED|CLEARED|CANCELLED|CANCELED|STOPPED|FAILED|ERROR|SKIPPED/i;
  const isPlannerStep = s => PLANNER_STEP_RE.test(String(s?.type || ''));
  const isErrorStep = s => /ERROR_MESSAGE/i.test(String(s?.type || ''));
  const isCheckpointStep = s => /CHECKPOINT/i.test(String(s?.type || ''));
  const isToolStep = s => !isPlannerStep(s) && !isErrorStep(s) && (TOOL_STEP_RE.test(String(s?.type || '')) || Boolean(s?.metadata?.toolCall));
  const isIdleWaitTool = s => {
    const name = safeToolName(s);
    return Boolean(name && IDLE_WAIT_TOOL_RE.test(name));
  };
  const tools = steps.filter(isToolStep);
  const completedToolIntervals = tools.filter(s => !isIdleWaitTool(s)).map(s => [tsMs(s.metadata?.s ?? s.metadata?.startedAt ?? s.metadata?.createdAt), tsMs(s.metadata?.e ?? s.metadata?.completedAt)]);
  const toolSeconds = unionSeconds(completedToolIntervals);
  let lastGenStep = -1;
  for (const g of generators) {
    if (!g?.chatModel?.usage) continue;
    for (const idx of g.stepIndices || []) {
      if (Number.isInteger(idx) && idx > lastGenStep) lastGenStep = idx;
    }
  }
  let lastUserInputStep = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (/USER_INPUT/i.test(String(steps[i]?.type || ''))) { lastUserInputStep = i; break; }
  }
  const lastUserStepMetaTs = lastUserInputStep >= 0 ? tsMs(steps[lastUserInputStep]?.metadata?.c ?? steps[lastUserInputStep]?.metadata?.createdAt) : NaN;
  const respUserInputMs = tsMs(response.lastUserInputTime);
  const lastUserInputMs = Number.isFinite(lastUserStepMetaTs) ? lastUserStepMetaTs : respUserInputMs;

  let activePlannerIdx = -1;
  for (let i = steps.length - 1; i > lastUserInputStep; i--) {
    const s = steps[i];
    if (!isPlannerStep(s)) continue;
    const statusStr = String(s?.status || '');
    const finishedMs = tsMs(s?.metadata?.finishedGeneratingAt);
    const completedMs = tsMs(s?.metadata?.completedAt);
    if (ACTIVE_PLANNER_STATUS_RE.test(statusStr) && !Number.isFinite(finishedMs) && !Number.isFinite(completedMs)) {
      activePlannerIdx = i;
    }
    break;
  }
  const isRunning = /RUNNING|EXECUTING|IN_PROGRESS|GENERATING|STREAMING|PENDING|QUEUED|WORKING|STARTING/i.test(String(response.status || ''))
    || (activePlannerIdx >= 0 && activePlannerIdx > lastGenStep);
  let activeToolStartedAt = null, activeModelStartedAt = null, liveStream = null;
  let waitingFirstToken = false, firstTokenWaitStartedAt = null, waitingRequestKey = null, waitingUser = false;
  let liveActivity = null;
  const hasRespField = p => Boolean(
    p?.response === '1'
    || (typeof p?.response === 'string' && p.response.trim())
    || p?.modifiedResponse === '1'
    || (typeof p?.modifiedResponse === 'string' && p.modifiedResponse.trim())
  );
  const stepHasOutput = s => Boolean(
    s?.metadata?.viewableAt
    || typeof s?.metadata?.g === 'number'
    || s?.plannerResponse?.toolCalls?.length > 0
    || plannerStreamBytes(s?.plannerResponse) > 0
    || (seconds(s?.plannerResponse?.thinkingDuration) ?? 0) > 0
    || hasRespField(s?.plannerResponse)
  );
  const stepEndTs = (s, idx = -1) => {
    if (!s) return NaN;
    const m = s.metadata;
    if (isPlannerStep(s)) {
      const f = tsMs(m?.finishedGeneratingAt ?? m?.e ?? m?.completedAt);
      if (Number.isFinite(f)) return f;
      const c = tsMs(m?.c ?? m?.createdAt);
      if (Number.isFinite(c) && typeof m?.w === 'number' && typeof m?.g === 'number') return c + m.w + m.g;
      return tsMs(m?.viewableAt ?? m?.c ?? m?.createdAt);
    }
    if (isErrorStep(s)) return tsMs(m?.c ?? m?.createdAt);
    if (/USER_INPUT/i.test(String(s.type || ''))) {
      const ts = tsMs(m?.c ?? m?.createdAt);
      return Number.isFinite(ts) ? ts : (idx === lastUserInputStep ? lastUserInputMs : NaN);
    }
    return tsMs(m?.e ?? m?.completedAt ?? m?.finishedGeneratingAt ?? m?.s ?? m?.startedAt ?? m?.c ?? m?.createdAt);
  };
  const anchorBefore = idx => {
    for (let k = idx - 1; k >= 0; k--) {
      const prev = steps[k];
      if (isPlannerStep(prev) || isToolStep(prev) || /USER_INPUT/i.test(String(prev?.type || ''))) return `req-after:${k}`;
    }
    return 'req-after:init';
  };
  if (isRunning) {
    if (activePlannerIdx >= 0) {
      const s = steps[activePlannerIdx];
      const createdMs = tsMs(s.metadata?.c ?? s.metadata?.createdAt);
      const startedMs = tsMs(s.metadata?.startedAt);
      const viewableMs = tsMs(s.metadata?.viewableAt);
      let modelStartMs = Number.isFinite(createdMs) ? createdMs : Number.isFinite(startedMs) ? startedMs : viewableMs;
      let prevActorIdx = -1;
      const precedingErrorSteps = [];
      for (let j = activePlannerIdx - 1; j > lastUserInputStep; j--) {
        const prev = steps[j];
        if (isErrorStep(prev)) {
          precedingErrorSteps.unshift(prev);
          continue;
        }
        if (isPlannerStep(prev) || isToolStep(prev) || isCheckpointStep(prev)) { prevActorIdx = j; break; }
      }
      const precedingErrors = precedingErrorSteps.map(err => tsMs(err?.metadata?.c ?? err?.metadata?.createdAt));
      const prevAnchorMs = prevActorIdx >= 0 ? stepEndTs(steps[prevActorIdx], prevActorIdx) : lastUserInputMs;
      if (!Number.isFinite(modelStartMs) && Number.isFinite(prevAnchorMs)) modelStartMs = prevAnchorMs;
      if (Number.isFinite(modelStartMs)) activeModelStartedAt = new Date(modelStartMs).toISOString();
      const pr = s.plannerResponse;
      const bytes = plannerStreamBytes(pr);
      const hasFirstToken = stepHasOutput(s);
      const refStartMs = Number.isFinite(createdMs) ? createdMs : Number.isFinite(startedMs) ? startedMs : modelStartMs;
      const firstTokenSeconds = hasFirstToken && Number.isFinite(refStartMs) && Number.isFinite(viewableMs) && viewableMs >= refStartMs
        ? Math.round(viewableMs - refStartMs) / 1000
        : null;
      const streamStart = s.metadata?.viewableAt || s.metadata?.createdAt || null;
      liveStream = {
        stepIndex: activePlannerIdx,
        startedAt: streamStart && Number.isFinite(Date.parse(streamStart)) ? new Date(streamStart).toISOString() : null,
        bytes,
        hasFirstToken,
        firstTokenSeconds,
      };
      if (!hasFirstToken) {
        waitingFirstToken = true;
        const waitCandidates = [modelStartMs, ...(precedingErrors.length ? [prevAnchorMs, precedingErrors[0]] : [])].filter(Number.isFinite);
        const waitStartMs = waitCandidates.length ? Math.min(...waitCandidates) : NaN;
        firstTokenWaitStartedAt = Number.isFinite(waitStartMs) ? new Date(waitStartMs).toISOString() : activeModelStartedAt;
        waitingRequestKey = anchorBefore(activePlannerIdx);
        const lastErrMs = precedingErrors.filter(Number.isFinite).at(-1);
        const lastErrInfo = precedingErrorSteps.length ? stepErrorInfo(precedingErrorSteps.at(-1)) : null;
        liveActivity = precedingErrorSteps.length > 0
          ? {
              stage: 'retry',
              startedAt: Number.isFinite(lastErrMs) ? new Date(lastErrMs).toISOString() : firstTokenWaitStartedAt,
              waitSince: firstTokenWaitStartedAt,
              retryAttempts: precedingErrorSteps.length,
              ...(lastErrInfo?.kind ? { errKind: lastErrInfo.kind } : {}),
              ...(lastErrInfo?.detail ? { errDetail: lastErrInfo.detail } : {}),
              activeToolCount: 0,
              streamBytes: bytes,
            }
          : { stage: 'wait', startedAt: firstTokenWaitStartedAt, waitSince: firstTokenWaitStartedAt, retryAttempts: 0, activeToolCount: 0, streamBytes: bytes };
      } else {
        const hasResp = hasRespField(pr);
        const hasTools = Boolean((Array.isArray(pr?.toolCalls) && pr.toolCalls.length > 0) || pr?._toolCallBytes > 0);
        const hasThink = Boolean(pr?._thinkingBytes > 0 || (typeof pr?.thinking === 'string' ? pr.thinking.length > 0 : pr?.thinking > 0) || (seconds(pr?.thinkingDuration) ?? 0) > 0);
        const stage = hasResp ? 'generating' : hasTools ? 'tool-calling' : hasThink ? 'thinking' : 'generating';
        liveActivity = { stage, startedAt: liveStream.startedAt || activeModelStartedAt, waitSince: null, retryAttempts: 0, activeToolCount: 0, streamBytes: bytes };
      }
    } else {
      const maxCompletedToolEnd = completedToolIntervals.reduce((max, [, end]) => Number.isFinite(end) ? Math.max(max, end) : max, 0);
      const activeTools = [], activeIdleWaits = [];
      for (let i = lastUserInputStep + 1; i < steps.length; i++) {
        const s = steps[i];
        const isCp = isCheckpointStep(s);
        if (!isToolStep(s) && !isCp) continue;
        if (Number.isFinite(tsMs(s.metadata?.e ?? s.metadata?.completedAt))) continue;
        const statusStr = String(s.status || '');
        if (SETTLED_STEP_STATUS_RE.test(statusStr)) continue;
        const startedMs = tsMs(s.metadata?.s ?? s.metadata?.startedAt);
        const createdMs = tsMs(s.metadata?.c ?? s.metadata?.createdAt);
        const toolName = isCp ? '/compact' : safeToolName(s);
        const bucket = !isCp && isIdleWaitTool(s) ? activeIdleWaits : activeTools;
        if (Number.isFinite(startedMs)) {
          bucket.push({ startMs: startedMs, stage: isCp ? 'compacting' : toolCategory(s), ...(toolName ? { tool: toolName } : {}) });
        } else if ((ACTIVE_TOOL_STATUS_RE.test(statusStr) || isCp) && Number.isFinite(createdMs)) {
          bucket.push({ startMs: createdMs, stage: isCp ? 'compacting' : toolCategory(s), ...(toolName ? { tool: toolName } : {}) });
        }
      }
      if (activeTools.length) {
        const startMs = Math.max(Math.min(...activeTools.map(t => t.startMs)), maxCompletedToolEnd);
        activeToolStartedAt = new Date(startMs).toISOString();
        const latestTool = activeTools.at(-1);
        liveActivity = {
          stage: latestTool.stage,
          ...(latestTool.tool ? { tool: latestTool.tool } : {}),
          startedAt: activeToolStartedAt,
          waitSince: null,
          retryAttempts: 0,
          activeToolCount: activeTools.length,
          streamBytes: 0,
        };
      } else if (activeIdleWaits.length) {
        waitingUser = true;
      } else {
        let modelStartMs = NaN;
        for (let i = steps.length - 1; i > lastUserInputStep; i--) {
          const s = steps[i];
          if (!isPlannerStep(s)) continue;
          const statusStr = String(s?.status || '');
          const plannerSettled = SETTLED_STEP_STATUS_RE.test(statusStr)
            || Number.isFinite(tsMs(s?.metadata?.finishedGeneratingAt))
            || Number.isFinite(tsMs(s?.metadata?.completedAt))
            || typeof s?.metadata?.g === 'number';
          if (i > lastGenStep && !plannerSettled) {
            const ts = tsMs(s.metadata?.c ?? s.metadata?.createdAt ?? s.metadata?.startedAt ?? s.metadata?.viewableAt);
            if (Number.isFinite(ts)) modelStartMs = ts;
          }
          break;
        }
        let lastActorIdx = -1;
        for (let i = steps.length - 1; i > lastUserInputStep; i--) {
          if (isPlannerStep(steps[i]) || isToolStep(steps[i]) || isCheckpointStep(steps[i])) { lastActorIdx = i; break; }
        }
        const trailingErrorSteps = [];
        for (let i = Math.max(lastUserInputStep, lastActorIdx) + 1; i < steps.length; i++) {
          if (isErrorStep(steps[i])) trailingErrorSteps.push(steps[i]);
        }
        const trailingErrors = trailingErrorSteps.map(err => tsMs(err?.metadata?.c ?? err?.metadata?.createdAt));
        const firstErrMs = trailingErrors.filter(Number.isFinite)[0];
        const lastErrMs = trailingErrors.filter(Number.isFinite).at(-1);
        const turnHasCompact = steps.slice(Math.max(lastUserInputStep, lastActorIdx) + 1).some(isCompactSystemStep);
        if (!Number.isFinite(modelStartMs)) {
          modelStartMs = lastActorIdx >= 0 ? stepEndTs(steps[lastActorIdx], lastActorIdx) : lastUserInputMs;
          if (!Number.isFinite(modelStartMs) && Number.isFinite(firstErrMs)) modelStartMs = firstErrMs;
        }
        if (Number.isFinite(respUserInputMs) && lastActorIdx < 0 && (!Number.isFinite(modelStartMs) || respUserInputMs > modelStartMs)) {
          modelStartMs = respUserInputMs;
        }
        if (Number.isFinite(modelStartMs)) activeModelStartedAt = new Date(modelStartMs).toISOString();
        if (lastActorIdx < 0) {
          waitingFirstToken = true;
          firstTokenWaitStartedAt = activeModelStartedAt;
          waitingRequestKey = lastUserInputStep >= 0 ? `req-after:${lastUserInputStep}` : 'req-after:init';
        } else if (isToolStep(steps[lastActorIdx])) {
          waitingFirstToken = true;
          firstTokenWaitStartedAt = activeModelStartedAt;
          waitingRequestKey = `req-after:${lastActorIdx}`;
        } else if (isCheckpointStep(steps[lastActorIdx])) {
          const turnSlice = steps.slice(lastUserInputStep + 1, lastActorIdx);
          const standaloneCompactDone = isCompletedCheckpoint(steps[lastActorIdx])
            && turnSlice.some(isCompactSystemStep)
            && !turnSlice.some(st => isPlannerStep(st) || isToolStep(st));
          if (!standaloneCompactDone) {
            waitingFirstToken = true;
            firstTokenWaitStartedAt = activeModelStartedAt;
            waitingRequestKey = `req-after:${lastActorIdx}`;
          }
        } else {
          const s = steps[lastActorIdx];
          const statusStr = String(s?.status || '');
          const plannerSettled = SETTLED_STEP_STATUS_RE.test(statusStr)
            || Number.isFinite(tsMs(s?.metadata?.finishedGeneratingAt))
            || Number.isFinite(tsMs(s?.metadata?.completedAt))
            || typeof s?.metadata?.g === 'number';
          if (lastActorIdx > lastGenStep && !plannerSettled && !stepHasOutput(s)) {
            waitingFirstToken = true;
            firstTokenWaitStartedAt = activeModelStartedAt;
            waitingRequestKey = anchorBefore(lastActorIdx);
          }
        }
        if (waitingFirstToken) {
          const waitFloor = Number.isFinite(modelStartMs) ? modelStartMs : 0;
          const matchedLogs = Array.isArray(response.logRetries)
            ? response.logRetries.filter(lr => lr && typeof lr === 'object' && tsMs(lr.at) >= waitFloor - 1000)
            : [];
          if (trailingErrorSteps.length > 0) {
            const lastErrInfo = stepErrorInfo(trailingErrorSteps.at(-1));
            liveActivity = {
              stage: 'retry',
              ...(turnHasCompact ? { subStage: 'compacting', tool: '/compact' } : {}),
              startedAt: Number.isFinite(lastErrMs) ? new Date(lastErrMs).toISOString() : firstTokenWaitStartedAt,
              waitSince: firstTokenWaitStartedAt,
              retryAttempts: trailingErrorSteps.length,
              ...(lastErrInfo?.kind ? { errKind: lastErrInfo.kind } : {}),
              ...(lastErrInfo?.detail ? { errDetail: lastErrInfo.detail } : {}),
              activeToolCount: 0,
              streamBytes: 0,
            };
          } else if (matchedLogs.length > 0) {
            const lastLog = matchedLogs.at(-1);
            liveActivity = {
              stage: 'retry',
              ...(turnHasCompact ? { subStage: 'compacting', tool: '/compact' } : {}),
              startedAt: lastLog.at || firstTokenWaitStartedAt,
              waitSince: firstTokenWaitStartedAt,
              retryAttempts: matchedLogs.length,
              ...(lastLog.kind ? { errKind: lastLog.kind } : {}),
              ...(lastLog.detail ? { errDetail: lastLog.detail } : {}),
              activeToolCount: 0,
              streamBytes: 0,
            };
          } else if (turnHasCompact) {
            liveActivity = {
              stage: 'compacting',
              subStage: 'compacting',
              tool: '/compact',
              startedAt: firstTokenWaitStartedAt,
              waitSince: firstTokenWaitStartedAt,
              retryAttempts: 0,
              activeToolCount: 0,
              streamBytes: 0,
            };
          } else {
            liveActivity = { stage: 'wait', startedAt: firstTokenWaitStartedAt, waitSince: firstTokenWaitStartedAt, retryAttempts: 0, activeToolCount: 0, streamBytes: 0 };
          }
        }
      }
    }
    if (liveActivity) {
      let turnReqs = 0, turnTools = 0, firstTurnStepMs = NaN;
      for (let k = lastUserInputStep + 1; k < steps.length; k++) {
        if (isPlannerStep(steps[k])) turnReqs++;
        else if (isToolStep(steps[k])) turnTools++;
        if (!Number.isFinite(firstTurnStepMs)) {
          const sm = steps[k]?.metadata;
          const ts = isToolStep(steps[k])
            ? tsMs(sm?.s ?? sm?.startedAt ?? sm?.c ?? sm?.createdAt)
            : tsMs(sm?.c ?? sm?.createdAt ?? sm?.s ?? sm?.startedAt);
          if (Number.isFinite(ts)) firstTurnStepMs = ts;
        }
      }
      const turnStartMs = Number.isFinite(respUserInputMs) ? respUserInputMs : firstTurnStepMs;
      if (Number.isFinite(turnStartMs)) liveActivity.turnStartedAt = new Date(turnStartMs).toISOString();
      liveActivity.turnRequests = turnReqs;
      liveActivity.turnToolCount = turnTools;
    }
  }

  // End-to-end Working breakdown & Request Cycles (counts + non-overlapping intervals).
  const normalTtftsMs = samples
    .filter(s => typeof s.ttft === 'number' && Number.isFinite(s.ttft) && s.ttft > 0 && s.ttft < 30
      && typeof s.duration === 'number' && s.duration >= 0.5
      && (s.totalOut ?? 0) / s.duration <= 400)
    .map(s => Math.round(s.ttft * 1000))
    .sort((a, b) => a - b);
  const baselineTtftMs = normalTtftsMs.length
    ? Math.max(1000, Math.min(6000, normalTtftsMs[Math.floor(normalTtftsMs.length / 2)]))
    : 3000;
  const phaseIntervals = Object.fromEntries(PHASE_ORDER.map(k => [k, []]));
  const phaseCounts = Object.fromEntries(PHASE_ORDER.map(k => [k, 0]));
  const coveredSamples = new Set();
  const cycles = [];
  const newCycle = () => ({ intervals: [], samples: new Set(), hasPlanner: false, hasError: false });
  let cycle = newCycle(), lastAnchorMs = NaN, synOffset = 1e11;
  const pushSynthSampleIntervals = (cyc, s) => {
    const wMs = Math.round((s.ttft ?? 0) * 1000);
    const gMs = Math.round((s.fullGenSeconds ?? s.duration ?? 0) * 1000);
    const t0 = Number.isFinite(s.createdAtMs) ? s.createdAtMs : synOffset;
    if (t0 === synOffset) synOffset += Math.max(10000, wMs + gMs + 1000);
    if (wMs > 0) { phaseIntervals.wait.push([t0, t0 + wMs]); phaseCounts.wait++; cyc.intervals.push([t0, t0 + wMs]); }
    if (gMs > 0) { phaseIntervals.output.push([t0 + wMs, t0 + wMs + gMs]); phaseCounts.output++; cyc.intervals.push([t0 + wMs, t0 + wMs + gMs]); }
  };
  const flushCycle = () => {
    if (cycle.hasPlanner || cycle.hasError || cycle.intervals.length) cycles.push(cycle);
    cycle = newCycle();
  };
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (!s || typeof s !== 'object') continue;
    const typeStr = String(s.type || ''), meta = s.metadata;
    if (/USER_INPUT/i.test(typeStr)) {
      flushCycle();
      const uMs = i === lastUserInputStep ? lastUserInputMs : tsMs(meta?.c ?? meta?.createdAt);
      lastAnchorMs = Number.isFinite(uMs) ? uMs : NaN;
      continue;
    }
    if (i === activePlannerIdx) continue;
    if (isErrorStep(s)) {
      if (cycle.hasPlanner) flushCycle();
      phaseCounts.retry++;
      cycle.hasError = true;
      const errMs = tsMs(meta?.c ?? meta?.createdAt);
      if (Number.isFinite(errMs)) {
        if (Number.isFinite(lastAnchorMs) && errMs > lastAnchorMs && errMs - lastAnchorMs < 7200000) {
          phaseIntervals.retry.push([lastAnchorMs, errMs]);
          cycle.intervals.push([lastAnchorMs, errMs]);
        }
        lastAnchorMs = errMs;
      }
      continue;
    }
    if (isCheckpointStep(s)) {
      if (isCompletedCheckpoint(s)) {
        phaseCounts.compacting++;
        const cs = tsMs(meta?.startedAt ?? meta?.createdAt);
        const ce = tsMs(meta?.completedAt);
        if (Number.isFinite(cs) && Number.isFinite(ce) && ce >= cs && ce - cs < 7200000) {
          phaseIntervals.compacting.push([cs, ce]);
          cycle.intervals.push([cs, ce]);
          lastAnchorMs = Number.isFinite(lastAnchorMs) ? Math.max(lastAnchorMs, ce) : ce;
        }
      }
      continue;
    }
    if (isToolStep(s)) {
      const ts = tsMs(meta?.s ?? meta?.startedAt ?? meta?.createdAt);
      const te = tsMs(meta?.e ?? meta?.completedAt);
      if (isIdleWaitTool(s)) {
        if (Number.isFinite(te)) lastAnchorMs = Number.isFinite(lastAnchorMs) ? Math.max(lastAnchorMs, te) : te;
        else if (Number.isFinite(ts)) lastAnchorMs = Number.isFinite(lastAnchorMs) ? Math.max(lastAnchorMs, ts) : ts;
        continue;
      }
      const cat = toolCategory(s);
      if (Number.isFinite(te) || SETTLED_STEP_STATUS_RE.test(String(s.status || ''))) phaseCounts[cat]++;
      if (Number.isFinite(ts) && Number.isFinite(te) && te >= ts && te - ts < 7200000) {
        phaseIntervals[cat].push([ts, te]);
        cycle.intervals.push([ts, te]);
        lastAnchorMs = Number.isFinite(lastAnchorMs) ? Math.max(lastAnchorMs, te) : te;
      }
      continue;
    }
    if (isPlannerStep(s)) {
      if (cycle.hasPlanner) flushCycle();
      cycle.hasPlanner = true;
      const linked = sampleByPlannerStep.get(i);
      if (linked) { coveredSamples.add(linked); cycle.samples.add(linked); }
      const cMs = tsMs(meta?.c ?? meta?.createdAt);
      const wMs = typeof meta?.w === 'number' && Number.isFinite(meta.w) && meta.w > 0 ? meta.w : NaN;
      const vRaw = tsMs(meta?.viewableAt);
      const vMs = Number.isFinite(vRaw) ? vRaw : (Number.isFinite(cMs) && Number.isFinite(wMs) ? cMs + wMs : NaN);
      const fRaw = tsMs(meta?.finishedGeneratingAt ?? meta?.e ?? meta?.completedAt);
      const gMs = typeof meta?.g === 'number' && Number.isFinite(meta.g) && meta.g >= 250
        ? meta.g
        : (Number.isFinite(vMs) && Number.isFinite(fRaw) && fRaw > vMs ? fRaw - vMs : NaN);
      const fMs = Number.isFinite(fRaw) ? fRaw : (Number.isFinite(vMs) && Number.isFinite(gMs) ? vMs + gMs : NaN);
      const tdMs = typeof meta?.td === 'number' && Number.isFinite(meta.td) && meta.td > 0
        ? meta.td
        : (() => { const sec = seconds(s.plannerResponse?.thinkingDuration); return sec !== null && sec > 0 ? Math.round(sec * 1000) : NaN; })();
      let stepRecordedInterval = false;
      const waitStart = Number.isFinite(cMs) ? cMs : (Number.isFinite(vMs) && Number.isFinite(wMs) ? vMs - wMs : lastAnchorMs);
      const waitSpanMs = Number.isFinite(waitStart) && Number.isFinite(vMs) && vMs > waitStart && vMs - waitStart < 7200000 ? vMs - waitStart : 0;
      const genMs = Number.isFinite(vMs) && Number.isFinite(fMs) && fMs >= vMs && fMs - vMs < 7200000 ? fMs - vMs : 0;
      const hasOverflowThink = Number.isFinite(tdMs) && tdMs > genMs && waitSpanMs > 0;
      const preViewThinkMs = hasOverflowThink ? Math.min(waitSpanMs, tdMs) : 0;
      const isBufferedOutput = !hasOverflowThink && (!Number.isFinite(tdMs) || tdMs <= 0)
        && genMs < 1500 && linked && (linked.totalOut ?? 0) >= 100
        && (waitSpanMs > 15000 || ((linked.totalOut ?? 0) >= 300 && waitSpanMs > 5000))
        && (linked.totalOut / Math.max(0.05, genMs / 1000)) > 500;
      const bufferedWaitMs = isBufferedOutput ? Math.min(waitSpanMs, baselineTtftMs) : 0;
      if (waitSpanMs > 0) {
        const actualWaitEnd = isBufferedOutput ? waitStart + bufferedWaitMs : vMs - preViewThinkMs;
        if (actualWaitEnd > waitStart) {
          phaseIntervals.wait.push([waitStart, actualWaitEnd]);
          cycle.intervals.push([waitStart, actualWaitEnd]);
          phaseCounts.wait++;
        }
        stepRecordedInterval = true;
      }
      if (Number.isFinite(vMs) && Number.isFinite(fMs) && fMs >= vMs && fMs - vMs < 7200000) {
        if (isBufferedOutput) {
          const outStart = waitStart + bufferedWaitMs;
          if (fMs > outStart) {
            phaseIntervals.output.push([outStart, fMs]);
            phaseCounts.output++;
            cycle.intervals.push([outStart, vMs]);
            stepRecordedInterval = true;
          }
        } else if (preViewThinkMs > 0) {
          const postThinkMs = Math.min(genMs, Math.max(0, tdMs - preViewThinkMs));
          const thinkStart = vMs - preViewThinkMs;
          const thinkEnd = vMs + postThinkMs;
          phaseIntervals.thinking.push([thinkStart, thinkEnd]);
          phaseCounts.thinking++;
          stepRecordedInterval = true;
          if (fMs > thinkEnd) { phaseIntervals.output.push([thinkEnd, fMs]); phaseCounts.output++; }
          cycle.intervals.push([thinkStart, vMs]);
        } else {
          const postThinkMs = Number.isFinite(tdMs) ? Math.max(0, Math.min(genMs, tdMs - waitSpanMs)) : 0;
          const splitMs = vMs + postThinkMs;
          if (postThinkMs > 0) { phaseIntervals.thinking.push([vMs, splitMs]); phaseCounts.thinking++; stepRecordedInterval = true; }
          if (fMs > splitMs) { phaseIntervals.output.push([splitMs, fMs]); phaseCounts.output++; stepRecordedInterval = true; }
        }
        cycle.intervals.push([vMs, fMs]);
      } else if (Number.isFinite(waitStart) && Number.isFinite(fMs) && fMs > waitStart && fMs - waitStart < 7200000) {
        const spanMs = fMs - waitStart;
        const thinkMs = Number.isFinite(tdMs) ? Math.min(spanMs, tdMs) : 0;
        const splitMs = waitStart + thinkMs;
        if (thinkMs > 0) { phaseIntervals.thinking.push([waitStart, splitMs]); phaseCounts.thinking++; stepRecordedInterval = true; }
        if (fMs > splitMs) { phaseIntervals.output.push([splitMs, fMs]); phaseCounts.output++; stepRecordedInterval = true; }
        cycle.intervals.push([waitStart, fMs]);
      }
      if (!stepRecordedInterval && linked) pushSynthSampleIntervals(cycle, linked);
      const endT = Number.isFinite(fMs) ? fMs : Number.isFinite(vMs) ? vMs : cMs;
      if (Number.isFinite(endT)) lastAnchorMs = endT;
    }
  }
  flushCycle();

  const orphanSamples = samples.filter(s => !coveredSamples.has(s));
  for (const cyc of cycles) {
    if (cyc.hasPlanner && !cyc.samples.size && orphanSamples.length) {
      const next = orphanSamples.shift();
      coveredSamples.add(next);
      cyc.samples.add(next);
      if (!cyc.intervals.length) pushSynthSampleIntervals(cyc, next);
    }
  }
  for (const s of orphanSamples) {
    const cyc = newCycle();
    cyc.hasPlanner = true;
    cyc.samples.add(s);
    pushSynthSampleIntervals(cyc, s);
    cycles.push(cyc);
  }

  const retryMerged = mergeIntervals(phaseIntervals.retry);
  const mergedByPhase = Object.fromEntries(PHASE_ORDER.map(k => [
    k,
    k === 'retry' ? retryMerged : k === 'wait' ? subtractIntervals(phaseIntervals.wait, retryMerged) : mergeIntervals(phaseIntervals[k]),
  ]));
  const allWorkMerged = mergeIntervals(Object.values(mergedByPhase).flat());
  const workingSeconds = intervalsMs(allWorkMerged) / 1000;
  const realSettledEndMs = allWorkMerged.filter(([, b]) => b > 1e12).at(-1)?.[1] || 0;
  const lastSettledEndAt = realSettledEndMs > 0 ? new Date(realSettledEndMs).toISOString() : null;
  let liveWorkingSince = null;
  if (isRunning && liveActivity?.startedAt) {
    const activeStartMs = tsMs(liveActivity.startedAt);
    if (Number.isFinite(activeStartMs)) liveWorkingSince = new Date(Math.max(activeStartMs, realSettledEndMs)).toISOString();
  }

  const workingCycles = [];
  for (const cyc of cycles) {
    const cycSamples = [...cyc.samples];
    const unreliable = cycSamples.length > 0 && cycSamples.every(x => x.status === 'unreliable');
    const tokens = unreliable ? 0 : cycSamples.reduce((sum, x) => sum + (x.totalOut ?? x.responseTokens ?? 0), 0);
    let sec = intervalsMs(mergeIntervals(cyc.intervals)) / 1000;
    if (sec <= 0 && cycSamples.length) {
      sec = cycSamples.reduce((sum, x) => sum + (x.ttft ?? 0) + (x.fullGenSeconds ?? x.duration ?? 0), 0);
    }
    if (!unreliable && tokens > 0 && sec >= 0.25 && sec < 7200) {
      workingCycles.push({ tps: Math.round((tokens / sec) * 100) / 100, duration: Math.round(sec * 100) / 100, tokens });
    } else if (!unreliable && tokens === 0 && cyc.hasError && sec >= 5 && sec < 7200) {
      workingCycles.push({ tps: 0, duration: Math.round(sec * 100) / 100, tokens: 0 });
    }
  }
  const workingHistory = workingCycles.slice(-30);
  const allUnreliable = accepted.length === 0 && excludedTiming > 0 && !phaseCounts.retry;
  const workingTps = allUnreliable
    ? null
    : (workingSeconds > 0 && counts.output > 0
      ? counts.output / workingSeconds
      : (workingSeconds >= 5 && phaseCounts.retry > 0 && counts.output === 0 ? 0 : null));
  const latest = samples.at(-1) || null;
  const latestWorkingTps = latest?.status === 'unreliable' ? null : (workingCycles.length ? workingCycles.at(-1).tps : null);

  const outputSamples = samples.filter(s => typeof s.outputTps === 'number' && Number.isFinite(s.outputTps) && s.outputTps > 0 && s.outputTps < 2000 && !s.reasons.length);
  const totalGenSeconds = outputSamples.reduce((sum, s) => sum + s.fullGenSeconds, 0);
  const totalGenTokens = outputSamples.reduce((sum, s) => sum + s.totalOut, 0);
  const outputTps = totalGenSeconds > 0 ? totalGenTokens / totalGenSeconds : null;
  const latestOutputSample = outputSamples.at(-1) || null;
  const latestOutputTps = latestOutputSample ? latestOutputSample.outputTps : null;
  const tpsHistory = (outputSamples.length ? outputSamples : accepted).slice(-30).map(s => ({
    tps: Math.round((s.outputTps ?? s.tps) * 100) / 100,
    duration: Math.round((s.fullGenSeconds ?? s.duration) * 100) / 100,
  }));
  const breakdownPhases = [];
  for (const id of PHASE_ORDER) {
    const sec = Math.round((intervalsMs(mergedByPhase[id]) / 1000) * 100) / 100;
    const count = phaseCounts[id] || 0;
    if (sec > 0 || count > 0) breakdownPhases.push({ id, count, seconds: sec });
  }
  const workBreakdown = {
    totalSeconds: Math.round(workingSeconds * 100) / 100,
    outputTokens: counts.output,
    streamSeconds: Math.round(totalGenSeconds * 100) / 100,
    streamTps: outputTps !== null ? Math.round(outputTps * 100) / 100 : null,
    phases: breakdownPhases,
  };
  let latestPendingTtft = null;
  if (generators.length === 0 || lastGenStep >= 0) {
    for (let i = lastGenStep + 1; i < steps.length; i++) {
      if (!isPlannerStep(steps[i])) continue;
      const w = plannerStepTtft(steps[i]);
      if (w !== null) {
        ttftValues.push(w);
        latestPendingTtft = w;
      }
    }
  }
  const recentTtfts = ttftValues.slice(-30);
  const avgTtftSeconds = recentTtfts.length ? recentTtfts.reduce((sum, v) => sum + v, 0) / recentTtfts.length : null;
  const PLACEHOLDER_MODEL_RE = /^MODEL_PLACEHOLDER_M\d+$/i;
  const realModelStr = v => { const s = String(v || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 120); return s && !PLACEHOLDER_MODEL_RE.test(s) ? s : ''; };
  // Backfill missing responseModel on retry/aborted samples from the same session's displayName -> real responseModel map.
  const displayToRealId = new Map();
  for (const s of samples) {
    if (s.model && s.modelId) displayToRealId.set(s.model, s.modelId);
  }
  for (const s of samples) {
    if (!s.modelId && s.model && displayToRealId.has(s.model)) {
      s.modelId = displayToRealId.get(s.model);
      s.modelKey = `${s.model}|${s.modelId}`;
    }
  }
  const lastGen = [...generators].reverse().find(g => g.chatModel && (realModelStr(g.chatModel.modelDisplayName) || realModelStr(g.chatModel.responseModel))) || [...generators].reverse().find(g => g.chatModel) || null;
  const lastChat = lastGen?.chatModel;
  const latestRealSample = [...samples].reverse().find(s => !s.isEmptyStub && (s.model || s.modelId)) || [...samples].reverse().find(s => s.model || s.modelId) || latest;
  const activeModel = latestRealSample?.model || realModelStr(lastChat?.modelDisplayName) || realModelStr(lastChat?.responseModel) || realModelStr(lastChat?.model) || null;
  const activeModelId = latestRealSample?.modelId || realModelStr(lastChat?.responseModel) || realModelStr(lastChat?.usage?.model) || realModelStr(lastChat?.model) || (activeModel ? displayToRealId.get(activeModel) || null : null);
  const activeModelKey = latestRealSample?.modelKey && (latestRealSample.model || latestRealSample.modelId)
    ? latestRealSample.modelKey
    : (activeModel || activeModelId ? `${activeModel || ''}|${activeModelId || ''}` : null);

  // Per-model / thinking-effort TPS buckets: switching model or effort recalculates
  // independently, while switching back to an earlier model merges cumulatively.
  const modelBuckets = new Map();
  for (const [si, s] of samples.entries()) {
    if (s.isEmptyStub || s.hadPlaceholderOnly) continue;
    let b = modelBuckets.get(s.modelKey);
    if (!b) {
      b = { key: s.modelKey, model: s.model || s.modelId || 'Unknown', modelId: s.modelId || null, samples: [], cycles: [], lastOrder: si };
      modelBuckets.set(s.modelKey, b);
    }
    b.samples.push(s);
    b.lastOrder = si;
  }
  let cycleModelFallback = samples.find(s => !s.isEmptyStub && modelBuckets.has(s.modelKey))?.modelKey || null;
  for (const cyc of cycles) {
    const cycSamples = [...cyc.samples].filter(s => !s.isEmptyStub && modelBuckets.has(s.modelKey));
    const mk = cycSamples.length ? cycSamples.at(-1).modelKey : cycleModelFallback;
    if (mk && modelBuckets.has(mk)) {
      modelBuckets.get(mk).cycles.push(cyc);
      cycleModelFallback = mk;
    }
  }
  const singleModelSession = modelBuckets.size <= 1;
  const bucketOrder = new Map([...modelBuckets.values()].map(b => [b.key, b.lastOrder]));
  const rawModelTps = [...modelBuckets.values()].map(b => {
    const isAct = b.key === activeModelKey;
    if (singleModelSession) {
      return {
        key: b.key,
        model: b.model,
        modelId: b.modelId,
        active: isAct,
        requests: b.samples.length,
        measuredRequests: accepted.length,
        outputTokens: counts.output,
        workingSeconds: Math.round(workingSeconds * 100) / 100,
        workingTps,
        latestWorkingTps,
        workingHistory,
        tps: streamingSeconds > 0 ? sampledTokens / streamingSeconds : null,
        latestTps: latest?.status === 'ok' ? latest.tps : null,
        outputTps,
        latestOutputTps,
        tpsHistory,
        ttftSeconds: avgTtftSeconds,
        latestTtftSeconds: latestPendingTtft ?? latest?.ttft ?? null,
        latestRateStatus: latest?.status ?? 'missing',
      };
    }
    const mAcc = b.samples.filter(s => s.status === 'ok');
    const mOut = b.samples.filter(s => typeof s.outputTps === 'number' && Number.isFinite(s.outputTps) && s.outputTps > 0 && s.outputTps < 2000 && !s.reasons.length);
    const mLatest = b.samples.at(-1) || null;
    const mOutTok = b.samples.reduce((sum, s) => sum + (s.totalOut ?? 0), 0);
    const mIntervals = mergeIntervals(b.cycles.flatMap(c => c.intervals));
    const mWorkSec = intervalsMs(mIntervals) / 1000;
    const mHasError = b.cycles.some(c => c.hasError);
    const mWorkCycles = [];
    for (const cyc of b.cycles) {
      const cs = [...cyc.samples];
      const unrel = cs.length > 0 && cs.every(x => x.status === 'unreliable');
      const tok = unrel ? 0 : cs.reduce((sum, x) => sum + (x.totalOut ?? x.responseTokens ?? 0), 0);
      let sec = intervalsMs(mergeIntervals(cyc.intervals)) / 1000;
      if (sec <= 0 && cs.length) sec = cs.reduce((sum, x) => sum + (x.ttft ?? 0) + (x.fullGenSeconds ?? x.duration ?? 0), 0);
      if (!unrel && tok > 0 && sec >= 0.25 && sec < 7200) {
        mWorkCycles.push({ tps: Math.round((tok / sec) * 100) / 100, duration: Math.round(sec * 100) / 100, tokens: tok });
      } else if (!unrel && tok === 0 && cyc.hasError && sec >= 5 && sec < 7200) {
        mWorkCycles.push({ tps: 0, duration: Math.round(sec * 100) / 100, tokens: 0 });
      }
    }
    const mAllUnrel = mAcc.length === 0 && b.samples.some(s => s.status === 'unreliable') && !mHasError;
    const mWorkTps = mAllUnrel
      ? null
      : (mWorkSec > 0 && mOutTok > 0
        ? mOutTok / mWorkSec
        : (mWorkSec >= 5 && mHasError && mOutTok === 0 ? 0 : null));
    const mLatestWorkTps = mLatest?.status === 'unreliable' ? null : (mWorkCycles.length ? mWorkCycles.at(-1).tps : null);
    const mStreamSec = mAcc.reduce((sum, s) => sum + s.duration, 0);
    const mStreamTok = mAcc.reduce((sum, s) => sum + s.responseTokens, 0);
    const mGenSec = mOut.reduce((sum, s) => sum + s.fullGenSeconds, 0);
    const mGenTok = mOut.reduce((sum, s) => sum + s.totalOut, 0);
    const mOutTps = mGenSec > 0 ? mGenTok / mGenSec : null;
    const mTpsHist = (mOut.length ? mOut : mAcc).slice(-30).map(s => ({
      tps: Math.round((s.outputTps ?? s.tps) * 100) / 100,
      duration: Math.round((s.fullGenSeconds ?? s.duration) * 100) / 100,
    }));
    const mTtfts = b.samples.map(s => s.ttft).filter(v => v !== null);
    if (isAct && latestPendingTtft !== null) mTtfts.push(latestPendingTtft);
    const mRecentTtfts = mTtfts.slice(-30);
    const mAvgTtft = mRecentTtfts.length ? mRecentTtfts.reduce((sum, v) => sum + v, 0) / mRecentTtfts.length : null;
    return {
      key: b.key,
      model: b.model,
      modelId: b.modelId,
      active: isAct,
      requests: b.samples.length,
      measuredRequests: mAcc.length,
      outputTokens: mOutTok,
      workingSeconds: Math.round(mWorkSec * 100) / 100,
      workingTps: mWorkTps,
      latestWorkingTps: mLatestWorkTps,
      workingHistory: mWorkCycles.slice(-30),
      tps: mStreamSec > 0 ? mStreamTok / mStreamSec : null,
      latestTps: mLatest?.status === 'ok' ? mLatest.tps : null,
      outputTps: mOutTps,
      latestOutputTps: mOut.at(-1)?.outputTps ?? null,
      tpsHistory: mTpsHist,
      ttftSeconds: mAvgTtft,
      latestTtftSeconds: (isAct && latestPendingTtft !== null) ? latestPendingTtft : (mLatest?.ttft ?? null),
      latestRateStatus: mLatest?.status ?? 'missing',
    };
  }).sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (bucketOrder.get(b.key) ?? 0) - (bucketOrder.get(a.key) ?? 0));
  const hasMeasuredBucket = rawModelTps.some(m => m.outputTokens > 0 || m.measuredRequests > 0 || m.workingTps !== null || m.outputTps !== null || m.tps !== null || m.ttftSeconds !== null);
  const modelTps = hasMeasuredBucket
    ? rawModelTps.filter(m => m.outputTokens > 0 || m.measuredRequests > 0 || m.workingTps !== null || m.outputTps !== null || m.tps !== null || m.ttftSeconds !== null)
    : rawModelTps;
  if (modelTps.length && !modelTps.some(m => m.active)) modelTps[0].active = true;
  const activeEntry = modelTps.find(m => m.active) || modelTps[0] || null;
  const topTps = activeEntry ? activeEntry.tps : (streamingSeconds > 0 ? sampledTokens / streamingSeconds : null);
  const topLatestTps = activeEntry ? activeEntry.latestTps : (latest?.status === 'ok' ? latest.tps : null);
  const topOutputTps = activeEntry ? activeEntry.outputTps : outputTps;
  const topLatestOutputTps = activeEntry ? activeEntry.latestOutputTps : latestOutputTps;
  const topWorkingTps = activeEntry ? activeEntry.workingTps : workingTps;
  const topLatestWorkingTps = activeEntry ? activeEntry.latestWorkingTps : latestWorkingTps;
  const topWorkingHistory = activeEntry ? activeEntry.workingHistory : workingHistory;
  const topTpsHistory = activeEntry ? activeEntry.tpsHistory : tpsHistory;
  const topTtftSeconds = activeEntry ? activeEntry.ttftSeconds : avgTtftSeconds;
  const topLatestTtftSeconds = activeEntry ? activeEntry.latestTtftSeconds : (latestPendingTtft ?? latest?.ttft ?? null);
  const activeModelWorkingSeconds = activeEntry ? activeEntry.workingSeconds : workingSeconds;
  const activeModelOutputTokens = activeEntry ? activeEntry.outputTokens : counts.output;

  // Build recent turn step/error timeline (privacy-safe enums + tool names only) & previous-turn failure banner.
  let previousFailure = null;
  let traceStart = lastUserInputStep >= 0 ? lastUserInputStep + 1 : 0;
  let traceEnd = steps.length;
  if (lastUserInputStep > 0) {
    let prevUserIdx = -1;
    for (let k = lastUserInputStep - 1; k >= 0; k--) {
      if (/USER_INPUT/i.test(String(steps[k]?.type || ''))) { prevUserIdx = k; break; }
    }
    const prevErrs = [];
    for (let k = prevUserIdx + 1; k < lastUserInputStep; k++) {
      if (isErrorStep(steps[k])) prevErrs.push(steps[k]);
      else if (isPlannerStep(steps[k]) || isToolStep(steps[k])) prevErrs.length = 0;
    }
    if (prevErrs.length) {
      const lastPrevErr = prevErrs.at(-1);
      const info = stepErrorInfo(lastPrevErr);
      const errTs = tsMs(lastPrevErr?.metadata?.c ?? lastPrevErr?.metadata?.createdAt);
      previousFailure = {
        count: prevErrs.length,
        kind: info?.kind || 'api-error',
        ...(info?.detail ? { detail: info.detail } : {}),
        ...(Number.isFinite(errTs) ? { lastAt: new Date(errTs).toISOString() } : {}),
      };
    }
  }
  const hasTraceContentAfterUser = steps.slice(traceStart).some(s => isPlannerStep(s) || isToolStep(s) || isErrorStep(s) || isCheckpointStep(s) || isCompactSystemStep(s));
  if (!hasTraceContentAfterUser && !isRunning && lastUserInputStep > 0) {
    let prevUserIdx = -1;
    for (let k = lastUserInputStep - 1; k >= 0; k--) {
      if (/USER_INPUT/i.test(String(steps[k]?.type || ''))) { prevUserIdx = k; break; }
    }
    traceStart = prevUserIdx + 1;
    traceEnd = lastUserInputStep;
  }
  const traceItems = [];
  const consumedLogKeys = new Set();
  let traceAnchorMs = traceStart === lastUserInputStep + 1 ? lastUserInputMs : tsMs(steps[traceStart - 1]?.metadata?.c ?? steps[traceStart - 1]?.metadata?.createdAt);
  let errSeq = 0;
  for (let i = traceStart; i < traceEnd; i++) {
    const s = steps[i], m = s?.metadata;
    if (!s || typeof s !== 'object') continue;
    if (isCompactSystemStep(s)) {
      const startedAt = Number.isFinite(lastUserInputMs) ? new Date(lastUserInputMs).toISOString() : undefined;
      traceItems.push({ kind: 'compact', stage: 'compacting', tool: '/compact', status: isRunning && i === traceEnd - 1 ? 'running' : 'done', ...(startedAt ? { startedAt } : {}) });
      continue;
    }
    if (isErrorStep(s)) {
      errSeq++;
      const errMs = tsMs(m?.c ?? m?.createdAt);
      const info = stepErrorInfo(s);
      const dur = Number.isFinite(errMs) && Number.isFinite(traceAnchorMs) && errMs > traceAnchorMs && errMs - traceAnchorMs < 7200000
        ? Math.round(((errMs - traceAnchorMs) / 1000) * 10) / 10 : undefined;
      traceItems.push({
        kind: 'error',
        stage: 'retry',
        status: 'error',
        attempt: info?.attempt || errSeq,
        errKind: info?.kind || 'api-error',
        ...(info?.detail ? { errDetail: info.detail } : {}),
        ...(Number.isFinite(traceAnchorMs) ? { startedAt: new Date(traceAnchorMs).toISOString() } : {}),
        ...(Number.isFinite(errMs) ? { completedAt: new Date(errMs).toISOString() } : {}),
        ...(dur !== undefined ? { durationSec: dur } : {}),
      });
      if (Number.isFinite(errMs)) traceAnchorMs = errMs;
      continue;
    }
    if (isCheckpointStep(s)) {
      const cs = tsMs(m?.startedAt ?? m?.createdAt), ce = tsMs(m?.completedAt);
      const done = isCompletedCheckpoint(s);
      if (done && Array.isArray(response.logRetries) && response.logRetries.length) {
        let lrAnchor = Number.isFinite(cs) ? cs : traceAnchorMs;
        for (const lr of response.logRetries) {
          if (!lr || typeof lr !== 'object') continue;
          const lm = tsMs(lr.at);
          if (!Number.isFinite(lm)) continue;
          if (Number.isFinite(cs) && lm < cs - 1000) continue;
          if (Number.isFinite(ce) && lm > ce + 1000) continue;
          consumedLogKeys.add(`${lr.at}:${lr.attempt || 1}`);
          const dur = Number.isFinite(lrAnchor) && lm > lrAnchor ? Math.round(((lm - lrAnchor) / 1000) * 10) / 10 : undefined;
          traceItems.push({
            kind: 'error', stage: 'retry', status: 'error', source: 'log',
            tool: '/compact',
            attempt: lr.attempt || 1, errKind: lr.kind || 'api-error',
            ...(lr.detail ? { errDetail: lr.detail } : {}),
            ...(Number.isFinite(lrAnchor) ? { startedAt: new Date(lrAnchor).toISOString() } : {}),
            completedAt: lr.at,
            ...(dur !== undefined ? { durationSec: dur } : {}),
          });
          lrAnchor = lm;
        }
      }
      traceItems.push({
        kind: 'compact', stage: 'compacting', tool: '/compact', status: done ? 'done' : 'running',
        ...(Number.isFinite(cs) ? { startedAt: new Date(cs).toISOString() } : {}),
        ...(Number.isFinite(ce) ? { completedAt: new Date(ce).toISOString() } : {}),
        ...(Number.isFinite(cs) && Number.isFinite(ce) && ce >= cs ? { durationSec: Math.round(((ce - cs) / 1000) * 10) / 10 } : {}),
      });
      if (Number.isFinite(ce)) traceAnchorMs = ce;
      else if (Number.isFinite(cs)) traceAnchorMs = cs;
      continue;
    }
    if (isToolStep(s)) {
      const ts = tsMs(m?.s ?? m?.startedAt ?? m?.createdAt), te = tsMs(m?.e ?? m?.completedAt);
      const stStr = String(s.status || '');
      const failed = /FAILED|ERROR|CANCELLED|CANCELED|STOPPED/i.test(stStr);
      const done = Number.isFinite(te) || SETTLED_STEP_STATUS_RE.test(stStr);
      const toolName = safeToolName(s);
      traceItems.push({
        kind: 'tool', stage: toolCategory(s), ...(toolName ? { tool: toolName } : {}),
        status: failed ? 'error' : done ? 'done' : 'running',
        ...(Number.isFinite(ts) ? { startedAt: new Date(ts).toISOString() } : {}),
        ...(Number.isFinite(te) ? { completedAt: new Date(te).toISOString() } : {}),
        ...(Number.isFinite(ts) && Number.isFinite(te) && te >= ts ? { durationSec: Math.round(((te - ts) / 1000) * 10) / 10 } : {}),
      });
      if (Number.isFinite(te)) traceAnchorMs = te;
      else if (Number.isFinite(ts)) traceAnchorMs = ts;
      continue;
    }
    if (isPlannerStep(s)) {
      errSeq = 0;
      const isAct = i === activePlannerIdx;
      const cMs = tsMs(m?.c ?? m?.createdAt);
      const wMs = typeof m?.w === 'number' && Number.isFinite(m.w) ? m.w : NaN;
      const vMs = Number.isFinite(tsMs(m?.viewableAt)) ? tsMs(m?.viewableAt) : (Number.isFinite(cMs) && Number.isFinite(wMs) ? cMs + wMs : NaN);
      const fRaw = tsMs(m?.finishedGeneratingAt ?? m?.e);
      const gMs = typeof m?.g === 'number' && Number.isFinite(m.g) ? m.g : NaN;
      const fMs = Number.isFinite(fRaw) ? fRaw : (Number.isFinite(vMs) && Number.isFinite(gMs) ? vMs + gMs : NaN);
      const pr = s.plannerResponse;
      const toolOnly = Boolean(pr && typeof pr === 'object' && Array.isArray(pr.toolCalls) && pr.toolCalls.length > 0 && !String(pr.response || '').trim());
      const tdMs = typeof m?.td === 'number' && Number.isFinite(m.td) ? m.td : (() => { const sec = seconds(pr?.thinkingDuration); return sec !== null ? Math.round(sec * 1000) : NaN; })();
      const spanMs = Number.isFinite(cMs) && Number.isFinite(fMs) && fMs >= cMs ? fMs - cMs : (Number.isFinite(wMs) || Number.isFinite(gMs) ? (wMs || 0) + (gMs || 0) : NaN);
      const stStr = String(s.status || '');
      const hasFirstTok = stepHasOutput(s);
      const stage = isAct
        ? (!hasFirstTok ? 'wait' : liveActivity?.stage || 'generating')
        : (toolOnly ? 'tool-calling' : Number.isFinite(tdMs) && tdMs > 0 ? 'thinking' : 'output');
      const linked = sampleByPlannerStep.get(i);
      const sb = isAct ? plannerStreamBytes(pr) : 0;
      const thinkSecVal = Number.isFinite(tdMs) && tdMs > 0 ? Math.round((tdMs / 1000) * 10) / 10 : undefined;
      traceItems.push({
        kind: 'planner',
        stage,
        ...(toolOnly ? { tool: 'tool_calls' } : {}),
        status: isAct || /RUNNING|GENERATING|STREAMING|PENDING|WAITING|QUEUED|EXECUTING/i.test(stStr) ? 'running' : 'done',
        ...(Number.isFinite(cMs) ? { startedAt: new Date(cMs).toISOString() } : {}),
        ...(Number.isFinite(fMs) ? { completedAt: new Date(fMs).toISOString() } : {}),
        ...(Number.isFinite(spanMs) && spanMs >= 0 ? { durationSec: Math.round((spanMs / 1000) * 10) / 10 } : {}),
        ...(thinkSecVal !== undefined ? { thinkingSec: thinkSecVal } : {}),
        ...(typeof linked?.responseTokens === 'number' && linked.responseTokens > 0 ? { responseTokens: linked.responseTokens } : {}),
        ...(typeof linked?.thinkingTokens === 'number' && linked.thinkingTokens > 0 ? { thinkingTokens: linked.thinkingTokens } : {}),
        ...(sb > 0 ? { streamBytes: sb } : {}),
      });
      if (Number.isFinite(fMs)) traceAnchorMs = fMs;
      else if (Number.isFinite(vMs)) traceAnchorMs = vMs;
      else if (Number.isFinite(cMs)) traceAnchorMs = cMs;
    }
  }
  if (isRunning && liveActivity && activePlannerIdx < 0 && traceItems.every(it => it.status !== 'running' || it.tool === '/compact')) {
    const floorMs = tsMs(firstTokenWaitStartedAt) || 0;
    const logs = Array.isArray(response.logRetries) ? response.logRetries.filter(lr => lr && tsMs(lr.at) >= floorMs - 1000 && !consumedLogKeys.has(`${lr.at}:${lr.attempt || 1}`)) : [];
    let lrAnchor = floorMs || NaN;
    for (const lr of logs) {
      const errMs = tsMs(lr.at);
      const dur = Number.isFinite(errMs) && Number.isFinite(lrAnchor) && errMs > lrAnchor ? Math.round(((errMs - lrAnchor) / 1000) * 10) / 10 : undefined;
      traceItems.push({
        kind: 'error', stage: 'retry', status: 'error', source: 'log',
        attempt: lr.attempt || 1, errKind: lr.kind || 'api-error',
        ...(lr.detail ? { errDetail: lr.detail } : {}),
        ...(Number.isFinite(lrAnchor) ? { startedAt: new Date(lrAnchor).toISOString() } : {}),
        completedAt: lr.at,
        ...(dur !== undefined ? { durationSec: dur } : {}),
      });
      if (Number.isFinite(errMs)) lrAnchor = errMs;
    }
    if (liveActivity.stage === 'retry' || liveActivity.stage === 'wait' || liveActivity.stage === 'compacting') {
      if (traceItems.length && traceItems.at(-1).tool === '/compact' && traceItems.at(-1).status === 'running' && !logs.length) {
        traceItems.at(-1).startedAt = liveActivity.startedAt || traceItems.at(-1).startedAt;
      } else {
        traceItems.push({
          kind: liveActivity.stage === 'retry' ? 'error' : liveActivity.stage === 'compacting' ? 'compact' : 'wait',
          stage: liveActivity.stage,
          status: 'running',
          ...(liveActivity.tool ? { tool: liveActivity.tool } : {}),
          ...(liveActivity.stage === 'retry' ? { attempt: (liveActivity.retryAttempts || 0) + 1 } : {}),
          ...(liveActivity.errKind ? { errKind: liveActivity.errKind } : {}),
          ...(liveActivity.errDetail ? { errDetail: liveActivity.errDetail } : {}),
          ...(liveActivity.startedAt ? { startedAt: liveActivity.startedAt } : {}),
        });
      }
    }
  }
  const recentTrace = traceItems.slice(-14);

  return {
    source: 'Antigravity request metadata', status: response.status || null,
    conversationId: trajectory.cascadeId || null,
    steps: Number(response.numTotalSteps ?? steps.length), rounds: steps.filter(s => /USER_INPUT/.test(String(s.type))).length,
    requests: ids.size, measuredRequests: accepted.length, missingTiming, excludedTiming, rateWarnings, timingReasons, rateVersion: RATE_VERSION, counts,
    cache:{...cache,totalTokens:cache.inputTokens+cache.outputTokens,hitRate:cache.inputTokens>0?cache.cachedTokens/cache.inputTokens:null,complete:cache.missingRequests===0},
    tps: topTps, latestTps: topLatestTps,
    outputTps: topOutputTps, latestOutputTps: topLatestOutputTps,
    workingTps: topWorkingTps, latestWorkingTps: topLatestWorkingTps,
    workingSeconds, workingHistory: topWorkingHistory, workBreakdown,
    activeModelKey, activeModelWorkingSeconds, activeModelOutputTokens, modelTps,
    latestRateStatus: activeEntry?.latestRateStatus ?? latest?.status ?? 'missing',
    rateBasis: basisSamples.length && basisSamples.every(s => s.basis === 'response') ? 'response' : 'all-output',
    streamingSeconds, modelSeconds, toolSeconds, ttftSeconds: topTtftSeconds,
    latestTtftSeconds: topLatestTtftSeconds,
    liveTiming: { isRunning, activeModelStartedAt, activeToolStartedAt, waitingFirstToken, firstTokenWaitStartedAt, waitingRequestKey, liveWorkingSince, lastSettledEndAt, ...(waitingUser ? { waitingUser: true } : {}) },
    liveActivity,
    recentTrace,
    previousFailure,
    liveStream,
    tpsHistory: topTpsHistory,
    latestShortSample: latest?.status === 'ok' && latest.duration < 1, model: activeModel, modelId: activeModelId,
    context: latestContext(steps, generators, lastGen, lastChat),
    complete: Number(response.numTotalGeneratorMetadata ?? generators.length) === generators.length,
  };
}

export function quotaMetrics(response, now = Date.now()) {
  const root = response.response || response;
  const groups = root.groups?.length ? root.groups : root.buckets?.length ? [{ displayName: '账户额度', buckets: root.buckets }] : [];
  return groups.map((group, index) => ({
    id: group.buckets?.[0]?.bucketId?.replace(/-(5h|weekly)$/, '') || `group-${index}`,
    name: group.displayName || `额度组 ${index + 1}`, description: group.description || '',
    windows: Object.fromEntries(['5h', 'weekly'].map(window => {
      const bucket = (group.buckets || []).find(b => b.window === window || b.bucketId?.endsWith(`-${window}`));
      if (!bucket) return [window, { available: false, reason: '账户未返回此额度窗口' }];
      const fraction = Number(bucket.remainingFraction);
      const remaining = bucket.remainingFraction !== undefined && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1 ? fraction : null;
      const date = Date.parse(bucket.resetTime);
      return [window, { available: true, id: bucket.bucketId, remaining, amount: tokenCount(bucket.remainingAmount),
        resetAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
        expired: Number.isFinite(date) && date <= now, disabled: bucket.disabled === true, description: bucket.description || '' }];
    })),
  }));
}
