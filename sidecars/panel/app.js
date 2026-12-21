import { percent, rate, count, elapsed, countdown, resetDate } from './format.mjs';
import { createI18n } from './i18n.js';
import { createTheme } from './theme.js';
function initPanel(){
if(!document.querySelector('.widget')||window.__agPulsePanelInstalled)return;
window.__agPulsePanelInstalled=true;
const theme=createTheme();
let themeController=theme.attach(document.documentElement);
window.addEventListener('pagehide',()=>themeController.dispose());
window.addEventListener('pageshow',event=>{if(event.persisted)themeController=theme.attach(document.documentElement);});
const localGet=key=>{try{return localStorage.getItem(key);}catch{return null;}};
const localSet=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
const language=createI18n(localGet('ag-pulse-language'));
const t=language.t;

const $ = id => document.getElementById(id);
const compact=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n>=1e9?`${(n/1e9).toFixed(1).replace(/\.0$/,'')}B`:n>=1e6?`${(n/1e6).toFixed(1).replace(/\.0$/,'')}M`:n>=1e3?`${(n/1e3).toFixed(1).replace(/\.0$/,'')}K`:String(n);
const fmtUsd=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n>=100?'$'+n.toFixed(1):n>=1?'$'+n.toFixed(2):'$'+n.toFixed(3);
const chips = [...document.querySelectorAll('[data-card]')];
let snapshot = null, selectedGroup = localGet('ag-pulse-group'), group = null;
let pending = false, timer = null, serverOffset = 0, lastExpiredRefresh = 0, lastFullFetch = 0;
let selectedCard='speed',cardMotion=null;
let refreshRequest=null,manualRequest=null;
let usageDashboard=null,usageGuideDismissed=false;
const SAMPLE_OPTIONS=[500,1000,2000,5000];
let sampleIntervalMs=SAMPLE_OPTIONS.includes(Number(localGet('ag-pulse-tps-interval')))?Number(localGet('ag-pulse-tps-interval')):1000;
let tpsSeries=[],tpsSeriesConvo=null,tpsChartHoverIdx=null,sampleTimer=null;
let selectedModelKey=null,lastRenderedModelKey=null;
let streamState={activeModelKey:null,stepIdx:-1,samples:[],startedAtMs:0,lastBytes:0,lastByteAt:0,lastPlotAt:0,liveTps:null,liveDecodeTps:null,lastCompletedReqs:-1,lastHistSig:''};
const TTFT_HOLD_MS=3800;
const blankTtft=(convo=null)=>({convo,phase:'idle',waitKey:'',waitStartMs:0,holdValue:null,holdUntilMs:0,baseReqs:-1,lastSeenStepIdx:-1});
const ttftStates=new Map();
let ttftState=blankTtft(null);
function rememberTtft(st){
  if(!st?.convo)return;
  ttftStates.delete(st.convo);
  ttftStates.set(st.convo,{...st});
  if(ttftStates.size>40)ttftStates.delete(ttftStates.keys().next().value);
}
let workExpanded=localGet('ag-pulse-work-open')==='1';
let workPanelAnim=null,workHoverPhase='';
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const WORK_COLORS={thinking:'#8b5cf6',output:'#3b82f6',wait:'#f59e0b',retry:'#ef4444',read:'#06b6d4',edit:'#10b981',cmd:'#f97316',search:'#ec4899',mcp:'#6366f1',compacting:'#14b8a6',other:'#94a3b8'};
const WORK_LABELS={wait:'phaseWait',retry:'phaseRetry',thinking:'phaseThinking',output:'phaseOutput',read:'phaseRead',edit:'phaseEdit',cmd:'phaseCmd',search:'phaseSearch',mcp:'phaseMcp',compacting:'phaseCompacting',other:'phaseOther'};
const WORK_STAGE_KEYS={wait:'workStageWait',retry:'workStageRetry',thinking:'workStageThinking',generating:'workStageGenerating','tool-calling':'workStageToolCalling',read:'workStageRead',edit:'workStageEdit',cmd:'workStageCmd',search:'workStageSearch',mcp:'workStageMcp',compacting:'workStageCompacting',other:'workStageOther'};
const ERR_KEYS={'stream-timeout':'errStreamTimeout','conn-closed':'errConnClosed',canceled:'errCanceled','deadline-exceeded':'errDeadline','rate-limit':'errRateLimit','http-error':'errHttp','context-limit':'errContextLimit',network:'errNetwork','api-error':'errApi'};
function formatErrText(kind,detail){
  const key=ERR_KEYS[kind]||'errApi';
  const det=detail||(kind==='stream-timeout'?'10m':kind==='conn-closed'?'tcp':kind==='rate-limit'?'429':'5xx');
  return t(key,{detail:det});
}
const shortSec=v=>typeof v==='number'&&Number.isFinite(v)?(v<60?`${v.toFixed(1)}${language.language==='en'?'s':'秒'}`:language.elapsed(v)):'—';
const CTX_COLORS={chat:'#3b82f6',tools:'#f59e0b',system:'#8b5cf6',subagents:'#10b981',skills:'#ec4899',plugins:'#06b6d4',mcp:'#f97316',other:'#94a3b8'};
const CTX_LABELS={chat:'ctxChat',tools:'ctxTools',system:'ctxSystem',subagents:'ctxSubagents',skills:'ctxSkills',plugins:'ctxPlugins',mcp:'ctxMcp',other:'ctxOther'};
const host = window.sidecar;
if (!host) document.body.classList.add('standalone');
const preferenceRequest=async(input)=>{
  const transport=host?.fetch?host.fetch.bind(host):fetch;
  const response=await transport('/api/preferences',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{cache:'no-store'});
  if(!response.ok)throw new Error('Preferences unavailable');return response.json();
};
const connectPreferences=()=>language.connectPreferences({read:()=>preferenceRequest(),write:preferenceRequest,
  cache:value=>localSet('ag-pulse-language',value),changed:()=>{localize();render();updateCountdowns();}});
let preferences=connectPreferences();

function showCard(name,animate=false) {
  if(!['speed','cache','context'].includes(name))return;
  const changed=selectedCard!==name;selectedCard=name;
  cardMotion?.cancel();cardMotion=null;
  for (const chip of chips){const selected=chip.dataset.card===name;chip.setAttribute('aria-selected',String(selected));chip.tabIndex=selected?0:-1;}
  for (const nameKey of ['speed','cache','context']) $(`${nameKey}-card`).hidden = name !== nameKey;
  if(changed&&animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)cardMotion=$(`${name}-card`).animate([{opacity:.5,transform:'translateY(5px) scale(.985)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:200,easing:'cubic-bezier(.16,1,.3,1)'});
}
for (const chip of chips) {
  chip.addEventListener('click', event => showCard(chip.dataset.card,event.detail>0));
  chip.addEventListener('keydown',event=>{
    const current=chips.indexOf(chip);let next;
    if(event.key==='ArrowRight')next=(current+1)%chips.length;else if(event.key==='ArrowLeft')next=(current+chips.length-1)%chips.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=chips.length-1;else return;
    event.preventDefault();showCard(chips[next].dataset.card);chips[next].focus();
  });
}
function localize(){
  document.documentElement.lang=language.language;
  for(const e of document.querySelectorAll('[data-i18n]'))e.textContent=t(e.dataset.i18n);
  for(const e of document.querySelectorAll('[data-i18n-aria]'))e.setAttribute('aria-label',t(e.dataset.i18nAria));
  for(const e of document.querySelectorAll('[data-i18n-aria][title]'))e.title=t(e.dataset.i18nAria);
  $('language-toggle').textContent=language.language==='en'?'EN':'中';$('language-toggle').title=t('switchLanguage')+(preferences.error?' ('+t('languageSaveFailed')+')':'');$('language-toggle').dataset.saveFailed=String(preferences.error);
  const zh=language.language==='zh-CN';
  if($('usage-today-label')){$('usage-today-label').textContent=zh?'今日用量':'Today';$('usage-month-label').textContent=zh?'本月用量':'This month';$('usage-open-label').textContent=zh?'查看用量统计':'View token usage';}
  if($('est-open-label'))$('est-open-label').textContent=t('estOpen');
}

function chooseGroup(groups, speed) {
  if (selectedGroup && groups.some(g => g.id === selectedGroup)) return groups.find(g => g.id === selectedGroup);
  const model = String(speed?.model || '').toLowerCase();
  return groups.find(g => /gemini/.test(model) ? /gemini/i.test(g.id) : /claude|gpt/.test(model) ? /3p|claude|gpt/i.test(g.id) : false) || groups[0] || null;
}
function groupLabel(value) {
  return /gemini/i.test(value.name) ? 'Gemini' : /claude|gpt/i.test(value.name) ? 'Claude / GPT' : value.name;
}

function renderQuota(window, prefix) {
  const bucket = group?.windows?.[window];
  const remaining = bucket?.remaining;
  $(`${prefix}-balance`).textContent = percent(remaining);
  const fill = $(`${prefix}-fill`), track = $(`${prefix}-track`);
  fill.style.width = typeof remaining === 'number' ? `${remaining * 100}%` : '0%';
  fill.style.background = remaining !== null && remaining < .05 ? 'var(--pulse-danger)' : remaining !== null && remaining < .2 ? 'var(--pulse-warning)' : '';
  if (typeof remaining === 'number') { track.setAttribute('aria-valuenow', String(remaining * 100)); track.setAttribute('aria-valuemin','0'); track.setAttribute('aria-valuemax','100'); }
  else track.removeAttribute('aria-valuenow');
  $(`${prefix}-reset`).textContent = language.resetDate(bucket?.resetAt);
  const estGroup = (snapshot?.quotaEstimate?.groups || []).find(g => g.id === group?.id);
  const estW = estGroup?.windows?.[window];
  const usdRow = $(`${prefix}-est-usd-row`), tokRow = $(`${prefix}-est-tok-row`);
  if (usdRow && tokRow) {
    if (estW?.available && estW.calibrated) {
      usdRow.hidden = estW.totalQuotaUsd == null;
      if (estW.totalQuotaUsd != null) $(`${prefix}-est-usd`).textContent = `~${fmtUsd(estW.remainingQuotaUsd)} / ~${fmtUsd(estW.totalQuotaUsd)}`;
      tokRow.hidden = false;
      const tok = estW.estimatedRemainingTokens, totTok = estW.estimatedTotalTokens;
      const tokEl = $(`${prefix}-est-tok`);
      tokEl.textContent = tok == null ? '—' : tok === 0 ? (totTok != null ? `0 / ~${compact(totTok)}` : '0 tok') : (totTok != null ? `~${compact(tok)} / ~${compact(totTok)}` : `~${compact(tok)} tok`);
      tokEl.title = tok != null ? `${count(tok)}${totTok != null ? ' / ' + count(totTok) : ''} tok${estW.calibrationSource === 'prior-window' ? ' (' + t('estPrior') + ')' : ''}` : '';
    } else if (estW?.available) {
      usdRow.hidden = true;
      tokRow.hidden = false;
      $(`${prefix}-est-tok`).textContent = t(estW.recalibratedAt ? 'estWaitingRecal' : 'estWaiting');
    } else {
      usdRow.hidden = true;
      tokRow.hidden = true;
    }
  }
  $(`${prefix}-note`).textContent = !bucket?.available ? t('noQuota') : bucket.disabled ? t('disabledQuota') : remaining === null ? t('noFraction') : '';
}

function syncTtftState(speed) {
  const now = Date.now();
  const cid = host?.conversationId || speed?.conversationId || '';
  if (ttftState.convo !== cid) {
    if (ttftState.convo) rememberTtft(ttftState);
    ttftState = cid && ttftStates.has(cid) ? { ...ttftStates.get(cid) } : blankTtft(cid);
    if (ttftState.phase === 'hold' && now >= ttftState.holdUntilMs) {
      ttftState.phase = 'idle'; ttftState.holdValue = null; ttftState.holdUntilMs = 0;
    }
  }
  if (!speed) { rememberTtft(ttftState); return; }
  const lt = speed.liveTiming, ls = speed.liveStream;
  const reqs = typeof speed.requests === 'number' ? speed.requests : 0;
  const provisional = Boolean(speed.speedRefreshing || speed.restoredFromHistory);
  if (lt?.isRunning && lt?.waitingFirstToken) {
    const parsed = lt.firstTokenWaitStartedAt ? Date.parse(lt.firstTokenWaitStartedAt) - serverOffset : NaN;
    const key = lt.waitingRequestKey || '';
    if (ttftState.phase !== 'waiting' || (key && ttftState.waitKey && ttftState.waitKey !== 'optimistic' && key !== ttftState.waitKey)) {
      ttftState.phase = 'waiting';
      ttftState.waitKey = key;
      ttftState.waitStartMs = Number.isFinite(parsed) ? Math.min(now, parsed) : now;
      ttftState.holdValue = null;
      ttftState.holdUntilMs = 0;
      ttftState.baseReqs = reqs;
    } else {
      if (key) ttftState.waitKey = key;
      if (Number.isFinite(parsed) && parsed < ttftState.waitStartMs) ttftState.waitStartMs = parsed;
    }
    rememberTtft(ttftState);
    return;
  }
  const stepIdx = ls?.hasFirstToken ? (ls.stepIndex ?? -1) : -1;
  const streamTtft = typeof ls?.firstTokenSeconds === 'number' && Number.isFinite(ls.firstTokenSeconds) && ls.firstTokenSeconds >= 0 ? ls.firstTokenSeconds : null;
  const latestTtft = typeof speed.latestTtftSeconds === 'number' && Number.isFinite(speed.latestTtftSeconds) && speed.latestTtftSeconds >= 0 ? speed.latestTtftSeconds : null;
  if (ttftState.baseReqs < 0 && ttftState.phase !== 'waiting') {
    ttftState.baseReqs = reqs;
    ttftState.lastSeenStepIdx = stepIdx;
    const streamStartedMs = ls?.startedAt ? Date.parse(ls.startedAt) - serverOffset : NaN;
    if (lt?.isRunning && ls?.hasFirstToken && streamTtft !== null && Number.isFinite(streamStartedMs) && now >= streamStartedMs && now - streamStartedMs < TTFT_HOLD_MS) {
      ttftState.phase = 'hold';
      ttftState.holdValue = streamTtft;
      ttftState.holdUntilMs = streamStartedMs + TTFT_HOLD_MS;
    }
    rememberTtft(ttftState);
    return;
  }
  if (ttftState.phase === 'waiting') {
    if (ls?.hasFirstToken || reqs > ttftState.baseReqs) {
      const elapsedSec = Math.max(0.01, (now - ttftState.waitStartMs) / 1000);
      ttftState.phase = 'hold';
      ttftState.holdValue = streamTtft ?? (reqs > ttftState.baseReqs ? latestTtft : null) ?? elapsedSec;
      ttftState.holdUntilMs = now + TTFT_HOLD_MS;
      if (stepIdx >= 0) ttftState.lastSeenStepIdx = stepIdx;
      ttftState.baseReqs = reqs;
      rememberTtft(ttftState);
      return;
    }
    if (!lt?.isRunning && !provisional) {
      ttftState.phase = 'idle';
      ttftState.waitKey = '';
      ttftState.baseReqs = reqs;
    }
    rememberTtft(ttftState);
    return;
  }
  if (ttftState.phase === 'hold') {
    if (reqs > ttftState.baseReqs) {
      ttftState.baseReqs = reqs;
      if (latestTtft !== null) ttftState.holdValue = latestTtft;
    } else if (streamTtft !== null && stepIdx === ttftState.lastSeenStepIdx) {
      ttftState.holdValue = streamTtft;
    }
    if (stepIdx >= 0) ttftState.lastSeenStepIdx = stepIdx;
    if (now >= ttftState.holdUntilMs) {
      ttftState.phase = 'idle';
      ttftState.holdValue = null;
      ttftState.holdUntilMs = 0;
    }
    rememberTtft(ttftState);
    return;
  }
  if (lt?.isRunning && ls?.hasFirstToken && stepIdx >= 0 && stepIdx !== ttftState.lastSeenStepIdx && streamTtft !== null) {
    ttftState.phase = 'hold';
    ttftState.holdValue = streamTtft;
    ttftState.holdUntilMs = now + TTFT_HOLD_MS;
    ttftState.lastSeenStepIdx = stepIdx;
    ttftState.baseReqs = reqs;
    rememberTtft(ttftState);
    return;
  }
  if (reqs > ttftState.baseReqs) {
    ttftState.baseReqs = reqs;
    if (stepIdx >= 0) ttftState.lastSeenStepIdx = stepIdx;
    if (latestTtft !== null) {
      ttftState.phase = 'hold';
      ttftState.holdValue = latestTtft;
      ttftState.holdUntilMs = now + TTFT_HOLD_MS;
    }
  }
  rememberTtft(ttftState);
}

const effectiveStreamAvgTps = speed => typeof speed?.outputTps === 'number' && Number.isFinite(speed.outputTps) ? speed.outputTps : (typeof speed?.tps === 'number' && Number.isFinite(speed.tps) ? speed.tps : null);
const effectiveAvgTps = speed => effectiveStreamAvgTps(speed) ?? (typeof speed?.workingTps === 'number' && Number.isFinite(speed.workingTps) ? speed.workingTps : null);
const effectiveLatestTps = speed => typeof speed?.latestOutputTps === 'number' && Number.isFinite(speed.latestOutputTps) ? speed.latestOutputTps : (typeof speed?.latestTps === 'number' && Number.isFinite(speed.latestTps) ? speed.latestTps : (typeof speed?.latestWorkingTps === 'number' && Number.isFinite(speed.latestWorkingTps) ? speed.latestWorkingTps : null));
const isModelGenerating = speed => Boolean(speed?.liveTiming?.isRunning && (speed?.liveStream || (speed?.liveTiming?.activeModelStartedAt && !speed?.liveTiming?.activeToolStartedAt)));

function resolveSpeedModelView(speed) {
  const list = Array.isArray(speed?.modelTps) ? speed.modelTps : [];
  const activeItem = list.find(m => m.active) || list[0] || null;
  const selectedItem = (selectedModelKey && list.find(m => m.key === selectedModelKey)) || activeItem;
  if (selectedModelKey && (!selectedItem || selectedItem.key !== selectedModelKey)) selectedModelKey = null;
  const isViewingActive = !selectedItem || !activeItem || selectedItem.key === activeItem.key;
  return { list, activeItem, item: selectedItem, isViewingActive };
}
function displayedTpsPoints(speed) {
  const view = resolveSpeedModelView(speed);
  if (view.isViewingActive || !view.item) return tpsSeries;
  const useStreamHist = Boolean(view.item.tpsHistory?.length);
  const src = useStreamHist ? view.item.tpsHistory : (view.item.workingHistory || []);
  const allowZero = !useStreamHist && Boolean(src.length);
  const hist = src.map(p => p?.tps).filter(n => typeof n === 'number' && Number.isFinite(n) && (allowZero ? n >= 0 : n > 0));
  if (hist.length) return hist.slice(-24);
  const fallback = effectiveLatestTps(view.item) ?? effectiveAvgTps(view.item);
  return fallback !== null ? [fallback] : [];
}
function animateSpeedModelSwap() {
  if (reducedMotion.matches) return;
  for (const id of ['strip-tps', 'model-time', 'tool-time', 'ttft', 'tps-last-avg']) {
    const el = $(id);
    el?.animate?.([{ opacity: 0.25, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0px)' }], { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}
function renderSpeedModels(speed) {
  const bar = $('speed-model-bar'), nameEl = $('speed-model-name'), idEl = $('speed-model-id');
  const wrap = $('speed-models'), listEl = $('speed-models-list'), cntEl = $('speed-models-count');
  const view = resolveSpeedModelView(speed);
  const dispName = view.item?.model || speed?.model || '';
  const dispId = view.item?.modelId || speed?.modelId || '';
  if (bar && nameEl && idEl) {
    const hasAny = Boolean(dispName || dispId);
    bar.hidden = !hasAny;
    if (hasAny) {
      nameEl.textContent = dispName || dispId; nameEl.title = nameEl.textContent;
      idEl.textContent = dispId || ''; idEl.title = dispId || '';
    }
  }
  const nextModelKey = view.item?.key || (dispName || dispId ? `${dispName}|${dispId}` : null);
  if (lastRenderedModelKey && nextModelKey && lastRenderedModelKey !== nextModelKey) animateSpeedModelSwap();
  lastRenderedModelKey = nextModelKey;
  if (!wrap || !listEl) return;
  if (view.list.length < 2) {
    wrap.hidden = true;
    if (listEl.dataset.sig) { delete listEl.dataset.sig; listEl.replaceChildren(); }
    return;
  }
  wrap.hidden = false;
  if (cntEl) cntEl.textContent = String(view.list.length);
  const selKey = view.item?.key || '';
  const sig = view.list.map(m => `${m.key}:${m.active ? 1 : 0}:${m.requests}:${rate(effectiveAvgTps(m))}:${m.key === selKey ? 1 : 0}`).join('|') + '|' + language.language;
  if (listEl.dataset.sig === sig && listEl.childElementCount === view.list.length) return;
  listEl.dataset.sig = sig;
  listEl.replaceChildren(...view.list.map(m => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'speed-model-row'; btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(m.key === selKey));
    const left = document.createElement('span'); left.className = 'speed-model-row-l';
    const title = document.createElement('span'); title.className = 'speed-model-row-title';
    const nm = document.createElement('span'); nm.textContent = m.model || m.modelId || '—'; nm.title = nm.textContent;
    title.append(nm);
    if (m.active) { const tag = document.createElement('span'); tag.className = 'speed-model-now'; tag.textContent = t('tpsCurrent'); title.append(tag); }
    left.append(title);
    if (m.modelId && m.modelId !== m.model) { const mid = document.createElement('code'); mid.className = 'speed-model-row-id'; mid.textContent = m.modelId; mid.title = m.modelId; left.append(mid); }
    const right = document.createElement('span'); right.className = 'speed-model-row-r';
    const avgM = effectiveAvgTps(m);
    const tpsEl = document.createElement('strong'); tpsEl.className = 'speed-model-row-tps'; tpsEl.textContent = avgM !== null ? `${rate(avgM)} tok/s` : '—';
    const reqEl = document.createElement('span'); reqEl.className = 'speed-model-row-req'; reqEl.textContent = t('tpsModelReqs', { n: m.requests });
    right.append(tpsEl, reqEl);
    btn.append(left, right);
    btn.addEventListener('click', () => {
      if ((selectedModelKey || view.activeItem?.key) === m.key) return;
      selectedModelKey = m.active ? null : m.key;
      tpsChartHoverIdx = null;
      renderSpeedModels(snapshot?.speed);
      renderLiveTpsReadouts();
      renderTpsChart();
      updateLiveTiming();
    });
    return btn;
  }));
}

function liveWorkingMetrics(speed, now = Date.now()) {
  const baseTokens = typeof speed?.activeModelOutputTokens === 'number' && Number.isFinite(speed.activeModelOutputTokens)
    ? speed.activeModelOutputTokens
    : (typeof speed?.counts?.output === 'number' ? speed.counts.output : 0);
  const lt = speed?.liveTiming, ls = speed?.liveStream;
  const running = Boolean(lt?.isRunning);
  const liveBytes = running && typeof ls?.bytes === 'number' && Number.isFinite(ls.bytes) && ls.bytes > 0 ? ls.bytes : 0;
  const estLiveTokens = liveBytes > 0 ? Math.round(liveBytes / 3.7) : 0;
  const hasModelBase = typeof speed?.activeModelWorkingSeconds === 'number' && Number.isFinite(speed.activeModelWorkingSeconds);
  const hasBaseWorking = hasModelBase ? speed.activeModelWorkingSeconds > 0 : (typeof speed?.workingSeconds === 'number' && Number.isFinite(speed.workingSeconds) && speed.workingSeconds > 0);
  const baseSec = hasModelBase ? speed.activeModelWorkingSeconds : (hasBaseWorking ? speed.workingSeconds : 0);
  let sinceMs = lt?.liveWorkingSince ? Date.parse(lt.liveWorkingSince) - serverOffset : NaN;
  if (!Number.isFinite(sinceMs) && ttftState.phase === 'waiting' && ttftState.waitStartMs > 0) sinceMs = ttftState.waitStartMs;
  if (!Number.isFinite(sinceMs) && running) {
    const fallbackStart = lt.activeToolStartedAt || lt.activeModelStartedAt;
    if (fallbackStart) sinceMs = Date.parse(fallbackStart) - serverOffset;
  }
  const settledEndMs = lt?.lastSettledEndAt ? Date.parse(lt.lastSettledEndAt) - serverOffset : 0;
  if (Number.isFinite(sinceMs) && Number.isFinite(settledEndMs) && settledEndMs > sinceMs) sinceMs = settledEndMs;
  const extraSec = (running || ttftState.phase === 'waiting') && Number.isFinite(sinceMs) ? Math.max(0, (now - sinceMs) / 1000) : 0;
  const missingHistoricalBase = baseTokens > 0 && !hasBaseWorking;
  const totalSec = baseSec + extraSec;
  const totalTok = baseTokens + estLiveTokens;
  const avgTps = missingHistoricalBase
    ? null
    : (totalSec > 0 && totalTok > 0 && (hasBaseWorking || totalSec >= 0.5)
      ? totalTok / totalSec
      : (totalSec >= 5 && totalTok === 0 && (speed?.liveActivity?.retryAttempts > 0 || running) ? 0 : null));
  let cycleTps = null;
  if (running && ls?.hasFirstToken) {
    const cycStart = lt.firstTokenWaitStartedAt ? Date.parse(lt.firstTokenWaitStartedAt) - serverOffset : (ls.startedAt ? Date.parse(ls.startedAt) - serverOffset : NaN);
    const cycSec = Number.isFinite(cycStart) ? Math.max(0.5, (now - cycStart) / 1000) : 0;
    if (estLiveTokens > 0 && cycSec >= 1) cycleTps = estLiveTokens / cycSec;
  }
  return { avgTps, cycleTps, totalSec, totalTok, extraSec, estLiveTokens };
}

function renderLiveTpsReadouts(now = Date.now()) {
  if (!snapshot) return;
  const speed = snapshot.speed;
  const avg = effectiveAvgTps(speed), latest = effectiveLatestTps(speed);
  const generating = Boolean(speed && isModelGenerating(speed));
  const liveDecode = generating && typeof streamState.liveDecodeTps === 'number' && Number.isFinite(streamState.liveDecodeTps) ? streamState.liveDecodeTps : null;
  const liveCycle = generating && typeof streamState.liveTps === 'number' && Number.isFinite(streamState.liveTps) ? streamState.liveTps : null;
  const activeLive = liveDecode ?? liveCycle ?? (generating && speed?.liveStream?.hasFirstToken ? liveWorkingMetrics(speed, now).cycleTps : null);
  const liveSession = avg;
  const sessionVal = liveSession ?? latest ?? activeLive;
  if ($('strip-tps')) $('strip-tps').textContent = rate(sessionVal);
  const view = resolveSpeedModelView(speed);
  const cardAvg = view.isViewingActive ? liveSession : effectiveAvgTps(view.item);
  const cardLatest = view.isViewingActive ? (activeLive !== null ? activeLive : latest) : effectiveLatestTps(view.item);
  const cardRateStatus = view.item?.latestRateStatus ?? speed?.latestRateStatus;
  const lastTpsStr = typeof cardLatest === 'number' ? rate(cardLatest) : cardRateStatus === 'unreliable' ? t('timingUnreliable') : cardRateStatus === 'legacy' ? t('ratePending') : rate(cardLatest);
  const avgTpsStr = cardRateStatus === 'legacy' && cardAvg === null ? t('ratePending') : rate(cardAvg);
  if ($('tps-last-avg')) $('tps-last-avg').textContent = `${lastTpsStr} / ${avgTpsStr}`;
}

function renderWorkBreakdown(now = Date.now()) {
  const secEl = $('work-section'), stageEl = $('work-stage'), decodeEl = $('work-decode-tag'), track = $('work-track'), rowsEl = $('work-rows');
  if (!secEl || !stageEl) return;
  const speed = snapshot?.speed, lt = speed?.liveTiming, act = speed?.liveActivity;
  const running = Boolean(lt?.isRunning), waitingOptimistic = ttftState.phase === 'waiting';
  const liveStage = act?.stage || (running ? (speed?.liveStream?.hasFirstToken ? 'generating' : lt?.activeToolStartedAt ? 'other' : 'wait') : waitingOptimistic ? 'wait' : '');
  if (liveStage) {
    let stageStartMs = act?.startedAt ? Date.parse(act.startedAt) - serverOffset : NaN;
    if (!Number.isFinite(stageStartMs) && waitingOptimistic && ttftState.waitStartMs > 0) stageStartMs = ttftState.waitStartMs;
    if (!Number.isFinite(stageStartMs) && running) {
      const fallback = lt?.activeToolStartedAt || lt?.activeModelStartedAt;
      if (fallback) stageStartMs = Date.parse(fallback) - serverOffset;
    }
    const elapsedSec = Number.isFinite(stageStartMs) ? Math.max(0, (now - stageStartMs) / 1000) : null;
    const durTxt = elapsedSec !== null ? ` (${shortSec(elapsedSec)})` : '';
    let stageText = '';
    if (liveStage === 'retry') {
      const reason = formatErrText(act?.errKind, act?.errDetail);
      const n = act?.retryAttempts || 1;
      const base = act?.subStage === 'compacting' ? t('workStageCompactRetry', { n }) : t('workStageRetry', { n });
      const extraTool = act?.tool && act.tool !== '/compact' ? ` · ${act.tool}` : '';
      stageText = `${base}: ${reason}${extraTool}${durTxt}`;
    } else {
      const baseLbl = t(WORK_STAGE_KEYS[liveStage] || 'workStageOther');
      const toolPart = act?.tool && act.tool !== '/compact' && liveStage !== 'compacting' ? ` · ${act.tool}` : '';
      const cntTxt = (act?.activeToolCount || 0) > 1 ? ` ×${act.activeToolCount}` : '';
      stageText = `${baseLbl}${toolPart}${cntTxt}${durTxt}`;
    }
    if (secEl.getAttribute('data-stage') !== liveStage) secEl.setAttribute('data-stage', liveStage);
    if (stageEl.dataset.i18n) delete stageEl.dataset.i18n;
    if (stageEl.textContent !== stageText) stageEl.textContent = stageText;
  } else {
    if (secEl.getAttribute('data-stage') !== '') secEl.setAttribute('data-stage', '');
    if (stageEl.dataset.i18n !== 'workDetails') stageEl.dataset.i18n = 'workDetails';
    const defTxt = t('workDetails');
    if (stageEl.textContent !== defTxt) stageEl.textContent = defTxt;
  }
  const traceBox = $('work-trace-box'), prevFailEl = $('work-prev-fail'), traceList = $('work-trace-list');
  const pf = speed?.previousFailure;
  const traceItems = Array.isArray(speed?.recentTrace) ? speed.recentTrace : [];
  const showTraceBox = Boolean(traceBox && (traceItems.length || pf) && (liveStage || pf || workExpanded || traceItems.some(it => it.status !== 'done')));
  if (traceBox) {
    if (traceBox.hidden !== !showTraceBox) traceBox.hidden = !showTraceBox;
    if (showTraceBox) {
      if (prevFailEl) {
        const pfTxt = pf ? t('workPrevFail', { n: pf.count || 1, reason: formatErrText(pf.kind, pf.detail) }) : '';
        if (prevFailEl.hidden !== !pfTxt) prevFailEl.hidden = !pfTxt;
        if (prevFailEl.textContent !== pfTxt) prevFailEl.textContent = pfTxt;
      }
      if (traceList) {
        const rowData = traceItems.map(it => {
          let lbl = '';
          if (it.kind === 'error') {
            const base = it.status === 'running' ? t('workStageRetry', { n: it.attempt || 1 }) : t('traceAttempt', { n: it.attempt || 1 });
            lbl = `${base}: ${formatErrText(it.errKind, it.errDetail)}${it.tool ? ` · ${it.tool}` : ''}`;
          } else if (it.kind === 'compact') {
            lbl = it.tool === '/compact' ? `${t('phaseCompacting')} (/compact)` : t('phaseCompacting');
          } else if (it.kind === 'tool') {
            const st = t(WORK_STAGE_KEYS[it.stage] || 'workStageOther');
            lbl = it.tool ? `${it.tool} · ${st}` : st;
          } else {
            const st = t(WORK_STAGE_KEYS[it.stage] || 'workStageOther');
            lbl = it.tool && it.tool !== 'tool_calls' ? `${st} · ${it.tool}` : st;
          }
          let dur = '';
          if (it.status === 'running' && it.startedAt) {
            const stMs = Date.parse(it.startedAt) - serverOffset;
            const sec = Number.isFinite(stMs) ? Math.max(0, (now - stMs) / 1000) : null;
            dur = sec !== null ? `${t('traceRunning')} ${shortSec(sec)}` : t('traceRunning');
          } else if (typeof it.durationSec === 'number' && Number.isFinite(it.durationSec)) {
            dur = it.status === 'error' ? `${t('traceError')} · ${shortSec(it.durationSec)}` : shortSec(it.durationSec);
          } else {
            dur = t(it.status === 'running' ? 'traceRunning' : it.status === 'error' ? 'traceError' : 'traceDone');
          }
          return { status: it.status || 'done', stage: it.stage || '', lbl, dur };
        });
        const sig = rowData.map(r => `${r.status}:${r.stage}:${r.lbl}:${r.dur}`).join('|') + '|' + language.language;
        if (traceList.dataset.sig !== sig) {
          traceList.dataset.sig = sig;
          traceList.replaceChildren(...rowData.map(r => {
            const row = document.createElement('div');
            row.className = 'trace-row';
            row.dataset.status = r.status;
            if (r.stage) row.dataset.stage = r.stage;
            const dt = document.createElement('i'); dt.className = 'trace-dot'; dt.setAttribute('aria-hidden', 'true');
            const lb = document.createElement('span'); lb.className = 'trace-lbl'; lb.textContent = r.lbl; lb.title = r.lbl;
            const du = document.createElement('span'); du.className = 'trace-dur'; du.textContent = r.dur;
            row.append(dt, lb, du);
            return row;
          }));
        }
      }
    }
  }
  const streamAvg = effectiveStreamAvgTps(speed);
  const decodeRef = (running && typeof streamState.liveDecodeTps === 'number' && Number.isFinite(streamState.liveDecodeTps) && streamState.liveDecodeTps > 0) ? streamState.liveDecodeTps : streamAvg;
  if (decodeEl) decodeEl.textContent = decodeRef !== null ? t('workDecodeTag', { value: rate(decodeRef) }) : (speed?.workingSeconds > 0 ? shortSec(speed.workingSeconds) : '');
  if ((!workExpanded && !workPanelAnim) || !track || !rowsEl) return;
  const lw = liveWorkingMetrics(speed, now);
  const rawPhases = Array.isArray(speed?.workBreakdown?.phases) ? speed.workBreakdown.phases : [];
  const byId = new Map(rawPhases.map(p => [p.id, { id: p.id, count: p.count || 0, seconds: p.seconds || 0, active: false }]));
  if (liveStage && lw.extraSec > 0) {
    const bucketId = liveStage === 'generating' || liveStage === 'tool-calling' ? 'output' : liveStage;
    const prev = byId.get(bucketId) || { id: bucketId, count: 1, seconds: 0, active: true };
    byId.set(bucketId, { ...prev, seconds: prev.seconds + lw.extraSec, count: Math.max(prev.count, 1), active: true });
  } else if (liveStage) {
    const bucketId = liveStage === 'generating' || liveStage === 'tool-calling' ? 'output' : liveStage;
    if (byId.has(bucketId)) byId.get(bucketId).active = true;
  }
  const phases = [...byId.values()].filter(p => p.seconds > 0 || p.count > 0).sort((a, b) => b.seconds - a.seconds);
  const totalPhaseSec = phases.reduce((s, p) => s + p.seconds, 0);
  if (!phases.length) {
    track.hidden = true;
    rowsEl.replaceChildren();
    return;
  }
  track.hidden = false;
  const barDenom = totalPhaseSec > 0 ? totalPhaseSec : 1;
  const barHtml = phases.filter(p => p.seconds > 0).map(p => {
    const w = Math.max(0.8, Math.min(100, (p.seconds / barDenom) * 100));
    const col = WORK_COLORS[p.id] || WORK_COLORS.other;
    return `<i data-phase="${p.id}" style="width:${w.toFixed(2)}%;background:${col}" title="${t(WORK_LABELS[p.id] || 'phaseOther')}: ${language.elapsed(p.seconds)}"></i>`;
  }).join('');
  if (track.dataset.sig !== barHtml) { track.dataset.sig = barHtml; track.innerHTML = barHtml; }
  const rowSig = phases.map(p => `${p.id}:${p.count}:${Math.round(p.seconds * 10)}:${p.active ? 1 : 0}`).join('|') + '|' + language.language;
  if (rowsEl.dataset.sig !== rowSig) {
    rowsEl.dataset.sig = rowSig;
    rowsEl.replaceChildren(...phases.map(p => {
      const pctVal = totalPhaseSec > 0 ? (p.seconds / totalPhaseSec) * 100 : 0;
      const pctStr = pctVal >= 10 ? `${Math.round(pctVal)}%` : pctVal >= 0.1 ? `${pctVal.toFixed(1)}%` : '<0.1%';
      const row = document.createElement('div');
      row.className = 'work-row';
      row.dataset.phase = p.id;
      if (p.active) row.dataset.active = '1';
      const sw = document.createElement('span'); sw.className = 'work-swatch'; sw.style.background = WORK_COLORS[p.id] || WORK_COLORS.other;
      const nm = document.createElement('span'); nm.className = 'work-name'; nm.textContent = t(WORK_LABELS[p.id] || 'phaseOther');
      const cn = document.createElement('span'); cn.className = 'work-cnt'; cn.textContent = p.count > 0 ? `×${p.count}` : '';
      const sc = document.createElement('span'); sc.className = 'work-sec'; sc.textContent = language.elapsed(p.seconds);
      const pc = document.createElement('span'); pc.className = 'work-pct'; pc.textContent = pctStr;
      row.append(sw, nm, cn, sc, pc);
      return row;
    }));
  }
  syncWorkHoverHighlight();
}

function syncWorkHoverHighlight() {
  const panel = $('work-panel');
  if (!panel) return;
  if (panel.getAttribute('data-hover-phase') !== workHoverPhase) {
    if (workHoverPhase) panel.setAttribute('data-hover-phase', workHoverPhase);
    else panel.removeAttribute('data-hover-phase');
  }
  for (const el of panel.querySelectorAll('#work-rows .work-row, #work-track > i')) {
    const match = Boolean(workHoverPhase && el.dataset.phase === workHoverPhase);
    if (match) { if (el.getAttribute('data-hovered') !== '1') el.setAttribute('data-hovered', '1'); }
    else if (el.hasAttribute('data-hovered')) el.removeAttribute('data-hovered');
  }
}
function setWorkHoverPhase(phase) {
  const next = phase || '';
  if (next === workHoverPhase) return;
  workHoverPhase = next;
  syncWorkHoverHighlight();
}
function setWorkPanelState(open, { immediate = false } = {}) {
  const workToggle = $('work-toggle'), workPanel = $('work-panel'), inner = $('work-panel-inner');
  if (!workToggle || !workPanel || !inner) return;
  const startH = workPanel.getBoundingClientRect().height;
  const startOp = Number.isFinite(parseFloat(getComputedStyle(workPanel).opacity)) ? parseFloat(getComputedStyle(workPanel).opacity) : (open ? 0 : 1);
  if (workPanelAnim) { workPanelAnim.cancel(); workPanelAnim = null; }
  workExpanded = Boolean(open);
  localSet('ag-pulse-work-open', workExpanded ? '1' : '0');
  workToggle.setAttribute('aria-expanded', String(workExpanded));
  workPanel.dataset.open = String(workExpanded);
  workPanel.setAttribute('aria-hidden', String(!workExpanded));
  workPanel.inert = !workExpanded;
  if (!workExpanded) setWorkHoverPhase('');
  renderWorkBreakdown();
  const fullH = inner.scrollHeight;
  const endH = workExpanded ? fullH : 0;
  if (immediate || reducedMotion.matches || !workPanel.animate || Math.abs(endH - startH) < 0.5) {
    workPanel.style.height = workExpanded ? '' : '0px';
    workPanel.style.opacity = workExpanded ? '1' : '0';
    return;
  }
  const ratio = Math.min(1, Math.abs(endH - startH) / Math.max(1, fullH));
  const dur = Math.max(110, Math.round(240 * Math.pow(ratio, 0.55)));
  workPanel.style.height = `${endH}px`;
  workPanel.style.opacity = workExpanded ? '1' : '0';
  const anim = workPanel.animate(
    [{ height: `${startH}px`, opacity: startOp }, { height: `${endH}px`, opacity: workExpanded ? 1 : 0 }],
    { duration: dur, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );
  workPanelAnim = anim;
  anim.onfinish = () => {
    if (workPanelAnim !== anim) return;
    workPanelAnim = null;
    workPanel.style.height = workExpanded ? '' : '0px';
    workPanel.style.opacity = workExpanded ? '1' : '0';
  };
  anim.oncancel = () => { if (workPanelAnim === anim) workPanelAnim = null; };
}

function updateLiveTiming() {
  const now = Date.now();
  let expiredHold = false;
  if (ttftState.phase === 'hold' && now >= ttftState.holdUntilMs) {
    ttftState.phase = 'idle';
    ttftState.holdValue = null;
    ttftState.holdUntilMs = 0;
    expiredHold = true;
    rememberTtft(ttftState);
  }
  const speed = snapshot?.speed, lt = speed?.liveTiming, running = Boolean(lt?.isRunning);
  const calc = (base, startedAt) => {
    const startMs = startedAt ? Date.parse(startedAt) : NaN;
    const active = Number.isFinite(startMs);
    const extra = active ? Math.max(0, (now + serverOffset - startMs) / 1000) : 0;
    const total = typeof base === 'number' && Number.isFinite(base) ? base + extra : (active ? extra : null);
    return { total, active };
  };
  const m = calc(speed?.modelSeconds, running ? lt?.activeModelStartedAt : null);
  const tl = calc(speed?.toolSeconds, running ? lt?.activeToolStartedAt : null);
  const view = resolveSpeedModelView(speed);
  const waitingTtft = view.isViewingActive && ttftState.phase === 'waiting';
  const holdingTtft = view.isViewingActive && ttftState.phase === 'hold' && now < ttftState.holdUntilMs && typeof ttftState.holdValue === 'number' && Number.isFinite(ttftState.holdValue);
  const liveWaitSec = waitingTtft ? Math.max(0, (now - ttftState.waitStartMs) / 1000) : null;
  const ttftCell = $('ttft-cell'), ttftLbl = $('ttft-label');
  const ttftKey = (waitingTtft || holdingTtft) ? 'firstToken' : 'ttft';
  if (ttftLbl) {
    if (ttftLbl.dataset.i18n !== ttftKey) ttftLbl.dataset.i18n = ttftKey;
    ttftLbl.textContent = t(ttftKey);
  }
  ttftCell?.classList.toggle('ttft-waiting', waitingTtft);
  ttftCell?.classList.toggle('ttft-landed', holdingTtft);
  const cardTtftSec = view.item ? view.item.ttftSeconds : speed?.ttftSeconds;
  if ($('ttft')) $('ttft').textContent = language.elapsed(waitingTtft ? liveWaitSec : holdingTtft ? ttftState.holdValue : cardTtftSec);
  $('model-time').textContent = language.elapsed(m.total);
  $('tool-time').textContent = language.elapsed(tl.total);
  $('model-time-cell')?.classList.toggle('live-active', m.active);
  $('tool-time-cell')?.classList.toggle('live-active', tl.active);
  if (running || waitingTtft || expiredHold) renderLiveTpsReadouts(now);
  renderWorkBreakdown(now);
  if (expiredHold) renderTpsChart();
}

function seedTpsSeries(speed) {
  if (!speed) {
    if (tpsSeries.length || tpsSeriesConvo) {
      tpsSeries = []; tpsSeriesConvo = null; tpsChartHoverIdx = null;
      streamState = { stepIdx: -1, samples: [], startedAtMs: 0, lastBytes: 0, lastByteAt: 0, lastPlotAt: 0, liveTps: null, liveDecodeTps: null, lastCompletedReqs: -1, lastHistSig: '' };
    }
    return;
  }
  const cid = speed.conversationId || '';
  const actKey = speed.activeModelKey || null;
  const useStreamHist = Boolean(speed.tpsHistory?.length);
  const histSrc = useStreamHist ? speed.tpsHistory : (speed.workingHistory || []);
  const allowZero = !useStreamHist && Boolean(histSrc.length);
  const hist = histSrc.map(p => p?.tps).filter(n => typeof n === 'number' && Number.isFinite(n) && (allowZero ? n >= 0 : n > 0));
  const histSig = hist.join(',');
  const init = effectiveLatestTps(speed) ?? effectiveAvgTps(speed);
  if (tpsSeriesConvo !== cid || streamState.activeModelKey !== actKey) {
    if (tpsSeriesConvo !== cid) { selectedModelKey = null; lastRenderedModelKey = null; }
    tpsSeriesConvo = cid;
    streamState = { activeModelKey: actKey, stepIdx: -1, samples: [], startedAtMs: 0, lastBytes: 0, lastByteAt: 0, lastPlotAt: 0, liveTps: null, liveDecodeTps: null, lastCompletedReqs: typeof speed.requests === 'number' ? speed.requests : 0, lastHistSig: histSig };
    if (hist.length) tpsSeries = hist.slice(-24);
    else tpsSeries = init !== null ? [init] : [];
  } else if (hist.length && histSig !== streamState.lastHistSig && !isModelGenerating(speed)) {
    streamState.lastHistSig = histSig;
    tpsSeries = hist.slice(-24);
  } else if (!hist.length && init === null && !isModelGenerating(speed)) {
    tpsSeries = []; tpsChartHoverIdx = null;
  } else if (!tpsSeries.length && init !== null) {
    tpsSeries = [init];
  }
}
function syncCompletedTpsSample(speed) {
  if (!speed) { seedTpsSeries(null); return; }
  seedTpsSeries(speed);
  const reqs = typeof speed.requests === 'number' ? speed.requests : 0;
  if (streamState.lastCompletedReqs < 0) { streamState.lastCompletedReqs = reqs; return; }
  if (reqs > streamState.lastCompletedReqs) {
    streamState.lastCompletedReqs = reqs;
    streamState.liveTps = null;
    streamState.liveDecodeTps = null;
    streamState.stepIdx = -1;
    streamState.samples = [];
    const useStreamHist = Boolean(speed.tpsHistory?.length);
    const histSrc = useStreamHist ? speed.tpsHistory : (speed.workingHistory || []);
    const allowZero = !useStreamHist && Boolean(histSrc.length);
    const hist = histSrc.map(p => p?.tps).filter(n => typeof n === 'number' && Number.isFinite(n) && (allowZero ? n >= 0 : n > 0));
    if (hist.length) {
      streamState.lastHistSig = hist.join(',');
      tpsSeries = hist.slice(-24);
    } else {
      const val = effectiveLatestTps(speed);
      if (val !== null) { tpsSeries.push(Math.round(val * 10) / 10); if (tpsSeries.length > 40) tpsSeries.shift(); }
    }
  }
}
function sampleLiveStreamingTps() {
  const speed = snapshot?.speed;
  const ls = speed?.liveStream;
  if (!speed || !isModelGenerating(speed) || !ls) {
    streamState.liveTps = null;
    streamState.liveDecodeTps = null;
    streamState.stepIdx = -1;
    streamState.samples = [];
    return;
  }
  const now = Date.now();
  const lw = liveWorkingMetrics(speed, now);
  if (lw.cycleTps !== null) streamState.liveTps = lw.cycleTps;
  const stepIdx = ls.stepIndex ?? (speed.steps || 0);
  const bytes = typeof ls.bytes === 'number' && Number.isFinite(ls.bytes) && ls.bytes >= 0 ? ls.bytes : 0;
  if (streamState.stepIdx !== stepIdx) {
    const startMs = ls.startedAt ? Date.parse(ls.startedAt) - serverOffset : NaN;
    const effectiveStart = Number.isFinite(startMs) && startMs <= now ? startMs : now;
    streamState.stepIdx = stepIdx;
    streamState.startedAtMs = effectiveStart;
    streamState.lastBytes = bytes;
    streamState.lastByteAt = now;
    streamState.lastPlotAt = 0;
    streamState.liveDecodeTps = null;
    streamState.samples = bytes > 0 && now - effectiveStart >= 1000
      ? [{ at: effectiveStart, bytes: 0 }, { at: now, bytes }]
      : [{ at: now, bytes }];
    if (bytes > 0 && now - effectiveStart >= 1000) {
      const raw = (bytes / 3.7) / ((now - effectiveStart) / 1000);
      const decRef = effectiveStreamAvgTps(speed);
      const cap = decRef && decRef > 0 ? Math.max(600, decRef * 5) : 1200;
      streamState.liveDecodeTps = Math.min(raw, cap);
      streamState.liveTps = streamState.liveDecodeTps ?? lw.cycleTps;
      streamState.lastPlotAt = now;
      if (streamState.liveTps !== null) {
        tpsSeries.push(Math.round(streamState.liveTps * 10) / 10); if (tpsSeries.length > 40) tpsSeries.shift();
      }
    }
    return;
  }
  if (bytes > streamState.lastBytes) {
    streamState.samples.push({ at: now, bytes });
    streamState.lastBytes = bytes;
    streamState.lastByteAt = now;
    const winMs = Math.max(3000, sampleIntervalMs * 3);
    while (streamState.samples.length > 2 && now - streamState.samples[1].at > winMs * 2) streamState.samples.shift();
    const minSpanMs = Math.max(1000, sampleIntervalMs);
    let ref = streamState.samples[0];
    for (let i = streamState.samples.length - 2; i >= 0; i--) {
      if (now - streamState.samples[i].at >= minSpanMs) { ref = streamState.samples[i]; break; }
    }
    const spanSec = (now - ref.at) / 1000;
    const dBytes = bytes - ref.bytes;
    if (spanSec >= 0.5 && dBytes > 0) {
      const winTps = (dBytes / 3.7) / spanSec;
      const decRef = effectiveStreamAvgTps(speed);
      const cap = decRef && decRef > 0 ? Math.max(600, decRef * 5) : 1200;
      const bounded = spanSec < 2.5 ? Math.min(winTps, cap) : winTps;
      streamState.liveDecodeTps = streamState.liveDecodeTps !== null ? streamState.liveDecodeTps * 0.4 + bounded * 0.6 : bounded;
      streamState.liveTps = streamState.liveDecodeTps ?? lw.cycleTps;
      if (now - streamState.lastPlotAt >= Math.max(350, sampleIntervalMs * 0.8)) {
        streamState.lastPlotAt = now;
        if (streamState.liveTps !== null) {
          tpsSeries.push(Math.round(streamState.liveTps * 10) / 10); if (tpsSeries.length > 40) tpsSeries.shift();
        }
      }
    }
    return;
  }
  if (streamState.liveDecodeTps !== null && now - streamState.lastByteAt >= 4000) {
    streamState.liveDecodeTps = null;
    streamState.liveTps = lw.cycleTps;
  }
}
function renderTpsChart() {
  const svgEl = $('tps-chart-svg'), emptyEl = $('tps-chart-empty'), hoverEl = $('tps-chart-hover');
  if (!svgEl || !emptyEl) return;
  const speed = snapshot?.speed;
  const view = resolveSpeedModelView(speed);
  const avg = view.isViewingActive ? effectiveAvgTps(speed) : effectiveAvgTps(view.item);
  const pts = displayedTpsPoints(speed);
  const holdActive = view.isViewingActive && ttftState.phase === 'hold' && Date.now() < ttftState.holdUntilMs && typeof ttftState.holdValue === 'number' && Number.isFinite(ttftState.holdValue);
  const holdBadge = holdActive ? t('ttftLiveBadge', { value: language.elapsed(ttftState.holdValue) }) : '';
  if (!pts.length) {
    emptyEl.hidden = false;
    svgEl.innerHTML = '';
    $('tps-chart-peak').textContent = '—';
    $('tps-chart-avg-label').textContent = avg !== null ? `${t('tpsAvg')} ${rate(avg)}` : '—';
    if (hoverEl) {
      hoverEl.textContent = holdBadge;
      if (holdActive) hoverEl.dataset.ttft = '1'; else delete hoverEl.dataset.ttft;
    }
    return;
  }
  emptyEl.hidden = true;
  const W = 288, H = 84, padT = 8, padB = 8, padL = 2, padR = 4;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const allVals = avg !== null ? [...pts, avg] : pts;
  const maxV = Math.max(10, Math.ceil(Math.max(...allVals, 1) * 1.18 / 5) * 5);
  const xAt = i => pts.length === 1 ? padL + plotW : padL + (i / (pts.length - 1)) * plotW;
  const yAt = v => padT + plotH - (Math.max(0, Math.min(maxV, v)) / maxV) * plotH;
  const coords = pts.map((v, i) => [xAt(i), yAt(v)]);
  const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPts = coords.length === 1
    ? `${padL},${padT + plotH} ${padL},${coords[0][1].toFixed(1)} ${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)} ${coords[0][0].toFixed(1)},${padT + plotH}`
    : `${coords[0][0].toFixed(1)},${padT + plotH} ${linePts} ${coords.at(-1)[0].toFixed(1)},${padT + plotH}`;
  const midY = (padT + plotH / 2).toFixed(1);
  const avgY = avg !== null ? yAt(avg).toFixed(1) : null;
  const last = coords.at(-1);
  const hoverIdx = tpsChartHoverIdx !== null && tpsChartHoverIdx >= 0 && tpsChartHoverIdx < pts.length ? tpsChartHoverIdx : null;
  const hoverPt = hoverIdx !== null ? coords[hoverIdx] : null;
  $('tps-chart-peak').textContent = `${t('tpsPeak')} ${rate(Math.max(...pts))}`;
  $('tps-chart-avg-label').textContent = avg !== null ? `${t('tpsAvg')} ${rate(avg)}` : '—';
  if (hoverEl) {
    hoverEl.textContent = hoverIdx !== null ? `${rate(pts[hoverIdx])} tok/s` : holdBadge;
    if (hoverIdx === null && holdActive) hoverEl.dataset.ttft = '1'; else delete hoverEl.dataset.ttft;
  }
  svgEl.innerHTML = `<defs><linearGradient id="ag-panel-tps-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--pulse-accent)" stop-opacity="0.28"/><stop offset="100%" stop-color="var(--pulse-accent)" stop-opacity="0.02"/></linearGradient></defs>`
    + `<line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--pulse-separator)" stroke-width="0.8"/>`
    + `<line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="var(--pulse-separator)" stroke-width="0.8" stroke-dasharray="2 3"/>`
    + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--pulse-separator)" stroke-width="0.8"/>`
    + `<polygon points="${areaPts}" fill="url(#ag-panel-tps-grad)"/>`
    + (avgY !== null ? `<line x1="${padL}" y1="${avgY}" x2="${W - padR}" y2="${avgY}" stroke="var(--pulse-muted)" stroke-width="1" stroke-dasharray="3 3" opacity="0.75"/>` : '')
    + (coords.length === 1
      ? `<line x1="${padL}" y1="${last[1].toFixed(1)}" x2="${last[0].toFixed(1)}" y2="${last[1].toFixed(1)}" stroke="var(--pulse-accent)" stroke-width="1.8" stroke-linecap="round"/>`
      : `<polyline points="${linePts}" fill="none" stroke="var(--pulse-accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`)
    + (hoverPt ? `<line x1="${hoverPt[0].toFixed(1)}" y1="${padT}" x2="${hoverPt[0].toFixed(1)}" y2="${padT + plotH}" stroke="var(--pulse-muted)" stroke-width="1" stroke-dasharray="2 2"/><circle cx="${hoverPt[0].toFixed(1)}" cy="${hoverPt[1].toFixed(1)}" r="3.4" fill="var(--pulse-accent)" stroke="var(--pulse-card)" stroke-width="1.4"/>` : '')
    + `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="${speed?.liveTiming?.isRunning ? '3.2' : '2.5'}" fill="var(--pulse-accent)" stroke="var(--pulse-card)" stroke-width="1.2"/>`;
}
function restartSampleTimer() {
  clearInterval(sampleTimer);
  sampleTimer = setInterval(() => {
    if (snapshot?.speed && isModelGenerating(snapshot.speed)) {
      sampleLiveStreamingTps();
      renderLiveTpsReadouts();
      if (selectedCard === 'speed') renderTpsChart();
    }
  }, sampleIntervalMs);
}
function renderContextBreakdown(context) {
  const track = $('context-track'), list = $('context-breakdown');
  const hasCapacity = typeof context?.usedFraction === 'number';
  const items = context?.breakdown?.items;
  if (track) {
    if (items?.length) {
      const denom = context.maxTokens && context.maxTokens > 0 ? context.maxTokens : (context.breakdown.totalTokens || context.usedTokens || 1);
      const scale = denom > 0 && context.usedTokens > denom ? denom / context.usedTokens : 1;
      track.innerHTML = items.map(item => {
        const w = Math.max(0.8, Math.min(100, (item.tokens / denom) * 100 * scale));
        return `<i style="width:${w.toFixed(2)}%;background:${CTX_COLORS[item.key] || CTX_COLORS.other}" title="${t(CTX_LABELS[item.key] || 'ctxOther')}: ${count(item.tokens)}"></i>`;
      }).join('');
    } else {
      const fill = $('context-fill') || (() => { const i = document.createElement('i'); i.id = 'context-fill'; track.replaceChildren(i); return i; })();
      fill.style.width = hasCapacity ? `${Math.min(1, context.usedFraction) * 100}%` : '0%';
      fill.style.background = hasCapacity && context.usedFraction >= .9 ? 'var(--pulse-danger)' : 'var(--pulse-accent)';
    }
  }
  if (!list) return;
  if (!items?.length) { list.hidden = true; list.replaceChildren(); return; }
  list.hidden = false;
  const denom = context.maxTokens && context.maxTokens > 0 ? context.maxTokens : (context.breakdown.totalTokens || context.usedTokens || 1);
  list.replaceChildren(...items.map(item => {
    const col = CTX_COLORS[item.key] || CTX_COLORS.other;
    const name = t(CTX_LABELS[item.key] || 'ctxOther');
    const pctVal = denom > 0 ? (item.tokens / denom) * 100 : 0;
    const pctStr = pctVal >= 10 ? `${Math.round(pctVal)}%` : pctVal >= 0.1 ? `${pctVal.toFixed(1)}%` : '<0.1%';
    const rowEl = document.createElement('div');
    rowEl.className = 'ctx-row';
    rowEl.title = `${name}: ${count(item.tokens)}`;
    const sw = document.createElement('span'); sw.className = 'ctx-swatch'; sw.style.background = col;
    const nm = document.createElement('span'); nm.className = 'ctx-name'; nm.textContent = name;
    const tk = document.createElement('span'); tk.className = 'ctx-tok'; tk.textContent = compact(item.tokens);
    const pc = document.createElement('span'); pc.className = 'ctx-pct'; pc.textContent = pctStr;
    rowEl.append(sw, nm, tk, pc);
    return rowEl;
  }));
}

function render() {
  if (!snapshot) return;
  if(usageDashboard){
    const available=Boolean(snapshot.usage);
    if($('usage-entry'))$('usage-entry').hidden=!available;
    if($('est-entry'))$('est-entry').hidden=!available||!(snapshot.quotaEstimate?.groups?.length);
    if($('usage-today'))$('usage-today').textContent=compact(snapshot.usage?.todayTokens);
    if($('usage-month'))$('usage-month').textContent=compact(snapshot.usage?.monthTokens);
    usageDashboard.update(snapshot.usage);
  }
  const groups = snapshot.groups || [], speed = snapshot.speed;
  group = chooseGroup(groups, speed);
  const optionsKey = groups.map(g => g.id).join('|');
  const select = $('quota-group');
  if (select.dataset.options !== optionsKey) {
    select.replaceChildren(...(groups.length ? groups.map(g => new Option(groupLabel(g),g.id)) : [new Option(t('unavailableQuota'),'')]));
    select.dataset.options = optionsKey;
  }
  if (group) select.value = group.id;
  for (const element of document.querySelectorAll('.group-name')) element.textContent = group ? groupLabel(group) : '—';
  renderQuota('5h','five'); renderQuota('weekly','week');
  syncTtftState(speed);
  syncCompletedTpsSample(speed);
  sampleLiveStreamingTps();
  const avgVal = effectiveAvgTps(speed);
  $('speed-tab').title=rate(avgVal)+' tok/s';
  $('session-steps').textContent = speed ? t('rounds',{rounds:speed.rounds,steps:speed.steps}) : '';
  $('strip-model').textContent = speed?.model || t('waitingRequest');
  $('strip-model').title=$('strip-model').textContent;
  renderSpeedModels(speed);
  renderLiveTpsReadouts();
  $('token-detail').textContent = speed ? `${count(speed.counts.responseOutput)} / ${count(speed.counts.thinkingOutput)}` : '—';
  renderTpsChart();
  updateLiveTiming();
  const savedNote=speed?.restoredFromHistory?t('savedStats',{time:speed.savedAt?language.resetDate(speed.savedAt):'—'}):'';
  const saveWarning=snapshot.persistenceError?t('saveFailed'):'';
  $('speed-basis').textContent = [language.rateNote(speed),savedNote,saveWarning].filter(Boolean).join(' ');
  const cache=speed?.cache;
  const context=speed?.context,hasCapacity=typeof context?.usedFraction==='number';
  $('strip-context').textContent=hasCapacity?`${Math.round(context.usedFraction*100)}%`:'—';
  $('strip-context-size').textContent=context?`${compact(context.usedTokens)} / ${context.maxTokens===null?'—':compact(context.maxTokens)}`:'—';
  $('context-tab').title=context?t('contextTokens',{used:count(context.usedTokens),max:context.maxTokens===null?'—':count(context.maxTokens)}):t('contextUnknown');
  $('context-summary').textContent=hasCapacity?t('contextUsed',{used:Math.round(context.usedFraction*100),remaining:Math.round(context.remainingFraction*100)}):t('contextUnknown');
  $('context-tokens').textContent=context?t('contextTokens',{used:compact(context.usedTokens),max:context.maxTokens===null?'—':compact(context.maxTokens)}):'—';
  const restored=context&&(speed.contextRestored===true||speed.restoredFromHistory&&speed.contextRestored!==false);
  $('context-note').textContent=[context?t('contextBasis'):t('contextUnavailable'),restored?t('contextSaved',{time:speed.savedAt?language.resetDate(speed.savedAt):'—'}):'',hasCapacity&&context.usedFraction>1?t('contextExceeded'):''].filter(Boolean).join(' ');
  renderContextBreakdown(context);
  if(hasCapacity){$('context-track').setAttribute('aria-valuenow',String(Math.min(100,context.usedFraction*100)));$('context-track').setAttribute('aria-valuemin','0');$('context-track').setAttribute('aria-valuemax','100');}else $('context-track').removeAttribute('aria-valuenow');
  $('strip-cache').textContent=percent(cache?.hitRate);$('cache-rate').textContent=percent(cache?.hitRate);
  $('strip-cache-total').textContent=cache?.measuredRequests?compact(cache.totalTokens):'—';
  $('cache-tab').title=percent(cache?.hitRate)+(cache?.measuredRequests?' ('+count(cache.totalTokens)+')':'');
  for(const [field,id]of[['cachedTokens','cache-read'],['uncachedTokens','cache-miss'],['cacheWriteTokens','cache-write'],['outputTokens','cache-output']])$(id).textContent=cache?.measuredRequests?`${count(cache[field])} tok`:'—';
  $('cache-coverage').textContent=speed?(language.language==='zh-CN'?`${speed.rounds}轮 ${speed.steps}步 (${speed.measuredRequests}次)`:`${speed.rounds} turns, ${speed.steps} steps (${speed.measuredRequests})`):'—';
  $('cache-write-row').hidden=!(cache?.cacheWriteTokens>0);
  $('cache-note').textContent=[cache?.measuredRequests?t('cacheBasis'):t('cacheUnavailable'),cache?.measuredRequests&&cache.missingRequests?t('cacheMissing',{n:cache.missingRequests}):'',savedNote.trim(),saveWarning.trim()].filter(Boolean).join(' ');
  $('connection-dot').className = `connection-dot ${snapshot.connection}`;
  $('connection-dot').title = t(snapshot.connection === 'live'?'live':snapshot.connection === 'stale'?'stale':'offline');
  const timestamp = snapshot.quotaUpdatedAt ? new Date(snapshot.quotaUpdatedAt).toLocaleTimeString(language.language,{hour12:false}) : null;
  $('health-note').textContent = language.errorMessage(snapshot.error||snapshot.sessionError) || (timestamp ? t('health',{time:timestamp}) : t('firstUpdate'));
  $('health-note').classList.toggle('warning', snapshot.connection !== 'live' || !!snapshot.sessionError);
  const integration = snapshot.integration, ka = snapshot.keepAlive;
  let integrationMsg = '';
  if (integration && !['mounted', 'disabled'].includes(integration.state)) {
    if (ka?.status === 'repaired-restart-needed') {
      integrationMsg = language.language === 'zh-CN'
        ? '检测到 Antigravity 已更新，已自动保活修复内嵌状态条；重启 Antigravity 后即可恢复。'
        : 'Antigravity updated — inline status bar auto-repaired; restart Antigravity to activate.';
    } else if (ka?.status === 'staged-pending-exit') {
      integrationMsg = language.language === 'zh-CN'
        ? '检测到 Antigravity 已更新，已就绪自动保活修复；退出并重开 Antigravity 时将自动生效。'
        : 'Antigravity updated — auto-repair is staged and will apply automatically when Antigravity exits.';
    } else if (ka?.status === 'busy-retrying') {
      integrationMsg = language.language === 'zh-CN'
        ? '检测到 Antigravity 已更新，正在自动重试修复内嵌状态条…'
        : 'Antigravity updated; retrying automatic inline adapter repair…';
    } else {
      integrationMsg = language.language === 'zh-CN'
        ? '内嵌栏正在自动重连；此面板仍可查看统计。'
        : 'Inline widget is reconnecting automatically; statistics remain available in this panel.';
    }
  }
  $('integration-note').textContent = integrationMsg;
  updateCountdowns();
}

function updateCountdowns() {
  const now = Date.now() + serverOffset;
  for (const [window,prefix] of [['5h','five'],['weekly','week']]) {
    const bucket = group?.windows?.[window];
    $(`${prefix}-countdown`).textContent = language.countdown(bucket?.resetAt,now);
    $(`${prefix}-summary-countdown`).textContent=language.countdown(bucket?.resetAt,now,true);
    $(`${prefix}-summary-balance`).textContent=percent(bucket?.remaining);
    $(`${prefix}-summary-fill`).style.width=typeof bucket?.remaining==='number'?`${Math.min(100,Math.max(0,bucket.remaining*100))}%`:'0%';
    if (bucket?.resetAt && Date.parse(bucket.resetAt) <= now && snapshot?.connection === 'live' && now - lastExpiredRefresh > 30000) {
      lastExpiredRefresh = now; setTimeout(() => refresh(true),0);
    }
  }
}

function refreshBusy(busy){
  const button=$('refresh-button');button.setAttribute('aria-busy',String(busy));button.setAttribute('aria-disabled',String(busy));
  button.dataset.i18nAria=busy?'refreshing':'refreshStats';button.title=t(button.dataset.i18nAria);button.setAttribute('aria-label',button.title);
}
function refreshManually(){
  if(manualRequest)return;
  refreshBusy(true);const started=performance.now();
  manualRequest=(async()=>{
    try{if(pending)await refreshRequest;await refresh(true);}
    finally{
      const remaining=250-(performance.now()-started);
      if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
      refreshBusy(false);manualRequest=null;
    }
  })();
}
function refresh(force = false, opts = {}) {
  if (pending) return refreshRequest;
  pending = true;
  refreshRequest=(async()=>{
  try {
    const params = new URLSearchParams();
    if (host?.conversationId) params.set('conversationId',host.conversationId);
    if (force) params.set('force','1');
    const sessionOnly = !force && opts.sessionOnly === true && Boolean(snapshot && (snapshot.groups?.length || snapshot.usage)) && Date.now() - lastFullFetch < 15000;
    if (sessionOnly) params.set('sessionOnly','1');
    const transport = host?.fetch ? host.fetch.bind(host) : fetch;
    const response = await transport(`/api/metrics?${params}`,{cache:'no-store'});
    if (!response.ok) throw new Error(t('panelUnavailable'));
    const value = await response.json();
    if (!['live','stale','offline'].includes(value.connection)) throw new Error(t('invalidData'));
    if (value.partial === true && snapshot) {
      snapshot = {
        ...snapshot,
        connection: value.connection || snapshot.connection,
        error: value.error ?? snapshot.error,
        sessionError: value.sessionError ?? null,
        serverTime: value.serverTime || snapshot.serverTime,
        speed: value.speed ?? null,
        persistenceError: value.persistenceError ?? snapshot.persistenceError,
      };
    } else {
      lastFullFetch = Date.now();
      snapshot = value;
      if(Object.hasOwn(value,'theme'))themeController.setHostTheme(value.theme);
      if(value.preferences){if(value.preferences.usageGuideDismissed===true){usageGuideDismissed=true;usageDashboard?.syncGuideDismissed();}preferences.sync(value.preferences);}
    }
    serverOffset = Date.parse(value.serverTime) - Date.now();
    if (!Number.isFinite(serverOffset)) serverOffset = 0;
    render();
  } catch (error) {
    if (snapshot) { snapshot.connection = 'stale'; snapshot.error = error.message; render(); }
    else { $('health-note').textContent = language.errorMessage(error.message); $('health-note').classList.add('warning'); }
  } finally {
    pending = false; refreshRequest=null;
    clearTimeout(timer);
    const fastPoll = !document.hidden && (selectedCard === 'speed' || snapshot?.speed?.liveTiming?.isRunning);
    timer = setTimeout(() => refresh(false, { sessionOnly: fastPoll }), document.hidden ? 10000 : fastPoll ? Math.max(500, sampleIntervalMs) : 2200);
  }
  })();
  return refreshRequest;
}
$('quota-group').addEventListener('change', event => { selectedGroup = event.target.value; localSet('ag-pulse-group',selectedGroup); render(); });
$('refresh-button').addEventListener('click', refreshManually);
$('language-toggle').addEventListener('click',()=>{void preferences.toggle();});
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('pagehide',()=>preferences.dispose());
window.addEventListener('pageshow',event=>{if(event.persisted)preferences=connectPreferences();});
setInterval(updateCountdowns,1000);
setInterval(()=>{if(snapshot?.speed?.liveTiming?.isRunning||ttftState.phase!=='idle')updateLiveTiming();},100);
for(const pill of document.querySelectorAll('.sample-pill')){
  pill.setAttribute('aria-pressed',String(Number(pill.dataset.sampleMs)===sampleIntervalMs));
  pill.addEventListener('click',()=>{
    const ms=Number(pill.dataset.sampleMs);
    if(!SAMPLE_OPTIONS.includes(ms))return;
    sampleIntervalMs=ms;localSet('ag-pulse-tps-interval',String(ms));
    for(const p of document.querySelectorAll('.sample-pill'))p.setAttribute('aria-pressed',String(Number(p.dataset.sampleMs)===ms));
    restartSampleTimer();renderTpsChart();
  });
}
const chartSvg=$('tps-chart-svg');
if(chartSvg){
  chartSvg.addEventListener('pointermove',event=>{
    if(!tpsSeries.length)return;
    const rect=chartSvg.getBoundingClientRect();if(rect.width<=0)return;
    const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const idx=tpsSeries.length===1?0:Math.round(ratio*(tpsSeries.length-1));
    if(idx!==tpsChartHoverIdx){tpsChartHoverIdx=idx;renderTpsChart();}
  });
  chartSvg.addEventListener('pointerleave',()=>{if(tpsChartHoverIdx!==null){tpsChartHoverIdx=null;renderTpsChart();}});
}
const workToggle=$('work-toggle'),workPanel=$('work-panel');
if(workToggle&&workPanel){
  setWorkPanelState(workExpanded,{immediate:true});
  workToggle.addEventListener('click',()=>setWorkPanelState(!workExpanded));
  const workTrack=$('work-track'),workRows=$('work-rows');
  const bindPhaseHover=container=>{
    if(!container)return;
    container.addEventListener('pointerover',e=>{
      const el=e.target?.closest?.('[data-phase]');
      setWorkHoverPhase(el?el.dataset.phase:'');
    });
    container.addEventListener('pointerleave',()=>setWorkHoverPhase(''));
  };
  bindPhaseHover(workTrack);
  bindPhaseHover(workRows);
}
restartSampleTimer();
if(window.__agPulseUsageFactory&&$('cache-card')){
  const section=document.createElement('div');section.id='usage-entry';section.hidden=true;
  section.innerHTML='<dl class="usage-summary"><div><dt id="usage-today-label"></dt><dd><strong id="usage-today"></strong><span class="usage-unit">Token</span></dd></div><div><dt id="usage-month-label"></dt><dd><strong id="usage-month"></strong><span class="usage-unit">Token</span></dd></div></dl><button type="button" id="open-usage"><span id="usage-open-label"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  $('cache-card').append(section);
  const css=document.createElement('style');
  css.textContent='#usage-entry{border-top:1px solid var(--pulse-separator);padding-top:13px;margin-top:14px}#usage-entry[hidden]{display:none}.usage-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding-bottom:13px;border-bottom:1px solid var(--pulse-separator)}.usage-summary>div{display:block;min-width:0;margin:0}.usage-summary dt{font-size:10px;line-height:16px;color:var(--pulse-muted);margin:0 0 5px}.usage-summary dd{display:flex;align-items:baseline;justify-content:flex-start;gap:5px;margin:0;white-space:nowrap;text-align:left;line-height:24px}.usage-summary strong{font-size:20px;font-weight:550;letter-spacing:-.5px;color:var(--pulse-foreground);font-variant-numeric:tabular-nums}.usage-unit{font-size:9px;letter-spacing:0;color:var(--pulse-muted)}#open-usage{position:relative;isolation:isolate;width:calc(100% + 12px);display:flex;align-items:center;justify-content:space-between;min-height:34px;gap:12px;margin:5px -6px -3px;padding:7px 6px;border:0;border-radius:6px;background:transparent;color:var(--pulse-label);font:inherit;font-size:11px;text-align:left;line-height:20px;cursor:pointer;transition:color 140ms ease}#open-usage::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.96);transition:transform 200ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1}#open-usage:hover{color:var(--pulse-foreground)}#open-usage:hover::before{opacity:1;transform:scale(1)}#open-usage:active::before{transform:scale(.97);transition-duration:75ms}#open-usage svg{width:14px;height:14px;color:var(--pulse-muted);flex:none;transition:transform 200ms cubic-bezier(.22,1,.36,1),color 140ms ease}#open-usage:hover svg{transform:translateX(3px);color:var(--pulse-foreground)}';
  document.head.append(css);
  const pricingRequest=async(input)=>{
    const transport=host?.fetch?host.fetch.bind(host):fetch;
    const response=await transport('/api/pricing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    const data=await response.json().catch(()=>({ok:false,error:'Pricing update failed'}));
    if(!response.ok)throw new Error(data?.error||'Pricing update failed');
    return data;
  };
  const recalibrateRequest=async()=>{
    const transport=host?.fetch?host.fetch.bind(host):fetch;
    const response=await transport('/api/quota',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'recalibrate'})});
    const data=await response.json().catch(()=>({ok:false,error:'Quota recalibration failed'}));
    if(!response.ok||data?.ok===false)throw new Error(data?.error||'Quota recalibration failed');
    return data;
  };
  usageDashboard=window.__agPulseUsageFactory({root:document.body,language,setMarkup:(el,html)=>{el.innerHTML=html;},hostLabel:'Antigravity',guideDismissed:usageGuideDismissed,onDismissGuide:async()=>{const saved=await preferenceRequest({usageGuideDismissed:true});if(saved?.usageGuideDismissed!==true)throw Error('Usage guide could not be saved');usageGuideDismissed=true;usageDashboard?.syncGuideDismissed();},onLanguage:next=>preferences.choose(next),onRefresh:()=>refreshManually(),onPricing:pricingRequest,onRecalibrate:recalibrateRequest});
  $('open-usage').addEventListener('click',()=>usageDashboard.open(snapshot?.usage,$('open-usage'),null,$('open-usage').getBoundingClientRect()));
  if($('context-card')){
    const estEntry=document.createElement('div');estEntry.id='est-entry';estEntry.hidden=true;
    estEntry.innerHTML='<button type="button" id="open-estimate"><span id="est-open-label"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
    $('context-card').append(estEntry);
    css.textContent+='#est-entry{border-top:1px solid var(--pulse-separator);margin-top:12px;padding-top:6px}#est-entry[hidden]{display:none}#open-estimate{position:relative;isolation:isolate;width:calc(100% + 12px);display:flex;align-items:center;justify-content:space-between;min-height:32px;gap:12px;margin:0 -6px -3px;padding:6px 6px;border:0;border-radius:6px;background:transparent;color:var(--pulse-label);font:inherit;font-size:11px;text-align:left;cursor:pointer;transition:color 140ms ease}#open-estimate::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.96);transition:transform 200ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1}#open-estimate:hover{color:var(--pulse-foreground)}#open-estimate:hover::before{opacity:1;transform:scale(1)}#open-estimate:active::before{transform:scale(.97);transition-duration:75ms}#open-estimate svg{width:14px;height:14px;color:var(--pulse-muted);flex:none;transition:transform 200ms cubic-bezier(.22,1,.36,1),color 140ms ease}#open-estimate:hover svg{transform:translateX(3px);color:var(--pulse-foreground)}';
    $('open-estimate').addEventListener('click',()=>usageDashboard.open(snapshot?.usage,$('open-estimate'),'estimate',$('open-estimate').getBoundingClientRect()));
  }
}
localize();
showCard('speed');
refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initPanel,{once:true});
else initPanel();
