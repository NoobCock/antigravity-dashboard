// Self-contained main-world UI. Shadow DOM isolates styling from the host app.
module.exports = function installAgPulseInlineWidget() {
  if (window.__agPulseInlineInstalled) return;
  const host=()=>window.__agPulseRuntimeHost||window.agPulseHost;
  const report=(stage,details={})=>host()?.report?.({stage,...details});
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded',installAgPulseInlineWidget,{once:true});
    return;
  }
  if (!host()) return;
  const localGet=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  const localSet=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
  const language=window.__agPulseI18nFactory(localGet('ag-pulse-language'));
  const theme=window.__agPulseThemeFactory();
  const t=language.t;
  window.__agPulseInlineInstalled=true;
  report('boot',{hostFound:true});
  const ID='ag-pulse-status-bar';
  // Host-specific discovery stays outside the shared widget. The IDE has no
  // /c/<id> URL, and must never inherit the desktop's conversation fallback.
  const surface=window.__agPulseSurface;
  const setMarkup=(element,markup)=>{if(surface?.setMarkup)surface.setMarkup(element,markup);else element.innerHTML=markup;};
  const SAMPLE_OPTIONS=[500,1000,2000,5000];
  let sampleIntervalMs=SAMPLE_OPTIONS.includes(Number(localGet('ag-pulse-tps-interval')))?Number(localGet('ag-pulse-tps-interval')):1000;
  const TTFT_HOLD_MS=3800;
  const blankTtft=(convo=null)=>({convo,phase:'idle',waitKey:'',waitStartMs:0,holdValue:null,holdUntilMs:0,optimisticUntilMs:0,baseReqs:-1,lastSeenStepIdx:-1});
  const ttftStates=new Map();
  function rememberTtft(st){
    if(!st?.convo)return;
    ttftStates.delete(st.convo);
    ttftStates.set(st.convo,{...st});
    if(ttftStates.size>40)ttftStates.delete(ttftStates.keys().next().value);
  }
  let workExpanded=localGet('ag-pulse-work-open')==='1',traceExpanded=localGet('ag-pulse-trace-open')!=='0';
  const WORK_COLORS={thinking:'#8b5cf6',output:'#3b82f6',wait:'#f59e0b',retry:'#ef4444',read:'#06b6d4',edit:'#10b981',cmd:'#f97316',search:'#ec4899',mcp:'#6366f1',compacting:'#14b8a6',other:'#94a3b8'};
  const WORK_LABELS={wait:'phaseWait',retry:'phaseRetry',thinking:'phaseThinking',output:'phaseOutput',read:'phaseRead',edit:'phaseEdit',cmd:'phaseCmd',search:'phaseSearch',mcp:'phaseMcp',compacting:'phaseCompacting',other:'phaseOther'};
  const WORK_STAGE_KEYS={wait:'workStageWait',retry:'workStageRetry',thinking:'workStageThinking',generating:'workStageGenerating','tool-calling':'workStageToolCalling',read:'workStageRead',edit:'workStageEdit',cmd:'workStageCmd',search:'workStageSearch',mcp:'workStageMcp',compacting:'workStageCompacting',other:'workStageOther'};
  const ERR_KEYS={'stream-timeout':'errStreamTimeout','conn-closed':'errConnClosed',canceled:'errCanceled','deadline-exceeded':'errDeadline','rate-limit':'errRateLimit','http-error':'errHttp','context-limit':'errContextLimit',network:'errNetwork','api-error':'errApi'};
  const HOST_STATUS_RE=/^(?:Working|Thinking|Compacting|Generating|Retrying|工作中|思考中|压缩中)(?:\.{0,3}|\s*·\s*[^\n]{1,32})?$/i;
  function formatErrText(kind,detail){
    const key=ERR_KEYS[kind]||'errApi';
    const det=detail||(kind==='stream-timeout'?'10m':kind==='conn-closed'?'tcp':kind==='rate-limit'?'429':'5xx');
    return t(key,{detail:det});
  }
  const NATIVE_USAGE_STYLE_ID='ag-pulse-native-usage-css';
  const MOTION_EASE='cubic-bezier(0.22, 1, 0.36, 1)';
  const POPOVER_MS=240,MORPH_MS=260;
  const isTransientOverlay=el=>Boolean(el?.closest?.('[data-base-ui-portal],[role="menu"],[role="listbox"],[role="dialog"],[popover],[data-ag-pulse-quota-ext]'));
  const CTX_COLORS={chat:'#3b82f6',tools:'#f59e0b',system:'#8b5cf6',subagents:'#10b981',skills:'#ec4899',plugins:'#06b6d4',mcp:'#f97316',other:'#94a3b8'};
  const CTX_LABELS={chat:'ctxChat',tools:'ctxTools',system:'ctxSystem',subagents:'ctxSubagents',skills:'ctxSkills',plugins:'ctxPlugins',mcp:'ctxMcp',other:'ctxOther'};
  const HOVER_DELAY=250,WARM_WINDOW=350,LEAVE_DELAY=120;
  let chosen=localGet('ag-pulse-group');
  const convoCache=new Map();
  function cacheSpeed(id,speed){
    if(!id||!speed)return;
    convoCache.delete(id);convoCache.set(id,speed);
    if(convoCache.size>40)convoCache.delete(convoCache.keys().next().value);
  }
  let pageDisposed=false,sharedAccount=null,lastGlobalFullFetch=0,reconcileFrame=null,reconcileTimer=null,lastReconcileAt=0;
  let nativeUsageStyle=null,nativeUsageFrame=null,nativeUsageInjected=false,nativeQuotaForceAt=0,nativeQuotaForceQueued=false,nativePopupObserver=null,observedNativePopup=null;
  const seenNativePopups=new WeakSet(),popupMismatchState=new WeakMap();
  const bars=[];
  const densityMedia=matchMedia('(prefers-reduced-motion: reduce)');
  const densityEase='cubic-bezier(0.32,0.72,0,1)';
  let guideReady=false,guideDismissed=false,guideOpened=false,guideSaving=false,guideError=false,usageGuideDismissed=false;
  function syncGuide(value){
    if(value?.languageGuideDismissed===true)guideDismissed=true;
    if(value?.usageGuideDismissed===true){usageGuideDismissed=true;for(const b of bars)b.syncGuideDismissed();}
    for(const b of bars)b.updateGuide();
  }
  const preferences=language.connectPreferences({
    read:async()=>{const value=await host().getPreferences();syncGuide(value);return value;},
    write:async input=>{const value=await host().setPreferences(input);syncGuide(value);return value;},
    cache:value=>localSet('ag-pulse-language',value),
    changed:()=>{for(const b of bars)b.onPreferencesChanged();renderNativeUsagePanel();},
  });
  void preferences.ready.then(()=>{guideReady=!preferences.error;scheduleReconcile();});
  const icon=(name)=>({speed:'<path d="M3 12a6 6 0 1 1 10 0M8 9l3-4"/>',cache:'<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/>',five:'<circle cx="8" cy="8" r="5.6"/><path d="M8 4.7v3.6l2.3 1.4"/>',week:'<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M5 2v3m6-3v3M3 7h10"/>'}[name]);
  const svg=name=>`<svg viewBox="0 0 16 16" aria-hidden="true">${name==='context'?'<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4V8l4.8 2.8"/>':icon(name)}</svg>`;
  const pct=n=>typeof n==='number'&&Number.isFinite(n)?`${(n*100).toFixed(1)}%`:'—';
  const rate=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1,minimumFractionDigits:1}):'—';
  const count=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US'):'—';
  const compact=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n>=1e9?`${(n/1e9).toFixed(1).replace(/\.0$/,'')}B`:n>=1e6?`${(n/1e6).toFixed(1).replace(/\.0$/,'')}M`:n>=1e3?`${(n/1e3).toFixed(1).replace(/\.0$/,'')}K`:String(n);
  const fmtUsd=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n>=100?'$'+n.toFixed(1):n>=1?'$'+n.toFixed(2):'$'+n.toFixed(3);
  const fmtShortUsd=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n===0?'$0':n>=100?'$'+Math.round(n):n>=10?'$'+n.toFixed(1).replace(/\.0$/,''):'$'+n.toFixed(2).replace(/\.00$/,'');
  const seconds=language.elapsed;
  const timer=(at,compact=false)=>language.countdown(at,Date.now(),compact);
  const date=language.resetDate;
  const label=g=>/gemini/i.test(g?.name||'')?'Gemini':/claude|gpt/i.test(g?.name||'')?'Claude / GPT':g?.name||t('group');
  const attribute=(element,name,value)=>{if(value===null){if(element.hasAttribute(name))element.removeAttribute(name);}else if(element.getAttribute(name)!==String(value))element.setAttribute(name,String(value));};
  const style=(element,name,value)=>{if(element.style.getPropertyValue(name)!==value)element.style.setProperty(name,value);};
  const hidden=(element,value)=>{if(element.hidden!==value)element.hidden=value;};
  const GUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function badgeTextRects(badge){
    if(!badge?.isConnected)return [];
    const walker=document.createTreeWalker(badge,NodeFilter.SHOW_TEXT),range=document.createRange(),rects=[];
    for(let tx=walker.nextNode();tx;tx=walker.nextNode()){
      if(!tx.textContent.trim()||tx.parentElement?.closest('svg,[hidden],[inert]')||getComputedStyle(tx.parentElement).visibility==='hidden')continue;
      range.selectNodeContents(tx);rects.push(...range.getClientRects());
    }
    return rects.filter(r=>r.width>0&&r.height>0);
  }
  function composerLayout({row,editor,branch}){
    const st=getComputedStyle(row);
    if(!['flex','inline-flex'].includes(st.display)||st.flexDirection!=='row'||['absolute','fixed'].includes(st.position)||row.closest('header,[role="banner"]'))return false;
    if(['absolute','fixed'].includes(getComputedStyle(branch).position))return false;
    const r=row.getBoundingClientRect(),e=editor.getBoundingClientRect(),p=row.parentElement.getBoundingClientRect();
    const gap=Math.max(0,r.top-e.bottom,e.top-r.bottom);
    const overlap=Math.min(r.bottom,e.bottom)-Math.max(r.top,e.top);
    return r.width>0&&r.height>0&&e.width>0&&e.height>0&&gap<=48&&overlap<=2&&Math.min(r.right,e.right)>Math.max(r.left,e.left)&&p.height<=e.height+r.height+96;
  }
  function findComposers(retainedUnboxed=null){
    if(surface)return surface.findComposers?surface.findComposers():[surface.findComposer(retainedUnboxed)].filter(Boolean);
    const visible=element=>element.isConnected&&!element.closest('[hidden],[inert]')&&element.getClientRects().length>0&&getComputedStyle(element).visibility!=='hidden';
    const semanticEditors=Array.from(document.querySelectorAll('[role="combobox"][contenteditable="true"],[role="textbox"][contenteditable="true"]')).filter(visible);
    const editors=Array.from(new Set([...semanticEditors,...Array.from(document.querySelectorAll('[aria-label="Message input"]')).filter(visible)]));
    const stableModels=Array.from(document.querySelectorAll('[data-testid="model-selector-trigger"]')).filter(visible);
    const models=stableModels.length?stableModels:Array.from(document.querySelectorAll('button[role="combobox"][aria-haspopup],button[aria-label^="Select model"]')).filter(visible);
    const pairs=[];
    const ownsEditor=(element,editor)=>element.closest('[data-testid="agent-input-box"]')===editor.closest('[data-testid="agent-input-box"]');
    for(const model of models)for(const editor of editors){
      if(!ownsEditor(model,editor))continue;
      const box=editor.closest('[data-testid="agent-input-box"]');
      if(box){
        const owned=e=>e.closest('[data-testid="agent-input-box"]')===box;
        const activeEditors=Array.from(box.querySelectorAll('[contenteditable="true"]')).filter(e=>owned(e)&&visible(e));
        if(!activeEditors.includes(editor)||activeEditors.length!==1)continue;
      }
      let row=model.parentElement,distance=1;
      while(row?.parentElement&&!row.parentElement.contains(editor)&&row.parentElement!==document.body&&row.parentElement!==document.documentElement){row=row.parentElement;distance++;}
      if(!row||row===document.body||row.contains(editor)||!row.parentElement?.contains(editor)||[document.body,document.documentElement].includes(row.parentElement))continue;
      for(let element=editor;element&&element!==row.parentElement;element=element.parentElement)distance++;
      let branch=model;while(branch.parentElement!==row)branch=branch.parentElement;
      const pair={editor,model,row,branch,box,distance,kind:'main'};
      if(composerLayout(pair))pairs.push(pair);
    }
    for(const editor of editors){
      const box=editor.closest('[data-testid="agent-input-box"]');
      if(!box||!visible(box))continue;
      const owned=e=>e.closest('[data-testid="agent-input-box"]')===box;
      const activeEditors=Array.from(box.querySelectorAll('[contenteditable="true"]')).filter(e=>owned(e)&&visible(e));
      if(!activeEditors.includes(editor)||activeEditors.length!==1)continue;
      if(Array.from(box.querySelectorAll('[data-testid="model-selector-trigger"]')).some(e=>owned(e)&&visible(e)))continue;
      const controls=Array.from(box.querySelectorAll('[data-testid="send-button"],[data-testid="send-button-loading"],[data-testid="send-button-pending"],[data-testid="input-cancel-button"],[data-tooltip-id*="send-button"],[data-testid="stop-button"],[data-testid="cancel-button"],button[aria-label]'))
        .filter(e=>owned(e)&&visible(e)&&(e.hasAttribute('data-testid')&&/^(?:(?:input-)?(?:send|stop|cancel)-button(?:-(?:loading|pending))?)$/.test(e.dataset.testid)||e.getAttribute('data-tooltip-id')?.includes('send-button')||/^(?:cancel|stop|取消|停止)(?:\b|\s|生成|任务|响应|$)/i.test(e.getAttribute('aria-label')||'')));
      for(const send of controls){
        let row=send.parentElement,distance=1;
        while(row?.parentElement&&row.parentElement!==box&&!row.parentElement.contains(editor)){row=row.parentElement;distance++;}
        if(!row||row.contains(editor)||!row.parentElement?.contains(editor)||!box.contains(row))continue;
        const interactive='button,a,input,select,[contenteditable="true"],[role="button"],[role="combobox"],[aria-haspopup]';
        const candidates=Array.from(row.querySelectorAll('*')).filter(e=>owned(e)&&visible(e)&&e.id!==ID&&!e.hasAttribute('data-ag-pulse-bar')&&!e.closest('[data-ag-pulse-bar],#'+ID)&&e.querySelector('svg')&&badgeTextRects(e).length&&!e.contains(send)&&!send.contains(e)&&!e.matches(interactive)&&!e.closest(interactive)&&!e.querySelector(interactive));
        const anchors=candidates.filter(e=>!candidates.some(other=>other!==e&&e.contains(other)));
        if(anchors.length!==1)continue;
        const anchor=anchors[0];let branch=anchor;while(branch.parentElement!==row)branch=branch.parentElement;
        if(branch.contains(send))continue;
        for(let element=editor;element&&element!==row.parentElement;element=element.parentElement)distance++;
        const pair={editor,model:null,row,branch,anchor,box,distance,kind:'subagent'};
        if(composerLayout(pair)&&!pairs.some(p=>p.editor===editor&&p.row===row&&p.branch===branch))pairs.push(pair);
      }
    }
    if(!pairs.length)return [];
    // Boxed composers ([data-testid="agent-input-box"]) each own an independent pane;
    // unboxed legacy fixtures share location.pathname and stay single-owner on ambiguity.
    const boxedByEditor=new Map(),unboxed=[];
    for(const pair of pairs){
      if(pair.box){
        const cur=boxedByEditor.get(pair.editor);
        if(!cur||pair.distance<cur.minDist){boxedByEditor.set(pair.editor,{minDist:pair.distance,items:[pair]});}
        else if(pair.distance===cur.minDist&&!cur.items.some(p=>p.row===pair.row&&p.branch===pair.branch)){cur.items.push(pair);}
      }else{
        unboxed.push(pair);
      }
    }
    const out=[];
    for(const entry of boxedByEditor.values()){
      if(entry.items.length===1)out.push(entry.items[0]);
    }
    if(unboxed.length){
      unboxed.sort((a,b)=>a.distance-b.distance);
      const focused=unboxed.filter(p=>p.editor===document.activeElement||p.editor.contains(document.activeElement));
      if(focused.length===1)out.push(focused[0]);
      else{
        const retained=retainedUnboxed?unboxed.filter(p=>p.branch===retainedUnboxed.branch&&p.editor===retainedUnboxed.editor):[];
        if(retained.length===1)out.push(retained[0]);
        else{
          const closest=unboxed.filter(p=>p.distance===unboxed[0].distance);
          if(closest.length===1)out.push(closest[0]);
        }
      }
    }
    const rank=p=>p.kind==='main'&&!p.box?.closest('[data-pane-unfocused],[data-side-panel-composer]')?0:p.kind==='main'?1:2;
    out.sort((a,b)=>rank(a)-rank(b));
    return out;
  }
  const primaryBar=()=>bars.find(b=>b.hasOpenUsage())||bars.find(b=>b.node?.id===ID&&b.node.isConnected)||bars.find(b=>b.node?.isConnected)||bars[0]||null;
  const primaryGuideBar=()=>bars.find(b=>['main','ide'].includes(b.composer?.kind)&&b.node?.isConnected&&b.node.dataset.layout==='ready'&&b.node.style.visibility!=='hidden')||null;
  function broadcastAccount(sender){
    if(!sharedAccount)return;
    for(const b of bars){if(b!==sender)b.onAccountSynced(sharedAccount);}
  }
  function syncBarIds(){
    const connected=bars.filter(b=>b.node?.isConnected);
    if(!connected.length)return;
    const rank=b=>b.hasOpenUsage()?-1:['main','ide'].includes(b.composer?.kind)&&!b.composer?.box?.closest('[data-pane-unfocused],[data-side-panel-composer]')?0:['main','ide'].includes(b.composer?.kind)?1:2;
    const primary=[...connected].sort((a,b)=>rank(a)-rank(b))[0];
    let seq=2;
    for(const b of connected){
      const nextId=b===primary?ID:`${ID}-${seq++}`;
      if(b.node.id!==nextId)b.node.id=nextId;
    }
    for(const b of bars)b.updateGuide();
  }
  function allocBarSlot(){
    const used=new Set(bars.map(b=>b.slot));
    for(let s=0;s<16;s++)if(!used.has(s))return s;
    return bars.length%16;
  }
  function createBarController(barSlot=0){
  let self=null;
  let node=null,root=null,data=null,pending=false,cardName=null,hoverTimer=null,openTimer=null,warmUntil=0,lastConversation=null,lastFetch=0,lastExpiredRefresh=0,resizeObserver=null,groupMenu=null,themeController=null,changingCards=false;
  let miniName=null,cardPinned=false;
  let tpsSeries=[],tpsSeriesConvo=null,tpsChartHoverIdx=null,sampleTimerId=null;
  let selectedModelKey=null,lastRenderedModelKey=null;
  let streamState={convo:null,activeModelKey:null,stepIdx:-1,samples:[],startedAtMs:0,lastBytes:0,lastByteAt:0,lastPlotAt:0,liveTps:null,liveDecodeTps:null,lastCompletedReqs:-1,lastHistSig:''};
  let ttftState=blankTtft(null);
  let workPanelAnim=null,tracePanelAnim=null,workHoverPhase='',odoLastText='';
  let composerBusy=false;
  let cardAnim=null,cardBodyAnim=null,cardAnimEl=null,cardPositionDeferred=false,miniAnim=null;
  const activeExitItems=new Set();
  const isWarm=()=>Boolean(miniName||cardName||Date.now()<warmUntil);
  let group=null;
  let refreshRequest=null,manualRequest=null,requestEpoch=0,disposed=false;
  let switchTimer=null,lastFullFetch=0;
  let composer=null,layoutFrame=null,layoutThrottleTimer=null,lastLayoutAt=0,lastComposerRowRect=null;
  const anchorTrack={el:null,scanAt:0,domDirty:false,textKey:'',elW:-1,elH:-1,dxL:0,dyT:0,tw:0,th:0,occAt:0,occX:-9999,occY:-9999,occluded:false,ovAt:0,ovL:-9999,ovT:-9999,ovBlocked:false,pillKey:'',pillW:0,pillH:0,lastTx:'',rafId:null};
  let usageDashboard=null;
  let densityFrame=null,densityMotion=null,densityProbe=null;
  const $=id=>root?.getElementById(id);
  const text=(id,value)=>{const e=$(id);if(e&&e.textContent!==String(value))e.textContent=String(value);};
  const conversationId=()=>{
    if(surface)return surface.conversationId(composer);
    // Nested agents need not change the main window route. Read only the
    // nearest owner of this exact composer, never a sidebar/global chat ID.
    const subpane=(composer?.box||composer?.row)?.closest('[data-media-drop-scope="subpane"]');
    const subpaneConvo=subpane?.querySelector('[data-testid="subagent-tab-conversation"][data-cascade-id],[data-testid="side-question-tab-conversation"][data-cascade-id]');
    const owner=(composer?.box||composer?.row)?.closest('[data-cascade-id]')||subpaneConvo;
    if(owner){
      const id=owner.getAttribute('data-cascade-id');
      if(GUID.test(id||''))return id;
      if(owner.getAttribute('data-testid')!=='conversation-view'||id!=='conversation')return null;
    }
    return location.pathname.match(/\/c\/([0-9a-f-]{36})/i)?.[1]||null;
  };
  function syncConversation(){
    const id=conversationId();
    if(id===lastConversation)return false;
    const prevConvo=lastConversation;
    if(prevConvo&&ttftState.convo===prevConvo)rememberTtft(ttftState);
    lastConversation=id;requestEpoch++;pending=false;refreshRequest=null;lastFetch=0;
    composerBusy=Boolean(composer&&isComposerStopVisible());
    ttftState=id&&ttftStates.has(id)?{...ttftStates.get(id)}:blankTtft(id);
    if(ttftState.phase==='hold'&&Date.now()>=ttftState.holdUntilMs){ttftState.phase='idle';ttftState.holdValue=null;ttftState.holdUntilMs=0;}
    clearTimeout(switchTimer);switchTimer=null;
    tpsSeries=[];tpsSeriesConvo=null;tpsChartHoverIdx=null;selectedModelKey=null;lastRenderedModelKey=null;
    odoLastText='';workHoverPhase='';cancelWorkAnims();
    stopDensityMotion();densityFrame=null;densityProbe=null;
    manualRequest=null;refreshBusy(false);
    const cachedRaw=id?convoCache.get(id)||null:null;
    const cachedSpeed=cachedRaw?{...cachedRaw,_cached:true}:null;
    const seedAcct=data&&(data.groups?.length||data.usage||data.quotaEstimate)?data:sharedAccount;
    const keepAccount=Boolean(seedAcct&&(seedAcct.groups?.length||seedAcct.usage||seedAcct.quotaEstimate));
    data=keepAccount?{...seedAcct,speed:cachedSpeed,sessionError:null}:{connection:'offline',groups:[],speed:cachedSpeed};
    if(keepAccount&&lastGlobalFullFetch>lastFullFetch)lastFullFetch=lastGlobalFullFetch;
    if(!keepAccount)group=null;
    if(cachedSpeed)seedTpsSeries(cachedSpeed);
    anchorTrack.el=null;anchorTrack.scanAt=0;anchorTrack.domDirty=true;
    hide({immediate:true});
    // Navigation has its own refresh budget. Show cached/history session info
    // immediately while debouncing heavy live trajectory RPCs across rapid clicks.
    const epoch=requestEpoch;
    const lightSwitch=keepAccount&&Date.now()-lastFullFetch<30000;
    if(!id){
      switchTimer=setTimeout(()=>{switchTimer=null;if(!disposed&&epoch===requestEpoch)refresh();},keepAccount?100:0);
    }else if(cachedSpeed){
      switchTimer=setTimeout(()=>{switchTimer=null;if(!disposed&&epoch===requestEpoch)refresh(false,{sessionOnly:lightSwitch});},140);
    }else if(!keepAccount){
      queueMicrotask(()=>{if(!disposed&&epoch===requestEpoch)refresh();});
    }else{
      queueMicrotask(()=>{
        if(disposed||epoch!==requestEpoch)return;
        void refresh(false,{preferCached:true,sessionOnly:lightSwitch}).then(res=>{
          if(disposed||epoch!==requestEpoch||res?.superseded)return;
          if(!res?.speed||res.speed.speedRefreshing){
            clearTimeout(switchTimer);
            switchTimer=setTimeout(()=>{switchTimer=null;if(!disposed&&epoch===requestEpoch)refresh(false,{sessionOnly:lightSwitch});},120);
          }
        });
      });
    }
    return true;
  }
  function localize(){
    attribute(node,'lang',language.language);
    for(const e of root.querySelectorAll('[data-i18n]')){const value=t(e.dataset.i18n);if(e.textContent!==value)e.textContent=value;}
    for(const e of root.querySelectorAll('[data-i18n-aria]'))attribute(e,'aria-label',t(e.dataset.i18nAria));
    for(const e of root.querySelectorAll('[data-i18n-aria][title]'))attribute(e,'title',t(e.dataset.i18nAria));
    for(const button of root.querySelectorAll('[data-language-choice]')){attribute(button,'aria-pressed',button.dataset.languageChoice===language.language);attribute(button,'data-save-failed',preferences.error);attribute(button,'title',preferences.error?t('languageSaveFailed'):button.textContent);}
    text('language-save-note',preferences.error?t('languageSaveFailed'):'');
    const zh=language.language==='zh-CN';
    text('usage-today-label',zh?'今日用量':'Today');text('usage-month-label',zh?'本月用量':'This month');
    text('usage-open-label',zh?'查看用量统计':'View token usage');
    if($('est-open-label'))text('est-open-label',t('estOpen'));
    renderNativeUsagePanel();
    updateGuide();
  }
  function stopDensityMotion(){
    const motion=densityMotion;densityMotion=null;
    if(!motion)return;
    for(const animation of motion.animations)animation.cancel();
    motion.stage.remove();delete node?.dataset.motion;
  }
  function densitySnapshot(previous){
    const pieces=new Map();
    for(const chip of root.querySelectorAll('.bar .chip'))for(const element of chip.children){
      if(!element.getClientRects().length)continue;
      const style=getComputedStyle(element);
      pieces.set(element,{rect:element.getBoundingClientRect(),opacity:1,font:style.font,color:style.color,icon:element.matches('svg,.context-ring')});
    }
    // Read interrupted copies before changing density. Reading them after the
    // final flex layout moves their parent would bake that shift into the new
    // start position and produce a visible jump on reversal.
    if(previous&&densityMotion)for(const [element,visual]of densityMotion.pieces){
      const piece=pieces.get(element)||densityMotion.sources.get(element);
      if(piece)pieces.set(element,{...piece,rect:visual.getBoundingClientRect(),opacity:Number(getComputedStyle(visual).opacity)});
    }
    return {pieces,rect:node.getBoundingClientRect(),model:composer.model,modelRect:previous?.model===composer.model?previous.modelRect:composer.model?.getBoundingClientRect(),row:composer.row};
  }
  function densityBounds(next){
    const row=next.row.getBoundingClientRect(),target=next.rect;
    let left=Math.max(row.left,composer.anchor?.getBoundingClientRect().right||0),right=Math.min(row.right,innerWidth);
    for(const control of document.querySelectorAll('button,[role="button"],a[href],input,select')){
      if(control===next.model||next.model?.contains(control)||control.contains(next.model))continue;
      const r=control.getBoundingClientRect();
      if(r.width<=0||r.height<=0||Math.min(target.bottom,r.bottom)-Math.max(target.top,r.top)<=1)continue;
      if(control.closest('[hidden],[inert]')||isTransientOverlay(control)||getComputedStyle(control).visibility==='hidden')continue;
      if(!next.row.parentElement.contains(control)){
        if(Math.min(right,r.right)-Math.max(left,r.left)<=0)continue;
        const x=(Math.max(left,r.left)+Math.min(right,r.right))/2,y=(Math.max(target.top,r.top)+Math.min(target.bottom,r.bottom))/2;
        const hit=document.elementFromPoint(x,y);
        if(hit!==control&&!control.contains(hit))continue;
      }
      if(r.right<=target.left+1)left=Math.max(left,r.right);
      else if(r.left>=target.right-1)right=Math.min(right,r.left);
      else return null;
    }
    return right-left>=target.width-2?{left,right}:null;
  }
  function clipDensityMotion(next){
    if(!densityMotion)return;
    const bounds=densityBounds(next);
    if(!bounds){stopDensityMotion();return;}
    // The ribbon follows its parent 1:1 while dragging. Keep its existing
    // compositor animation and clock; only crop to current safe host bounds.
    const stage=densityMotion.stage,r=stage.getBoundingClientRect();
    stage.style.clipPath=`inset(0px ${Math.max(0,r.right-bounds.right)}px 0px ${Math.max(0,bounds.left-r.left)}px)`;
  }
  function animateDensity(previous,next){
    // A narrow composer gives its space straight back to native controls. Only
    // inert visual copies move; the real icons immediately have safe hit boxes.
    // Copies share a clipped ribbon with the model selector's reveal, never the
    // send/mic/add controls. Neither flex widths nor host styles are animated.
    const interrupted=densityMotion;
    const modelOpacity=next.model?getComputedStyle(next.model).opacity:'1';
    stopDensityMotion();
    if(!Element.prototype.animate)return;
    const bounds=densityBounds(next);if(!bounds)return;
    const {left,right}=bounds,target=next.rect;
    const reduce=densityMedia.matches,duration=reduce?120:240;
    const stage=document.createElement('div');stage.className='density-stage';stage.inert=true;stage.setAttribute('aria-hidden','true');
    stage.style.cssText=`left:${left-target.left}px;top:0;width:${right-left}px;height:${target.height}px`;
    root.append(stage);
    const motion={stage,animations:[],pieces:new Map(),sources:new Map([...previous.pieces,...next.pieces])};densityMotion=motion;node.dataset.motion='density';
    const play=(element,frames,options={})=>{const animation=element.animate(frames,{duration,easing:densityEase,...options});motion.animations.push(animation);return animation;};
    for(const element of new Set([...previous.pieces.keys(),...next.pieces.keys()])){
      const from=previous.pieces.get(element),to=next.pieces.get(element),piece=to||from;
      const visual=element.cloneNode(true),end=to?.rect||from.rect;
      for(const part of [visual,...visual.querySelectorAll('*')])for(const attribute of [...part.attributes])if(attribute.name==='id'||attribute.name.startsWith('data-')||attribute.name.startsWith('aria-'))part.removeAttribute(attribute.name);
      const endX=Math.max(left,Math.min(right-end.width,end.left)),endY=end.top-target.top;
      visual.classList.add('density-piece');visual.style.cssText+=`;position:absolute;left:${endX-left}px;top:${endY}px;width:${end.width}px;height:${end.height}px;font:${piece.font};color:${piece.color};margin:0;pointer-events:none;display:block`;
      stage.append(visual);motion.pieces.set(element,visual);
      const start=from?.rect||end;
      const startX=Math.max(left,Math.min(right-start.width,start.left));
      const dx=reduce?0:startX-endX,dy=reduce?0:start.top-end.top;
      const startOpacity=from?.opacity??0,endOpacity=to?1:0;
      play(visual,[{transform:`translate(${dx}px,${dy}px)`,opacity:startOpacity},{transform:'translate(0,0)',opacity:endOpacity}],{fill:'both',...(piece.icon?{}:{duration:to?duration:80})});
      if(to)play(element,[{opacity:0},{opacity:0}],{fill:'both'});
    }
    // The host model name often goes from a caret to a full label as space is
    // returned. Let the outgoing labels leave before revealing that name.
    if(next.model&&previous.model===next.model&&(Math.abs(next.modelRect.width-previous.modelRect.width)>8||interrupted&&Number(modelOpacity)<.999)){
      play(next.model,[{opacity:interrupted?modelOpacity:0},{opacity:1}],{delay:reduce||interrupted?0:100,duration:reduce?120:interrupted?240:140,fill:'backwards'});
    }
    const finish=play(stage,[{opacity:1},{opacity:1}]);
    finish.onfinish=()=>{if(densityMotion===motion){stopDensityMotion();position();}};
  }
  function fit(){
    if(!node?.isConnected)return;
    // A modal owns input while open. Composer collision scans behind its
    // backdrop cannot improve its layout and can hide its hosting strip.
    if(usageDashboard?.isOpen){stopDensityMotion();return;}
    reserveNativeSpace();
    const bar=root.querySelector('.bar'),oldDensity=node.dataset.density,oldReady=node.dataset.layout==='ready';
    let previous=densityFrame;
    if(['compact','narrow','context-only'].some(c=>node.classList.contains(c)))node.classList.remove('compact','narrow','context-only');
    // Flex shrink alone does not constrain nowrap children or protect controls
    // positioned outside the flex flow (e.g. Agent Manager window buttons).
    const fits=()=>{
      const rect=node.getBoundingClientRect(),row=composer.row.getBoundingClientRect();
      const intersects=other=>Math.min(rect.right,other.right)-Math.max(rect.left,other.left)>1&&Math.min(rect.bottom,other.bottom)-Math.max(rect.top,other.top)>1;
      if(bar.scrollWidth>bar.clientWidth+2||rect.width<=0||rect.left< -1||rect.right>innerWidth+1||rect.top< -1||rect.bottom>innerHeight+1||rect.left<row.left-1||rect.right>row.right+1)return false;
      if(!nativeComfortable())return false;
      if(composer.kind==='subagent'&&intersects(composer.anchor.getBoundingClientRect()))return false;
      for(const control of document.querySelectorAll('button,[role="button"],a[href],input,select,[contenteditable="true"]')){
        if(control.closest?.('[data-ag-pulse-bar]'))continue;
        const other=control.getBoundingClientRect();
        if(other.width<=0||other.height<=0||!intersects(other))continue;
        if(control.closest('[hidden],[inert]')||isTransientOverlay(control)||getComputedStyle(control).visibility==='hidden')continue;
        // Scrolling messages can put clipped/covered links underneath the
        // fixed composer. Their rectangles alone are not a visible collision.
        // Always reserve local actions; other controls must actually paint at
        // the intersection (e.g. a floating jump-to-bottom button).
        if(composer.row.parentElement.contains(control))return false;
        const left=Math.max(rect.left,other.left),right=Math.min(rect.right,other.right),top=Math.max(rect.top,other.top),bottom=Math.min(rect.bottom,other.bottom);
        for(const [x,y]of [[(left+right)/2,(top+bottom)/2],[left+.5,top+.5],[right-.5,top+.5],[left+.5,bottom-.5],[right-.5,bottom-.5]]){
          const hit=document.elementFromPoint(x,y);
          if(hit===control||control.contains(hit))return false;
        }
      }
      return true;
    };
    let safe=fits();
    const rowWidth=composer.row.getBoundingClientRect().width;
    const probeKey=()=>node.style.cssText.replace(/--pulse-native-room:[^;]+;?/g,'')+'|'+language.language+'|'+lastConversation+'|'+bar.textContent+'|'+$('dot').className+'|'+getComputedStyle(composer.row).gap+'|'+Array.from(composer.row.querySelectorAll('button,[role="button"],a[href],input,select')).filter(c=>c!==composer.model&&!c.contains(composer.model)).map(c=>c.getBoundingClientRect().width).join(',');
    if(oldDensity==='icons'){
      const key=probeKey();
      // Twelve pixels of recovery headroom prevents threshold chatter. Shrinking
      // or scrolling in icon mode never toggles back to full just to measure it.
      if(!densityProbe||key!==densityProbe.key||rowWidth>=densityProbe.width+12){
        previous=densitySnapshot(previous);node.classList.remove('icons-only');safe=fits();
        if(!safe){node.classList.add('icons-only');safe=fits();densityProbe={key,width:rowWidth};}
        else densityProbe=null;
      }
    }else if(!safe){
      previous=densitySnapshot(previous);node.classList.add('icons-only');safe=fits();densityProbe={key:probeKey(),width:rowWidth};
    }
    node.dataset.density=node.classList.contains('icons-only')?'icons':'full';
    const state=safe?'ready':'blocked';
    if(node.dataset.layout!==state){node.dataset.layout=state;node.inert=!safe;if(!safe)hide();}
    const changed=safe&&oldReady&&previous?.row===composer.row&&oldDensity!==node.dataset.density;
    const next=changed?densitySnapshot():{rect:node.getBoundingClientRect(),model:composer.model,modelRect:composer.model?.getBoundingClientRect(),row:composer.row};
    if(changed)animateDensity(previous,next);
    else if(!safe||previous?.row!==composer.row||previous?.model!==composer.model)stopDensityMotion();
    else if(densityMotion)clipDensityMotion(next);
    densityFrame=next;
    if(composer?.row?.isConnected){
      const rr=composer.row.getBoundingClientRect();
      lastComposerRowRect={left:rr.left,top:rr.top,width:rr.width,height:rr.height};
    }else lastComposerRowRect=null;
    updateGuide();
    syncAnchorTrackingLoop();
  }
  function captureNative(found){
    const branch=found.branch,r=branch.getBoundingClientRect();
    const baseline={height:r.height,icons:Array.from(branch.querySelectorAll('svg')).map(icon=>({icon,width:icon.getBoundingClientRect().width})),reserve:0};
    if(found.kind==='ide')baseline.reserve=surface.nativeReserve(found);
    if(found.kind==='subagent'){
      const badge=found.anchor,style=getComputedStyle(badge);
      // Summed glyph fragments recover intrinsic text width even if the host
      // is already wrapping the badge when we first attach.
      const textWidth=badgeTextRects(badge).reduce((sum,rect)=>sum+rect.width,0);
      const iconWidth=badge.querySelector('svg')?.getBoundingClientRect().width||0;
      const natural=textWidth+Math.max(iconWidth,12)+(parseFloat(style.columnGap)||0)+(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
      baseline.reserve=Math.ceil(Math.max(badge.getBoundingClientRect().width,natural)+badge.getBoundingClientRect().left-r.left+(parseFloat(getComputedStyle(branch).paddingRight)||0));
    }
    return baseline;
  }
  function nativeComfortable(){
    const baseline=composer.native;
    if(!baseline)return true;
    if(composer.branch.getBoundingClientRect().height>baseline.height+1)return false;
    if(baseline.icons.some(({icon,width})=>icon.isConnected&&icon.getBoundingClientRect().width<width-.5))return false;
    if(composer.kind==='ide'&&composer.branch.getBoundingClientRect().width<baseline.reserve-1)return false;
    if(composer.kind==='subagent'){
      if(composer.branch.getBoundingClientRect().width<baseline.reserve-1)return false;
      const lines=new Set(badgeTextRects(composer.anchor).map(r=>Math.round(r.top)));
      if(lines.size>1)return false;
    }
    return true;
  }
  function reserveNativeSpace(){
    if(!['subagent','ide'].includes(composer.kind)){if(node.style.getPropertyValue('--pulse-native-room'))node.style.removeProperty('--pulse-native-room');if(node.classList.contains('native-no-room'))node.classList.remove('native-no-room');return;}
    const row=composer.row,style=getComputedStyle(row),siblings=Array.from(row.children).filter(e=>e!==node&&e!==composer.branch&&e.getClientRects().length);
    const room=row.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0)-composer.native.reserve-siblings.reduce((sum,e)=>{const s=getComputedStyle(e);return sum+e.getBoundingClientRect().width+(parseFloat(s.marginLeft)||0)+(parseFloat(s.marginRight)||0);},0)-(parseFloat(style.columnGap)||0)*(siblings.length+1)-10;
    const width=`${Math.max(0,Math.floor(room))}px`;if(node.style.getPropertyValue('--pulse-native-room')!==width)node.style.setProperty('--pulse-native-room',width);
    // A hidden ribbon must release its flex space as well as its hit targets.
    // The budget is independent of our own rectangle, so it recovers directly
    // when the sidebar is closed, without probing the native badge each frame.
    node.classList.toggle('native-no-room',room<76);
  }
  function scheduleLayout(throttled=false){
    const isThrottled=throttled===true;
    if(layoutFrame!==null)return;
    if(isThrottled&&node?.isConnected&&composer?.row?.isConnected){
      const wait=120-(Date.now()-lastLayoutAt);
      if(wait>0){
        if(layoutThrottleTimer===null)layoutThrottleTimer=setTimeout(()=>{layoutThrottleTimer=null;scheduleLayout(false);},wait);
        return;
      }
    }
    if(layoutThrottleTimer!==null){clearTimeout(layoutThrottleTimer);layoutThrottleTimer=null;}
    layoutFrame=requestAnimationFrame(()=>{layoutFrame=null;lastLayoutAt=Date.now();if(!composer?.row?.isConnected){reconcileBars();return;}fit();position();});
  }
  function observeComposer(){
    resizeObserver?.disconnect();
    resizeObserver??=new ResizeObserver(scheduleLayout);
    for(const element of new Set([node,composer.row,composer.row.parentElement,composer.branch,composer.editor]))resizeObserver.observe(element);
  }
  function closeGroup(){for(const e of root?.querySelectorAll('.group-menu')||[])e.hidden=true;for(const e of root?.querySelectorAll('.group-trigger')||[])e.setAttribute('aria-expanded','false');groupMenu=null;}
  // Pointer clicks and dialog focus restoration leave buttons focused after
  // the pointer departs. Only keyboard-visible focus keeps a card engaged.
  // The explicit first-use action moves focus into language choices. Keep
  // that guided destination available until the user chooses or leaves it.
  const cardEngaged=()=>Boolean((cardPinned&&cardName)||root?.activeElement?.matches(':focus-visible')||(guideOpened&&!guideDismissed&&cardName==='context'&&root?.activeElement?.matches('[data-language-choice]'))||groupMenu||node?.matches(':hover')||root?.querySelector('.card:not([hidden]):not([data-exit-ghost]):hover'));
  function cardVisibility(element,visible){
    if(!element)return;
    if(visible){hidden(element,false);if(element.isConnected&&element.hasAttribute('popover')&&!element.matches(':popover-open'))element.showPopover();}
    else {if(element.isConnected&&element.hasAttribute('popover')&&element.matches(':popover-open'))element.hidePopover();hidden(element,true);}
  }
  function zeroShadow(s){
    if(!s||s==='none')return 'none';
    return s.replace(/rgba?\(([^)]+)\)/g,(_,inner)=>{
      const p=inner.split(/[\s,/]+/).filter(Boolean);
      return p.length>=3?`rgba(${p[0]}, ${p[1]}, ${p[2]}, 0)`:'rgba(0, 0, 0, 0)';
    });
  }
  function popoverFrames(el,anchorBtn,blurPx,direction='open',minScale=0.62){
    const r=el.getBoundingClientRect();
    const ar=anchorBtn?.isConnected?anchorBtn.getBoundingClientRect():null;
    const above=el.dataset.side!=='below';
    const ax=ar&&r.width>0?Math.max(14,Math.min(r.width-14,(ar.left+ar.width/2)-r.left)):r.width/2;
    const oy=above?`${(r.height+8).toFixed(1)}px`:'-8px';
    const origin=`${ax.toFixed(1)}px ${oy}`;
    const dy=above?14:-14;
    const restSh=getComputedStyle(el).boxShadow;
    const clearSh=zeroShadow(restSh);
    const closed={transformOrigin:origin,opacity:0,transform:`translate3d(0,${dy}px,0) scale(${minScale})`,backdropFilter:'blur(0px)',webkitBackdropFilter:'blur(0px)',boxShadow:clearSh};
    const open={transformOrigin:origin,opacity:1,transform:'translate3d(0,0,0) scale(1)',backdropFilter:`blur(${blurPx}px)`,webkitBackdropFilter:`blur(${blurPx}px)`,boxShadow:restSh};
    if(direction==='open'){
      const midScale=minScale+(1-minScale)*0.45;
      const midDy=dy*0.55;
      return [
        closed,
        {offset:0.22,transformOrigin:origin,opacity:0.75,transform:`translate3d(0,${midDy.toFixed(2)}px,0) scale(${midScale.toFixed(4)})`},
        open,
      ];
    }
    const midScale=1-(1-minScale)*0.68;
    const midDy=dy*0.68;
    return [
      open,
      {offset:0.42,transformOrigin:origin,opacity:0.74,transform:`translate3d(0,${midDy.toFixed(2)}px,0) scale(${midScale.toFixed(4)})`},
      closed,
    ];
  }
  function buildMorphFrames(fromRect,toRect,{fromRadius=7,toRadius=13,restShadow='none',blurPx=16,direction='open'}={}){
    if(!fromRect||!toRect||fromRect.width<6||fromRect.height<6||toRect.width<20||toRect.height<20)return null;
    const steps=16;
    const sx0=Math.max(0.05,fromRect.width/toRect.width);
    const sy0=Math.max(0.04,fromRect.height/toRect.height);
    const dx0=fromRect.left-toRect.left;
    const dy0=fromRect.top-toRect.top;
    const clearSh=zeroShadow(restShadow);
    const shellFrames=[],bodyFrames=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps;
      const p=direction==='open'?t:1-t;
      const cx=sx0+(1-sx0)*p;
      const cy=sy0+(1-sy0)*p;
      const tx=dx0*(1-p);
      const ty=dy0*(1-p);
      const rad=fromRadius+(toRadius-fromRadius)*p;
      const shellOp=direction==='open'?Math.min(1,0.25+p*0.95):(p<0.24?p/0.24:1);
      const sf={
        offset:t,
        transformOrigin:'0 0',
        transform:`translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${cx.toFixed(5)},${cy.toFixed(5)})`,
        borderRadius:`${(rad/cx).toFixed(2)}px / ${(rad/cy).toFixed(2)}px`,
        opacity:Number(shellOp.toFixed(4)),
      };
      if(i===0){
        sf.boxShadow=direction==='open'?clearSh:restShadow;
        sf.backdropFilter=direction==='open'?'blur(0px)':`blur(${blurPx}px)`;
        sf.webkitBackdropFilter=sf.backdropFilter;
      }else if(i===steps){
        sf.boxShadow=direction==='open'?restShadow:clearSh;
        sf.backdropFilter=direction==='open'?`blur(${blurPx}px)`:'blur(0px)';
        sf.webkitBackdropFilter=sf.backdropFilter;
      }
      shellFrames.push(sf);
      const u=Math.min(1,Math.max(cx,cy));
      const bodyOp=Math.max(0,Math.min(1,(p-0.1)/0.75));
      bodyFrames.push({
        offset:t,
        transformOrigin:'0 0',
        transform:`scale(${(u/cx).toFixed(5)},${(u/cy).toFixed(5)})`,
        opacity:Number(bodyOp.toFixed(4)),
      });
    }
    return {shellFrames,bodyFrames};
  }
  function clearExitStage(){
    for(const item of activeExitItems){item.anim?.cancel();item.bodyAnim?.cancel();item.ghost?.remove();}
    activeExitItems.clear();
    const stage=$('exit-stage');
    if(stage)cardVisibility(stage,false);
  }
  function playExitGhost(sourceEl,keyframes,options,bodyKeyframes=null){
    if(disposed||!node?.isConnected||densityMedia.matches||!sourceEl?.animate)return;
    const stage=$('exit-stage');
    if(!stage?.isConnected)return;
    const r=sourceEl.getBoundingClientRect();
    if(r.width<6||r.height<6)return;
    const ghost=sourceEl.cloneNode(true);
    for(const grad of ghost.querySelectorAll('#ag-tps-grad'))grad.id='ag-tps-grad-exit';
    for(const poly of ghost.querySelectorAll('[fill="url(#ag-tps-grad)"]'))poly.setAttribute('fill','url(#ag-tps-grad-exit)');
    ghost.removeAttribute('id');ghost.removeAttribute('popover');
    for(const child of ghost.querySelectorAll('[id],[popover]')){
      if(child.id!=='ag-tps-grad-exit')child.removeAttribute('id');
      child.removeAttribute('popover');
    }
    ghost.hidden=false;
    ghost.dataset.exitGhost='1';
    ghost.style.cssText+=`;display:block!important;position:fixed!important;left:${r.left}px!important;top:${r.top}px!important;bottom:auto!important;width:${r.width}px!important;height:${r.height}px!important;max-height:none!important;margin:0!important;pointer-events:none!important;overflow:hidden!important;`;
    cardVisibility(stage,true);
    stage.append(ghost);
    const entry={ghost,anim:null,bodyAnim:null};
    activeExitItems.add(entry);
    const cleanup=()=>{
      if(!activeExitItems.has(entry))return;
      activeExitItems.delete(entry);
      entry.bodyAnim?.cancel();
      ghost.remove();
      if(!activeExitItems.size&&stage.isConnected)cardVisibility(stage,false);
    };
    try{
      const bodyEl=bodyKeyframes?ghost.querySelector('.card-body'):null;
      if(bodyEl?.animate)entry.bodyAnim=bodyEl.animate(bodyKeyframes,options);
      entry.anim=ghost.animate(keyframes,options);
      entry.anim.onfinish=cleanup;
      entry.anim.oncancel=cleanup;
    }catch{cleanup();}
  }
  function hideMini({immediate=false}={}){
    const prev=miniName;
    miniName=null;
    miniAnim?.cancel();miniAnim=null;
    if(!immediate&&prev){
      const prevEl=$(`${prev}-mini`);
      if(prevEl&&!prevEl.hidden){
        const frames=popoverFrames(prevEl,root?.querySelector(`[data-card="${prev}"]`),12,'close',0.68);
        playExitGhost(prevEl,frames,{duration:POPOVER_MS,easing:MOTION_EASE});
      }
    }
    for(const el of root?.querySelectorAll('.mini-card:not([data-exit-ghost])')||[])cardVisibility(el,false);
    updateGuide();
  }
  function showMini(name){
    if(disposed||!node?.isConnected||usageDashboard?.isOpen||node.dataset.layout==='blocked'||cardName)return;
    const mini=$(`${name}-mini`);if(!mini)return;
    const prev=miniName;
    const entering=prev!==name||mini.hidden;
    if(prev&&prev!==name){
      const prevEl=$(`${prev}-mini`);
      if(prevEl&&!prevEl.hidden){
        playExitGhost(prevEl,popoverFrames(prevEl,root?.querySelector(`[data-card="${prev}"]`),12,'close',0.68),{duration:POPOVER_MS,easing:MOTION_EASE});
        cardVisibility(prevEl,false);
      }
    }
    miniName=name;
    for(const el of root.querySelectorAll('.mini-card:not([data-exit-ghost])'))cardVisibility(el,el.id===`${name}-mini`);
    if(name==='speed')updateLiveTiming();
    updateGuide();
    positionMini();
    if(entering&&!densityMedia.matches&&mini.animate){
      miniAnim?.cancel();
      const frames=popoverFrames(mini,root?.querySelector(`[data-card="${name}"]`),12,'open',0.68);
      miniAnim=mini.animate(frames,{duration:POPOVER_MS,easing:MOTION_EASE});
    }
  }
  function positionMini(){
    if(!miniName)return;
    const mini=$(`${miniName}-mini`),button=root?.querySelector(`[data-card="${miniName}"]`);
    if(!mini||mini.hidden||!button)return;
    const rect=button.getBoundingClientRect(),width=Math.min(miniName==='context'?184:198,window.innerWidth-24);
    style(mini,'width',`${width}px`);
    style(mini,'left',`${Math.min(window.innerWidth-width-12,Math.max(12,rect.left+rect.width/2-width/2))}px`);
    const roomAbove=rect.top-16,roomBelow=window.innerHeight-rect.bottom-16;
    const height=mini.offsetHeight||44;
    const useAbove=height<=roomAbove||roomAbove>=roomBelow;
    style(mini,'top',`${Math.max(12,useAbove?rect.top-height-8:rect.bottom+8)}px`);
    attribute(mini,'data-side',useAbove?'above':'below');
  }
  function stopCardAnim(){
    cardAnim?.cancel();cardAnim=null;
    cardBodyAnim?.cancel();cardBodyAnim=null;
    if(cardAnimEl){delete cardAnimEl.dataset.animating;cardAnimEl=null;}
    cardPositionDeferred=false;
  }
  function animateCardEntry(card,name,fromRect=null,fromRadius=7){
    if(!card||densityMedia.matches||!card.animate)return;
    stopCardAnim();
    card.dataset.animating='1';
    cardAnimEl=card;
    const attach=(anim)=>{
      cardAnim=anim;
      const restore=(finished)=>{
        if(cardAnim!==anim)return;
        const shouldReposition=finished&&!disposed&&cardName===name&&(cardPositionDeferred||card.scrollHeight+card.offsetHeight-card.clientHeight>parseFloat(card.style.maxHeight||'0')+1);
        cardAnim=null;cardBodyAnim=null;cardPositionDeferred=false;
        if(cardAnimEl===card)cardAnimEl=null;
        delete card.dataset.animating;
        if(shouldReposition)position();
        if(finished&&!disposed&&cardName===name&&(name==='live-work'||name==='speed')){
          const tl=$(name==='live-work'?'lw-trace-list':'work-trace-list');
          if(tl&&tl._stickBottom!==false)tl.scrollTop=tl.scrollHeight;
        }
      };
      anim.onfinish=()=>restore(true);
      anim.oncancel=()=>restore(false);
    };
    if(fromRect){
      const toRect=card.getBoundingClientRect();
      const restSh=getComputedStyle(card).boxShadow;
      const m=buildMorphFrames(fromRect,toRect,{fromRadius,toRadius:13,restShadow:restSh,blurPx:16,direction:'open'});
      if(m){
        const bodyEl=card.querySelector('.card-body');
        if(bodyEl?.animate)cardBodyAnim=bodyEl.animate(m.bodyFrames,{duration:MORPH_MS,easing:MOTION_EASE});
        attach(card.animate(m.shellFrames,{duration:MORPH_MS,easing:MOTION_EASE}));
        return;
      }
    }
    const cardAnchorEl=name=>{
      if(name==='live-work'){
        const pill=$('live-anchor-pill');
        if(pill){
          const r=pill.getBoundingClientRect();
          if(r.width>0&&r.height>0)return pill;
        }
        return root?.querySelector('[data-card="speed"]')||null;
      }
      return root?.querySelector(`[data-card="${name}"]`)||null;
    };
    const anchorBtn=cardAnchorEl(name);
    attach(card.animate(popoverFrames(card,anchorBtn,16,'open'),{duration:POPOVER_MS,easing:MOTION_EASE}));
  }
  function hide({keepWarm=false,immediate=false}={}){
    clearTimeout(openTimer);openTimer=null;
    clearTimeout(hoverTimer);hoverTimer=null;
    if(!keepWarm)warmUntil=0;
    stopCardAnim();
    const prevName=cardName;
    if(prevName==='speed')selectedModelKey=null;
    cardPinned=false;
    if(immediate)clearExitStage();
    hideMini({immediate});
    if(!immediate&&prevName){
      const activeCard=$(`${prevName}-card`);
      if(activeCard&&!activeCard.hidden){
        const anchorBtn=prevName==='live-work'?null:root?.querySelector(`[data-card="${prevName}"]`);
        const fromRect=activeCard.getBoundingClientRect();
        const chipRect=prevName==='live-work'?(activeCard._lastAnchorRect||null):anchorBtn?.getBoundingClientRect();
        const restSh=getComputedStyle(activeCard).boxShadow;
        const m=chipRect?buildMorphFrames(chipRect,fromRect,{fromRadius:prevName==='live-work'?9:6,toRadius:13,restShadow:restSh,blurPx:16,direction:'close'}):null;
        if(m)playExitGhost(activeCard,m.shellFrames,{duration:MORPH_MS,easing:MOTION_EASE},m.bodyFrames);
        else playExitGhost(activeCard,popoverFrames(activeCard,anchorBtn,16,'close'),{duration:POPOVER_MS,easing:MOTION_EASE});
      }
    }
    changingCards=true;
    try{closeGroup();cardName=null;for(const e of root?.querySelectorAll('[data-card]')||[])e.setAttribute('aria-expanded','false');for(const e of root?.querySelectorAll('.card:not([data-exit-ghost])')||[])cardVisibility(e,false);if(immediate)cardVisibility($('live-anchor-pill'),false);}
    finally{changingCards=false;}
    updateGuide({immediate});
    if(!immediate)positionAnchorPill();
    syncAnchorTrackingLoop();
  }
  function show(name,{pinned=false,morphFrom=null,morphFromRadius=7}={}){
    if(disposed||!node?.isConnected||changingCards||usageDashboard?.isOpen||node.dataset.layout==='blocked')return;
    const entering=cardName!==name;
    const prevName=cardName;
    if(entering){stopCardAnim();closeGroup();}
    clearTimeout(hoverTimer);hoverTimer=null;
    clearTimeout(openTimer);openTimer=null;
    clearExitStage();
    if(entering&&prevName){
      const prevCard=$(`${prevName}-card`);
      if(prevCard&&!prevCard.hidden){
        const prevBtn=prevName==='live-work'?null:root?.querySelector(`[data-card="${prevName}"]`);
        const fromRect=prevCard.getBoundingClientRect();
        const chipRect=prevName==='live-work'?(prevCard._lastAnchorRect||null):prevBtn?.getBoundingClientRect();
        const restSh=getComputedStyle(prevCard).boxShadow;
        const m=chipRect?buildMorphFrames(chipRect,fromRect,{fromRadius:prevName==='live-work'?9:6,toRadius:13,restShadow:restSh,blurPx:16,direction:'close'}):null;
        if(m)playExitGhost(prevCard,m.shellFrames,{duration:MORPH_MS,easing:MOTION_EASE},m.bodyFrames);
        else playExitGhost(prevCard,popoverFrames(prevCard,prevBtn,16,'close'),{duration:POPOVER_MS,easing:MOTION_EASE});
      }
    }
    hideMini({immediate:true});
    cardPinned=Boolean(pinned);
    cardName=name;warmUntil=0;
    if(name==='live-work'&&morphFrom&&morphFrom.width>0){const lwCard=$('live-work-card');if(lwCard)lwCard._lastAnchorRect=morphFrom;}
    for(const e of root.querySelectorAll('[data-card]'))e.setAttribute('aria-expanded',String(e.dataset.card===name));
    changingCards=true;
    try{for(const e of root.querySelectorAll('.card:not([data-exit-ghost])'))cardVisibility(e,e.id===`${name}-card`);}
    finally{changingCards=false;}
    if(name==='speed'){renderTpsChart();updateLiveTiming();}
    else if(name==='live-work'){updateLiveTiming();}
    updateGuide();
    position();
    syncAnchorTrackingLoop();
    if(entering&&(name==='live-work'||name==='speed')){
      const tl=$(name==='live-work'?'lw-trace-list':'work-trace-list');
      if(tl){tl._stickBottom=true;tl.scrollTop=tl.scrollHeight;}
    }
    if(entering)animateCardEntry($(`${name}-card`),name,morphFrom,morphFromRadius);
  }
  function hoverChip(name){
    clearTimeout(hoverTimer);hoverTimer=null;
    if(cardName)return;
    if(isWarm()){
      clearTimeout(openTimer);openTimer=null;
      showMini(name);
    }else{
      clearTimeout(openTimer);
      const anchor=node,chip=root?.querySelector(`[data-card="${name}"]`),editor=composer?.editor,conversation=conversationId();
      openTimer=setTimeout(()=>{
        openTimer=null;
        // A host route/composer replacement can detach the chip without a
        // pointerleave. Never show a stale or disconnected top-layer popover.
        if(disposed||node!==anchor||!anchor?.isConnected||!chip?.isConnected||!chip.matches(':hover')||composer?.editor!==editor||conversationId()!==conversation||cardName)return;
        showMini(name);
      },HOVER_DELAY);
    }
  }
  function leaveChip(name){
    clearTimeout(openTimer);openTimer=null;
    if(miniName===name){
      warmUntil=Date.now()+WARM_WINDOW;
      clearTimeout(hoverTimer);
      hoverTimer=setTimeout(()=>{
        hoverTimer=null;
        if(miniName&&!root?.querySelector(`[data-card="${miniName}"]`)?.matches(':hover'))hideMini();
      },LEAVE_DELAY);
    }
  }
  function scheduleHide(){
    clearTimeout(openTimer);openTimer=null;
    clearTimeout(hoverTimer);hoverTimer=null;
    if(miniName){
      warmUntil=Date.now()+WARM_WINDOW;
      hoverTimer=setTimeout(()=>{hoverTimer=null;if(!node?.matches(':hover'))hideMini();},LEAVE_DELAY);
    }
    if(cardPinned&&cardName)return;
    // Measure the warm window from pointer departure, not the later hide.
    if(cardName){
      warmUntil=Date.now()+WARM_WINDOW;
      hoverTimer=setTimeout(()=>{hoverTimer=null;if(!cardEngaged())hide({keepWarm:true});},LEAVE_DELAY);
    }
  }
  function position(){
    positionGuide();
    positionMini();
    positionAnchorPill();
    if(!cardName)return;
    const card=$(`${cardName}-card`);
    if(!card)return;
    let rect=null;
    if(cardName==='live-work'){
      const pill=$('live-anchor-pill');
      const pr=pill&&!pill.hidden?pill.getBoundingClientRect():null;
      if(pr&&pr.width>0&&pr.height>0){rect=pr;card._lastAnchorRect=pr;}
      else if(card._lastAnchorRect?.width>0)rect=card._lastAnchorRect;
      else rect=root.querySelector('[data-card="speed"]')?.getBoundingClientRect()||null;
    }else{
      rect=root.querySelector(`[data-card="${cardName}"]`)?.getBoundingClientRect()||null;
    }
    if(!rect)return;
    if(card.dataset.animating==='1'){cardPositionDeferred=true;return;}
    const width=Math.min(cardName==='speed'||cardName==='live-work'?332:310,window.innerWidth-24);style(card,'width',`${width}px`);
    const roomAbove=rect.top-21,roomBelow=window.innerHeight-rect.bottom-21;
    style(card,'left',`${Math.min(window.innerWidth-width-12,Math.max(12,rect.left+rect.width/2-width/2))}px`);
    // scrollHeight includes clipped content. Expanding maxHeight to measure it
    // on every poll used to reset scrollTop and then shrink the card again.
    const height=card.scrollHeight+card.offsetHeight-card.clientHeight;
    const useAbove=height<=roomAbove || roomAbove>=roomBelow;
    const maxH=Math.max(80,useAbove?roomAbove:roomBelow);
    style(card,'max-height',`${maxH}px`);
    style(card,'overflow-x','hidden');
    if((!workPanelAnim&&!tracePanelAnim)||cardName!=='speed'){
      style(card,'overflow-y',height>maxH+1?'auto':'hidden');
    }
    if(useAbove){
      style(card,'top','auto');
      style(card,'bottom',`${Math.max(12,Math.round(window.innerHeight-rect.top+9))}px`);
    }else{
      style(card,'bottom','auto');
      style(card,'top',`${Math.max(12,Math.round(rect.bottom+9))}px`);
    }
    attribute(card,'data-side',useAbove?'above':'below');
  }
  function hostTextRect(el){
    try{
      const range=document.createRange();
      range.selectNodeContents(el);
      const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
      if(rects.length)return rects[rects.length-1];
      const rb=range.getBoundingClientRect();
      if(rb.width>0&&rb.height>0)return rb;
    }catch{}
    return el.getBoundingClientRect();
  }
  function isHostShimmerEl(el,cs){
    const bgClip=`${cs.webkitBackgroundClip||''} ${cs.backgroundClip||''}`;
    if(bgClip.includes('text')&&/gradient/i.test(cs.backgroundImage||''))return true;
    const maskImg=cs.webkitMaskImage||cs.maskImage||'';
    const animRunning=(cs.animationName&&cs.animationName!=='none'&&cs.animationIterationCount==='infinite')
      ||Boolean(el.getAnimations?.().some(a=>a.playState==='running'));
    if(/gradient/i.test(maskImg)&&animRunning)return true;
    if(typeof el.className==='string'&&/\b(?:shimmer|text-shimmer|animate-shimmer|shimmer-text|wave-text)\b/i.test(el.className))return true;
    if(animRunning&&el.tagName!=='BUTTON'&&!el.querySelector('svg')&&/shimmer|wave|pulse|shine|glint|sweep|gradient|loading|blink/i.test(cs.animationName||''))return true;
    return false;
  }
  function hostOverlayIntersects(left,top,w,h){
    const right=left+w,bottom=top+h;
    for(const ov of document.querySelectorAll('[data-base-ui-portal],[role="menu"],[role="listbox"],[role="dialog"],[data-radix-popper-content-wrapper],[data-ag-pulse-usage-popup],[popover]:popover-open')){
      if(ov===node||node?.contains(ov))continue;
      const boxes=ov.matches('[data-base-ui-portal]')?[...ov.children]:[ov];
      for(const el of boxes){
        if(!(el instanceof Element)||el.hidden||el.closest('[hidden],[inert]'))continue;
        const r=el.getBoundingClientRect();
        if(r.width<=0||r.height<=0)continue;
        if(r.right>left&&r.left<right&&r.bottom>top&&r.top<bottom)return true;
      }
    }
    return false;
  }
  function isHostAnchorOccluded(hostEl,hr){
    const x=Math.max(0,Math.min(window.innerWidth-1,hr.left+Math.min(20,hr.width/2)));
    const y=Math.max(0,Math.min(window.innerHeight-1,hr.top+hr.height/2));
    const hit=document.elementFromPoint(x,y);
    if(!hit||hit===hostEl||hostEl.contains(hit)||hit.contains(hostEl)||hit===node||node?.contains(hit))return false;
    return true;
  }
  function shouldTrackAnchor(){
    if(disposed||document.hidden||cardName||usageDashboard?.isOpen)return false;
    if(!node?.isConnected||node.dataset.layout!=='ready'||node.style.visibility==='hidden')return false;
    const lt=data?.speed?.liveTiming;
    return Boolean(lt?.isRunning||ttftState.phase==='waiting');
  }
  function stopAnchorTrackingLoop(){
    if(anchorTrack.rafId!==null){cancelAnimationFrame(anchorTrack.rafId);anchorTrack.rafId=null;}
  }
  function syncAnchorTrackingLoop(){
    if(!shouldTrackAnchor()){stopAnchorTrackingLoop();return;}
    if(anchorTrack.rafId!==null)return;
    const step=()=>{
      anchorTrack.rafId=null;
      if(!shouldTrackAnchor()){
        const pill=$('live-anchor-pill');
        if(pill&&!pill.hidden)cardVisibility(pill,false);
        return;
      }
      positionAnchorPill();
      if(shouldTrackAnchor())anchorTrack.rafId=requestAnimationFrame(step);
    };
    anchorTrack.rafId=requestAnimationFrame(step);
  }
  function resolveTrackedWorkingRect(now){
    let el=anchorTrack.el,er=null,txt='';
    const cbox=composer?.box?.isConnected?composer.box:(composer?.row?.parentElement?.isConnected?composer.row.parentElement:composer?.row);
    if(!cbox?.isConnected)return null;
    const boxTop=cbox.getBoundingClientRect().top;
    if(boxTop<=40)return null;
    const rescanBudget=el?(anchorTrack.domDirty?1400:2500):(anchorTrack.domDirty?600:1200);
    if(el&&el.isConnected){
      txt=(el.textContent||'').trim();
      if(txt.length>=2&&txt.length<=140&&!el.closest('[hidden],[inert]')){
        er=el.getBoundingClientRect();
        if(er.width>0&&er.height>0&&er.height<=54&&er.top>=16&&er.bottom<=boxTop+6){
          if(txt!==anchorTrack.textKey&&!HOST_STATUS_RE.test(txt)&&!isHostShimmerEl(el,getComputedStyle(el))){
            el=null;er=null;
          }
        }else{el=null;er=null;}
      }else{el=null;er=null;}
    }else{
      el=null;
    }
    if(!el){
      if(now-anchorTrack.scanAt<rescanBudget)return null;
      anchorTrack.scanAt=now;
      anchorTrack.domDirty=false;
      el=findHostWorkingEl(cbox,boxTop);
      if(!el){anchorTrack.el=null;return null;}
      er=el.getBoundingClientRect();
      txt=(el.textContent||'').trim();
    }
    if(el!==anchorTrack.el||txt!==anchorTrack.textKey||Math.abs(er.width-anchorTrack.elW)>0.5||Math.abs(er.height-anchorTrack.elH)>0.5){
      const tr=hostTextRect(el);
      anchorTrack.el=el;
      anchorTrack.textKey=txt;
      anchorTrack.elW=er.width;
      anchorTrack.elH=er.height;
      anchorTrack.dxL=tr.left-er.left;
      anchorTrack.dyT=tr.top-er.top;
      anchorTrack.tw=tr.width;
      anchorTrack.th=tr.height;
    }
    const left=er.left+anchorTrack.dxL,top=er.top+anchorTrack.dyT;
    return {
      hostEl:el,
      hr:{left,top,right:left+anchorTrack.tw,bottom:top+anchorTrack.th,width:anchorTrack.tw,height:anchorTrack.th},
    };
  }
  function positionAnchorPill(forceScan=false){
    const pill=$('live-anchor-pill');
    if(!pill)return;
    if(!shouldTrackAnchor()){
      cardVisibility(pill,false);
      stopAnchorTrackingLoop();
      return;
    }
    const now=performance.now();
    if(forceScan===true)anchorTrack.scanAt=0;
    const tracked=resolveTrackedWorkingRect(now);
    if(!tracked){cardVisibility(pill,false);return;}
    const {hostEl,hr}=tracked;
    if(now-anchorTrack.occAt>=120||Math.abs(hr.left-anchorTrack.occX)>5||Math.abs(hr.top-anchorTrack.occY)>5){
      anchorTrack.occAt=now;
      anchorTrack.occX=hr.left;
      anchorTrack.occY=hr.top;
      anchorTrack.occluded=isHostAnchorOccluded(hostEl,hr);
    }
    if(anchorTrack.occluded){cardVisibility(pill,false);return;}
    const act=data?.speed?.liveActivity;
    const nextStage=act?.stage||(ttftState.phase==='waiting'?'wait':'');
    if(nextStage)attribute(pill,'data-stage',nextStage);
    const pillTxt=$('live-anchor-text')?.textContent||'';
    const pKey=`${pillTxt}|${nextStage}`;
    const wasHidden=pill.hidden;
    let pw=anchorTrack.pillW||pill._lastW||180;
    let ph=anchorTrack.pillH||pill._lastH||24;
    const place=(w,h)=>{
      const fitsRight=hr.right+8+w<=window.innerWidth-12;
      const left=fitsRight?Math.max(12,hr.right+8):Math.max(12,Math.min(window.innerWidth-w-12,hr.left));
      const top=fitsRight?Math.max(10,Math.min(window.innerHeight-h-12,hr.top+(hr.height-h)/2)):Math.max(10,Math.min(window.innerHeight-h-12,hr.bottom+4));
      return {left,top};
    };
    let pos=place(pw,ph);
    if(now-anchorTrack.ovAt>=100||Math.abs(pos.left-anchorTrack.ovL)>6||Math.abs(pos.top-anchorTrack.ovT)>6){
      anchorTrack.ovAt=now;
      anchorTrack.ovL=pos.left;
      anchorTrack.ovT=pos.top;
      anchorTrack.ovBlocked=hostOverlayIntersects(pos.left,pos.top,pw,ph);
    }
    if(anchorTrack.ovBlocked){cardVisibility(pill,false);return;}
    if(wasHidden){
      cardVisibility(pill,true);
      anchorTrack.lastTx='';
    }
    if(wasHidden||pKey!==anchorTrack.pillKey||!anchorTrack.pillW){
      const mw=pill.offsetWidth,mh=pill.offsetHeight;
      if(mw>0&&mh>0){
        pw=mw;ph=mh;
        anchorTrack.pillW=mw;anchorTrack.pillH=mh;
        anchorTrack.pillKey=pKey;
        pill._lastW=mw;pill._lastH=mh;
        pos=place(pw,ph);
        if(hostOverlayIntersects(pos.left,pos.top,pw,ph)){
          anchorTrack.ovBlocked=true;anchorTrack.ovAt=now;
          cardVisibility(pill,false);
          return;
        }
      }
    }
    const dpr=window.devicePixelRatio||1;
    const sx=Math.round(pos.left*dpr)/dpr;
    const sy=Math.round(pos.top*dpr)/dpr;
    const tx=`translate3d(${sx}px,${sy}px,0)`;
    if(anchorTrack.lastTx!==tx){
      anchorTrack.lastTx=tx;
      style(pill,'transform',tx);
    }
  }
  function findHostWorkingEl(cboxArg=null,boxTopArg=null){
    const cbox=cboxArg||(composer?.box?.isConnected?composer.box:(composer?.row?.parentElement?.isConnected?composer.row.parentElement:composer?.row));
    if(!cbox?.isConnected)return null;
    const boxRect=cbox.getBoundingClientRect();
    const boxTop=boxTopArg!==null?boxTopArg:boxRect.top;
    if(boxTop<=40)return null;
    const mySubpane=cbox.closest('[data-media-drop-scope="subpane"]');
    const myCascade=cbox.closest('[data-cascade-id]');
    let scope=cbox.closest('[data-cascade-id],[data-testid="conversation-view"],[data-testid="subagent-tab-conversation"],[data-testid="side-question-tab-conversation"],[data-media-drop-scope="subpane"],[role="main"],main');
    if(!scope){
      for(let i=0,p=cbox.parentElement;i<5&&p&&p!==document.body;i++,p=p.parentElement){
        if(p.getBoundingClientRect().height>=240){scope=p;break;}
      }
      scope=scope||cbox.parentElement||composer.row?.parentElement?.parentElement;
    }
    if(!scope||!scope.isConnected)return null;
    let shimmerMatch=null,shimmerTop=-1;
    let fallbackMatch=null,fallbackTop=-1;
    // Walk bottom-up with a hard cap: active Working indicator sits right above composer;
    // never force layout across 50k historical chat nodes in 15k-step conversations.
    const nodes=scope.querySelectorAll('span,div,p,button');
    let checked=0,seenInView=false,aboveStreak=0;
    for(let i=nodes.length-1;i>=0;i--){
      const el=nodes[i];
      if(el.childElementCount>4)continue;
      if(el===node||node?.contains(el)||cbox.contains(el)||el.contains(cbox))continue;
      const rawTxt=el.textContent||'';
      if(rawTxt.length<2||rawTxt.length>220)continue;
      const txt=rawTxt.trim();
      if(txt.length<2||txt.length>140)continue;
      if(++checked>360)break;
      const r=el.getBoundingClientRect();
      if(r.width<=0||r.height<=0||r.height>54)continue;
      if(r.bottom<16){
        if(seenInView&&++aboveStreak>=24)break;
        continue;
      }
      if(r.top<16||r.bottom>boxTop+6)continue;
      seenInView=true;aboveStreak=0;
      if(shimmerMatch&&r.top<shimmerTop)continue;
      if(r.right<boxRect.left-40||r.left>boxRect.right+40)continue;
      if(el.hasAttribute?.('data-ag-pulse-bar')||el.closest?.('[data-ag-pulse-bar]'))continue;
      if(el.closest('[data-media-drop-scope="subpane"]')!==mySubpane)continue;
      if(myCascade&&el.closest('[data-cascade-id]')&&el.closest('[data-cascade-id]')!==myCascade)continue;
      if(el.firstElementChild&&el.querySelector('div,p,ul,ol,table,pre,blockquote,section,article'))continue;
      if(el.closest('pre,code,[hidden],[inert],[role="dialog"],[role="menu"],[data-ag-pulse-quota-ext]'))continue;
      const cs=getComputedStyle(el);
      if(cs.visibility==='hidden'||cs.opacity==='0')continue;
      if(isHostShimmerEl(el,cs)){
        if(r.top>shimmerTop||(r.top===shimmerTop&&(!shimmerMatch||(!el.contains(shimmerMatch)&&shimmerMatch.contains(el))))){
          shimmerTop=r.top;shimmerMatch=el;
        }
        continue;
      }
      if(!shimmerMatch&&txt.length<=48&&r.width<=320&&HOST_STATUS_RE.test(txt)){
        if(r.top>fallbackTop||(r.top===fallbackTop&&(!fallbackMatch||(!el.contains(fallbackMatch)&&fallbackMatch.contains(el))))){
          fallbackTop=r.top;fallbackMatch=el;
        }
      }
    }
    return shimmerMatch||fallbackMatch;
  }
  function positionGuide(){
    const tip=$('language-guide'),button=root?.querySelector('[data-card="context"]');
    if(!tip||tip.hidden||!button)return;
    const rect=button.getBoundingClientRect(),width=Math.min(244,innerWidth-24);
    style(tip,'width',`${width}px`);
    const left=Math.max(12,Math.min(innerWidth-width-12,rect.left+rect.width/2-width/2));
    style(tip,'left',`${left}px`);
    style(tip,'--guide-anchor',`${Math.max(16,Math.min(width-16,rect.left+rect.width/2-left))}px`);
    const above=rect.top-22,below=innerHeight-rect.bottom-22,height=tip.scrollHeight+tip.offsetHeight-tip.clientHeight,useAbove=height<=above||above>=below;
    style(tip,'max-height',`${Math.max(80,useAbove?above:below)}px`);
    style(tip,'top',`${Math.max(12,useAbove?rect.top-tip.offsetHeight-10:rect.bottom+10)}px`);
    attribute(tip,'data-side',useAbove?'above':'below');
  }
  function updateGuide({immediate=false}={}){
    const tip=$('language-guide');if(!tip)return;
    const visible=!disposed&&guideReady&&!guideDismissed&&!guideOpened&&!cardName&&!miniName&&!usageDashboard?.isOpen&&node?.isConnected&&['main','ide'].includes(composer?.kind)&&node.dataset.layout==='ready'&&node.style.visibility!=='hidden'&&(!self||primaryGuideBar()===self);
    const entering=visible&&tip.hidden;
    const leaving=!visible&&!tip.hidden;
    const button=root.querySelector('[data-card="context"]');
    if(leaving&&!immediate&&node?.isConnected)playExitGhost(tip,popoverFrames(tip,button,12,'close'),{duration:POPOVER_MS,easing:MOTION_EASE});
    cardVisibility(tip,visible);
    if(visible)button.setAttribute('aria-describedby','language-guide');else button.removeAttribute('aria-describedby');
    text('guide-save-note',guideError?'Could not save. Please retry. / 未能保存，请重试。':'');
    $('guide-close').disabled=guideSaving;
    positionGuide();
    if(entering&&!densityMedia.matches&&tip.animate)tip.animate(popoverFrames(tip,button,12,'open'),{duration:POPOVER_MS,easing:MOTION_EASE});
  }
  async function dismissGuide(){
    if(guideSaving)return;guideSaving=true;guideError=false;for(const b of bars)b.updateGuide();
    try{const value=await host().setPreferences({languageGuideDismissed:true});if(value?.languageGuideDismissed!==true||value.error)throw new Error('Guide not saved');syncGuide(value);preferences.sync(value);}
    catch{guideError=true;}
    finally{guideSaving=false;for(const b of bars)b.updateGuide();}
  }
  function mount(found){
    if(usageDashboard?.isOpen&&node){
      if(!node.isConnected||!node.getClientRects().length){node.dataset.layout='blocked';document.body.append(node);usageDashboard.restoreModal();}
      return;
    }
    if(!found){
      stopDensityMotion();densityFrame=null;densityProbe=null;composer=null;resizeObserver?.disconnect();
      if(node){
        hide({immediate:true});usageDashboard?.dispose();usageDashboard=null;themeController?.dispose();themeController=null;
        node.remove();node=null;root=null;
        requestEpoch++;pending=false;refreshRequest=null;manualRequest=null;lastFetch=0;
      }
      return;
    }
    found.native=composer?.branch===found.branch&&composer?.anchor===found.anchor?composer.native:captureNative(found);
    if(found.kind==='ide')found.native.reserve=surface.nativeReserve(found);
    composer=found;
    if(syncConversation())render();
    const {row,branch}=found;
    if(node)node.dataset.scope=found.kind;
    if(node?.isConnected&&node.parentElement===row&&node.previousElementSibling===branch)return;
    if(node){stopDensityMotion();densityFrame=null;densityProbe=null;hide({immediate:true});row.insertBefore(node,branch.nextSibling);observeComposer();themeController?.dispose();themeController=theme.attach(node,{embedded:true});if(data?.theme)themeController.setHostTheme(data.theme);fit();position();return;}
    resizeObserver?.disconnect();node?.remove();node=document.createElement('div');
    if(!document.getElementById(ID))node.id=ID;
    node.setAttribute('data-ag-pulse-bar','1');
    node.classList.add('ag-pulse-status-bar');
    node.dataset.scope=found.kind;
    node.style.cssText='display:flex;align-items:center;flex:0 1 auto;min-width:0;max-width:min(100%,var(--pulse-native-room,100%));height:28px;margin:0 5px;position:relative;';
    root=node.attachShadow({mode:'open'});
    setMarkup(root,`<style>${theme.shadowCss()}
      :host{color-scheme:var(--pulse-scheme);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color:var(--pulse-foreground);font-size:11px}*{box-sizing:border-box}button,select{font:inherit}button{cursor:pointer}svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round;flex:none}button:focus-visible,select:focus-visible{outline:2px solid var(--pulse-accent);outline-offset:2px}
      .bar{display:flex;justify-content:flex-start;width:100%;align-items:center;gap:7px;min-height:28px;padding:2px 0}.chip{display:flex;align-items:center;gap:6px;color:var(--pulse-chip);background:none;border:0;border-radius:5px;padding:3px 6px;white-space:nowrap;line-height:18px}.chip:hover,.chip[aria-expanded=true]{background:var(--pulse-hover);color:var(--pulse-hover-text)}.chip strong{font-weight:500;font-variant-numeric:tabular-nums}.dim{color:var(--pulse-muted)}.countdown{font-size:10px;font-variant-numeric:tabular-nums}.dot{width:4px;height:4px;background:var(--pulse-dot);border-radius:50%;flex:none}.dot.live{background:var(--pulse-success)}.dot.stale{background:var(--pulse-warning)}.group{color:var(--pulse-muted);font-size:10px;margin-right:1px}.card{position:fixed;inset:auto;margin:0;z-index:2147483000;padding:13px 14px 11px;border-radius:13px;background:linear-gradient(145deg,var(--pulse-card),var(--pulse-card-end));box-shadow:0 8px 32px var(--pulse-shadow);border:1px solid var(--pulse-border);color:var(--pulse-foreground);font-size:12px}.card::backdrop{background:transparent;pointer-events:none}.card[hidden]{display:none}dl>[hidden]{display:none}.heading{display:flex;align-items:center;justify-content:space-between;padding-bottom:10px;margin-bottom:9px;border-bottom:1px solid var(--pulse-separator);font-weight:600}.heading span{display:flex;align-items:center;gap:7px}.tag{font-size:10px;font-weight:400;color:var(--pulse-muted)}dl{margin:0}dl div{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:8px 0}dt{color:var(--pulse-label);font-size:11px}dd{margin:0;font-size:11px;font-variant-numeric:tabular-nums;text-align:right}.emphasis dd{font-weight:600;color:var(--pulse-emphasis)}.footnote{font-size:10px;color:var(--pulse-subtle);line-height:1.6;margin:10px 0 0}.footnote:empty{display:none}.balance{display:flex;align-items:baseline;gap:8px;margin:12px 0}.balance strong{font-size:27px;font-weight:550;letter-spacing:-.6px;font-variant-numeric:tabular-nums}.balance span{color:var(--pulse-muted);font-size:11px}.track{height:4px;border-radius:3px;background:var(--pulse-track);margin:12px 0 14px;overflow:hidden}.track i{height:100%;display:block;background:var(--pulse-accent);width:0}select{color:var(--pulse-control-text);background:var(--pulse-control);border:0;border-radius:4px;font-size:10px;padding:3px 5px;max-width:120px}.toolbar{display:flex;align-items:center;gap:7px}.refresh{color:var(--pulse-muted);border:0;background:transparent;padding:0 3px;font-size:14px}.reset{color:var(--pulse-emphasis)}.rounds,.group,.dot{display:none}.chip[hidden]{display:none}.toolbar{position:relative}.group-trigger{color:var(--pulse-control-text);background:var(--pulse-control);border:0;border-radius:5px;font-size:10px;padding:4px 7px;white-space:nowrap}.group-menu{position:absolute;top:calc(100% + 5px);right:22px;min-width:132px;padding:4px;background:var(--pulse-menu);border:1px solid var(--pulse-border);border-radius:7px;box-shadow:0 6px 20px var(--pulse-shadow);z-index:10}.group-menu[hidden]{display:none}.group-menu button{display:block;width:100%;padding:7px 9px;border:0;border-radius:4px;background:none;color:var(--pulse-foreground);text-align:left;white-space:nowrap}.group-menu button:hover,.group-menu button[aria-selected=true]{background:var(--pulse-selected)}.chip{padding:2px 4px;font-size:10px;gap:4px;min-width:0}.bar{gap:3px}.language-button{border:0;background:none;color:var(--pulse-muted);border-radius:4px;font-size:9px;padding:3px 4px;margin-left:auto;cursor:pointer;flex:none}.language-button:hover{color:var(--pulse-hover-text);background:var(--pulse-hover)}:host(.compact) .countdown{display:none}:host(.narrow) .cache-total{display:none}:host(.narrow) [data-card="cache"] .dim,:host(.narrow) [data-card="cache"] .chip-sep{display:none}.chip-sep{width:1px;height:10px;background:var(--pulse-separator);display:inline-block;flex:none}:host(.narrow) .chip svg{display:none}:host(.narrow) .chip{padding:2px 3px;font-size:9px}:host(.narrow) .bar{gap:0}

    :host([data-layout=blocked]){visibility:hidden!important;pointer-events:none!important}.bar{overflow:clip;min-width:0;max-width:100%}
    :host(.native-no-room){flex:0 0 0px!important;width:0!important;max-width:0!important;margin:0!important}
    .density-stage{position:absolute;overflow:clip;pointer-events:none;user-select:none}.density-piece{pointer-events:none!important}
    .scope-note{margin:0 0 10px;color:var(--pulse-muted);font-size:10px}:host([data-scope=main]) .scope-note,:host([data-scope=ide]) .scope-note{display:none}
    .language-button[data-save-failed=true]{color:var(--pulse-warning);text-decoration:underline dotted}.context-ring{display:inline-block;flex:none;width:12px;height:12px;border-radius:50%;background:conic-gradient(var(--pulse-ring) var(--used-angle,0deg),var(--pulse-ring-track) 0);mask:radial-gradient(circle,transparent 43%,#000 47%)}:host(.narrow) .context-label{display:none}
    #rate-note{white-space:pre-line;font-size:11px;line-height:1.65}
    .bar{gap:6px}.chip{font-size:11px;gap:5px;padding:3px 5px}.context-card>strong{font-size:16px}.context-card>p{margin:8px 0}.quota-heading{margin-top:14px;padding-top:12px;border-top:1px solid var(--pulse-separator)}.quota-title{display:flex;align-items:center;gap:6px;font-size:11px}.quota-title>span:first-child{display:flex;align-items:center;gap:6px;margin-right:auto;color:var(--pulse-label)}.quota-title strong{font-variant-numeric:tabular-nums;font-size:15px;font-weight:620;letter-spacing:-.02em;color:var(--pulse-foreground)}.quota-section+.quota-section{border-top:1px solid var(--pulse-separator);margin-top:12px;padding-top:12px}.quota-section .track{height:6px;border-radius:999px;margin:8px 0 9px}.quota-section .track i{border-radius:999px}.quota-section .footnote{margin-top:6px}.quota-section dl div{margin:6px 0}.quota-section .reset{font-size:12px;font-weight:600;color:var(--pulse-foreground)}.quota-section #five-reset,.quota-section #week-reset{font-size:11.5px;font-weight:520;color:var(--pulse-foreground)}.quota-est-row dt,.quota-est-row dd{font-size:10px;color:var(--pulse-muted);font-weight:400;opacity:.76}.context-label{white-space:nowrap}
    :host(.icons-only) .bar{gap:2px}:host(.icons-only) .chip{flex:0 0 24px;width:24px;min-width:24px;height:24px;padding:0;gap:0;justify-content:center}:host(.icons-only) .chip>:not(svg):not(.context-ring){display:none}:host(.icons-only) .bar>.language-button,:host(.icons-only) .bar>.dot{display:none}:host(.icons-only) .chip svg{display:block}.card-language{display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--pulse-separator);font-size:10px;color:var(--pulse-muted)}
    .refresh{display:inline-grid;place-items:center}.refresh[aria-busy=true]{color:var(--pulse-emphasis);cursor:wait}.refresh[aria-busy=true] svg{animation:pulse-refresh-spin 1s linear infinite;transform-origin:center}
    @keyframes pulse-refresh-spin{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){.refresh[aria-busy=true] svg{animation:none;opacity:.65}}
    </style><svg class="odo-filters" aria-hidden="true"><defs><filter id="ag-smear-soft" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur in="SourceGraphic" stdDeviation="0 2.4"/></filter><filter id="ag-smear-fast" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur in="SourceGraphic" stdDeviation="0 4.6"/></filter></defs></svg><div class="bar" data-i18n-aria="strip" aria-label="Dashboard statistics">
      <span class="dot" id="dot" title="Connecting"></span>
      <button class="chip" data-card="speed" data-mode="tps" data-stage="" data-i18n-aria="session" hidden aria-controls="speed-card" aria-expanded="false"><svg class="speed-gauge" viewBox="0 0 16 16" aria-hidden="true"><circle class="gauge-ring" cx="8" cy="8" r="5.5" pathLength="100"/><line class="gauge-hand-hour" x1="8" y1="8" x2="8" y2="5.1"/><line class="gauge-hand-main" x1="8" y1="8" x2="8" y2="3.7"/><circle class="gauge-pivot" cx="8" cy="8" r="0.75"/></svg><span class="rounds dim" id="rounds"></span><span class="speed-readout" id="speed-readout" data-mode="tps"><strong class="tps-wrap" id="tps-wrap"><span class="tps-sr" id="tps">—</span><span class="tps-odo" id="tps-odo" aria-hidden="true"></span></strong><span class="unit-reel" id="speed-unit-reel" data-mode="tps"><span class="unit-track" id="speed-unit-track"><span class="unit-face">tok/s</span><span class="unit-face">s</span></span></span></span></button>
      <button class="chip" data-card="cache" data-i18n-aria="cacheTitle" hidden aria-controls="cache-card" aria-expanded="false">${svg('cache')}<span class="cache-total" id="cache-total">—</span><i class="chip-sep" aria-hidden="true"></i><span data-i18n="cache">Cache hit</span><strong id="cache-rate">—</strong></button>
      <button class="chip" data-card="context" data-i18n-aria="context" hidden aria-controls="context-card" aria-expanded="false"><span class="context-ring" id="context-ring" aria-hidden="true"></span><span class="context-label" data-i18n="contextShort">Ctx</span><strong id="context-percent">—</strong></button>
    </div><button type="button" class="live-anchor-pill" id="live-anchor-pill" data-stage="" hidden><span class="live-anchor-text" id="live-anchor-text"></span></button><div class="exit-stage" id="exit-stage" hidden></div><div class="mini-card" id="speed-mini" role="tooltip" hidden>
      <div class="mini-head"><strong id="mini-speed-tps">—</strong><span id="mini-speed-avg"></span></div>
      <div class="mini-sub" id="mini-speed-row"><span id="mini-speed-times">—</span></div>
      <div class="mini-sub mini-speed-live" id="mini-speed-live" data-stage="" hidden></div>
    </div><div class="mini-card" id="cache-mini" role="tooltip" hidden>
      <div class="mini-head"><strong id="mini-cache-main">—</strong><span id="mini-cache-meta"></span></div>
      <div class="mini-sub"><span id="mini-cache-sub">—</span></div>
    </div><div class="mini-card context-mini" id="context-mini" role="tooltip" hidden>
      <div class="mini-head"><strong id="mini-ctx-pct">—</strong><span id="mini-ctx-tokens">—</span></div>
      <div class="mini-track"><i id="mini-ctx-fill"></i></div>
    </div><section class="card speed-card" id="speed-card" role="region" data-i18n-aria="session" aria-label="Session statistics" hidden>
      <div class="card-body" id="speed-card-body">
        <div class="heading">
          <span class="speed-head-left">${svg('speed')}<span data-i18n="session">Session</span><strong class="speed-hero" id="speed-hero-tps">—</strong><span class="speed-unit">tok/s</span></span>
          <div class="sample-pills" role="group" data-i18n-aria="tpsSampleRate" aria-label="Sample">${SAMPLE_OPTIONS.map(ms=>`<button type="button" class="sample-pill" data-sample-ms="${ms}" aria-pressed="${ms===sampleIntervalMs}">${ms<1000?`${ms/1000}s`:`${ms/1000}s`}</button>`).join('')}</div>
        </div>
        <div class="speed-model-bar" id="speed-model-bar" hidden><span class="speed-model-name" id="speed-model-name"></span><code class="speed-model-id" id="speed-model-id"></code></div>
        <div class="tps-chart-box" id="tps-chart-box">
          <div class="tps-chart-meta"><span id="tps-chart-peak">—</span><span id="tps-chart-hover" class="tps-hover-readout"></span><span id="tps-chart-avg-label">—</span></div>
          <svg class="tps-chart-svg" id="tps-chart-svg" viewBox="0 0 288 86" preserveAspectRatio="none" aria-hidden="true"></svg>
          <div class="tps-chart-empty" id="tps-chart-empty" data-i18n="tpsWaitingChart">${t('tpsWaitingChart')}</div>
        </div>
        <div class="speed-grid">
          <div class="metric-cell" id="model-time-cell"><span class="cell-label"><span data-i18n="modelTime">${t('modelTime')}</span></span><strong id="model-time">—</strong></div>
          <div class="metric-cell" id="tool-time-cell"><span class="cell-label"><span data-i18n="toolTime">${t('toolTime')}</span></span><strong id="tool-time">—</strong></div>
          <div class="metric-cell" id="ttft-cell"><span class="cell-label"><span id="ttft-label" data-i18n="ttft">${t('ttft')}</span></span><strong id="ttft">—</strong></div>
          <div class="metric-cell"><span class="cell-label" data-i18n="tpsLastSession">${t('tpsLastSession')}</span><strong id="tps-last-avg">—</strong></div>
        </div>
        <div class="speed-models" id="speed-models" hidden><div class="speed-models-head"><span data-i18n="tpsModels">${t('tpsModels')}</span><span class="tag" id="speed-models-count"></span></div><div class="speed-models-list" id="speed-models-list" role="listbox"></div></div>
        <div class="work-section" id="work-section" data-stage="">
          <div class="work-panel" id="work-panel" data-open="${workExpanded}" aria-hidden="${!workExpanded}">
            <div class="work-panel-inner" id="work-panel-inner">
              <div class="work-trace-box work-trace-collapsible" id="work-trace-box" hidden>
                <button type="button" class="work-trace-toggle" id="work-trace-toggle" aria-expanded="${traceExpanded}" aria-controls="work-trace-panel">
                  <span class="work-trace-left"><span data-i18n="workTraceTitle">${t('workTraceTitle')}</span></span>
                  <span class="work-trace-right"><span class="work-prev-fail" id="work-prev-fail" hidden></span><svg class="work-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.2 8 9.8l3.5-3.6"/></svg></span>
                </button>
                <div class="work-trace-panel" id="work-trace-panel" data-open="${traceExpanded}" aria-hidden="${!traceExpanded}">
                  <div class="work-trace-panel-inner" id="work-trace-panel-inner">
                    <div class="work-trace-list" id="work-trace-list"></div>
                  </div>
                </div>
              </div>
              <div class="work-rows" id="work-rows"></div>
              <div class="seg-track work-track" id="work-track"></div>
            </div>
          </div>
          <button type="button" class="work-toggle" id="work-toggle" aria-expanded="${workExpanded}" aria-controls="work-panel">
            <span class="work-toggle-left"><span class="work-stage" id="work-stage" data-i18n="workDetails">${t('workDetails')}</span></span>
            <span class="work-toggle-right"><svg class="work-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 9.8 8 6.2l3.5 3.6"/></svg></span>
          </button>
        </div>
        <p class="footnote" id="rate-note"></p>
      </div>
    </section><section class="card live-work-card" id="live-work-card" role="region" data-i18n-aria="liveWorkTitle" aria-label="Live work details" hidden>
      <div class="card-body" id="live-work-card-body">
        <div class="heading">
          <span class="live-work-head"><span id="live-work-title" data-i18n="liveWorkTitle">${t('liveWorkTitle')}</span></span>
          <span class="tag" id="live-work-badge">—</span>
        </div>
        <div class="live-work-banner" id="live-work-banner" data-stage="">
          <span class="live-work-stage-txt" id="live-work-stage-txt">—</span>
          <strong class="live-work-stage-dur" id="live-work-stage-dur">—</strong>
        </div>
        <div class="live-work-kpis">
          <div class="metric-cell"><span class="cell-label" data-i18n="liveWorkTurnElapsed">${t('liveWorkTurnElapsed')}</span><strong id="lw-turn-elapsed">—</strong></div>
          <div class="metric-cell"><span class="cell-label" data-i18n="liveWorkStepState">${t('liveWorkStepState')}</span><strong id="lw-step-meta">—</strong></div>
          <div class="metric-cell"><span class="cell-label" data-i18n="liveWorkTurnReqs">${t('liveWorkTurnReqs')}</span><strong id="lw-turn-ops">—</strong></div>
        </div>
        <div class="live-work-diag" id="live-work-diag" hidden></div>
        <div class="work-trace-box lw-trace-box" id="lw-trace-box">
          <div class="work-trace-head"><span data-i18n="workTraceTitle">${t('workTraceTitle')}</span><span class="tag" id="lw-trace-count"></span></div>
          <div class="work-trace-list lw-trace-list" id="lw-trace-list"></div>
        </div>
      </div>
    </section><section class="card" id="cache-card" role="region" data-i18n-aria="cacheTitle" aria-label="Token cache" hidden>
      <div class="card-body" id="cache-card-body">
        <div class="heading"><span>${svg('cache')}<span data-i18n="cacheTitle">Token usage</span></span><span class="tag" id="samples">—</span></div>
        <dl>${[['cacheRate','cache-detail-rate'],['cacheMiss','cache-miss'],['cacheRead','cache-read'],['cacheOutput','cache-output'],['tokens','tokens'],['cacheWrite','cache-write']].map(([key,id])=>`<div ${id==='cache-write'?'id="cache-write-row" hidden':''}><dt data-i18n="${key}">${t(key)}</dt><dd id="${id}">—</dd></div>`).join('')}</dl><p class="footnote" id="cache-note">${t('cacheBasis')}</p>
      </div>
    </section><section class="card context-card" id="context-card" role="region" data-i18n-aria="context" hidden>
      <div class="card-body" id="context-card-body">
        <div class="heading"><span>${svg('context')}<span data-i18n="context">Context window</span></span></div>
        <div class="ctx-top"><strong id="context-summary">—</strong><span id="context-tokens">—</span></div>
        <div class="seg-track" role="progressbar" data-i18n-aria="context" id="context-track"><i id="context-fill"></i></div>
        <div class="ctx-breakdown" id="context-breakdown" hidden></div>
        <p class="footnote" id="context-note"></p>
        <div class="ide-quota-wrap" id="ide-quota-wrap"${surface?'':' hidden'}>
          <div class="heading quota-heading"><span data-i18n="group">Quota group</span><div class="toolbar"><button class="group-trigger" data-i18n-aria="group" aria-haspopup="listbox" aria-expanded="false">Quota ▾</button><div class="group-menu" role="listbox" data-i18n-aria="selectGroup" hidden></div><button class="refresh" data-i18n-aria="refresh" aria-label="Refresh quota" title="Refresh quota"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.8 6a5.1 5.1 0 1 0 .1 4M12.8 2.5V6H9.2"/></svg></button></div></div>
          <div class="quota-details">${['five','week'].map(name=>`<section class="quota-section" data-i18n-aria="${name}" aria-label="${t(name)}"><div class="quota-title"><span>${svg(name)}<span data-i18n="${name}">${t(name)}</span></span><strong id="${name}-balance">—</strong><span class="dim" data-i18n="remaining">remaining</span></div><div class="track" role="progressbar" data-i18n-aria="${name}" id="${name}-track"><i id="${name}-fill"></i></div><dl><div><dt data-i18n="resetIn">Resets in</dt><dd class="reset" id="${name}-countdown">—</dd></div><div><dt data-i18n="resetTime">Reset time (UTC+8)</dt><dd id="${name}-reset">—</dd></div><div class="quota-est-row" id="${name}-est-usd-row" hidden><dt data-i18n="estApiQuota">${t('estApiQuota')}</dt><dd id="${name}-est-usd">—</dd></div><div class="quota-est-row" id="${name}-est-tok-row" hidden><dt data-i18n="estRemaining">${t('estRemaining')}</dt><dd id="${name}-est-tok">—</dd></div></dl><p class="footnote" id="${name}-note">${t('loadingQuota')}</p></section>`).join('')}</div>
        </div>
      </div>
    </section>`);
    row.insertBefore(node,branch.nextSibling);
    for(const card of root.querySelectorAll('.card')){const note=document.createElement('p');note.className='scope-note';note.dataset.i18n='subagentStats';card.querySelector('.heading').after(note);}
    const languageRow=document.createElement('div');languageRow.className='card-language';
    setMarkup(languageRow,'<span>Language / 语言</span><div class="language-options" role="group" aria-label="Language / 语言"><button type="button" class="language-button" id="card-language-en" data-language-choice="en">English</button><button type="button" class="language-button" id="card-language-zh" data-language-choice="zh-CN">简体中文</button></div>');
    $('context-card-body').append(languageRow);
    const saveNote=document.createElement('p');saveNote.className='footnote';saveNote.id='language-save-note';languageRow.after(saveNote);
    const updateRow=document.createElement('div');updateRow.className='card-update';updateRow.id='update-row';updateRow.hidden=true;
    setMarkup(updateRow,'<span class="update-info" id="update-info"></span><div class="update-actions"><button type="button" class="update-btn" id="update-action"></button><button type="button" class="update-btn" id="update-auto" aria-pressed="true"></button></div>');
    saveNote.after(updateRow);
    const guide=document.createElement('section');guide.className='language-guide';guide.id='language-guide';guide.hidden=true;guide.setAttribute('role','region');guide.setAttribute('aria-label','Language / 语言');
    setMarkup(guide,'<div class="guide-heading"><strong>Language <span>/ 语言</span></strong><button type="button" id="guide-close" aria-label="Dismiss language tip / 关闭语言提示" title="Dismiss / 关闭">×</button></div><button type="button" id="guide-open"><span><span>Switch in context details</span><span lang="zh-CN">在上下文详情中切换语言</span></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8 4l4 4-4 4"/></svg></button><p class="footnote" id="guide-save-note"></p>');
    root.append(guide);
    const guideStyle=document.createElement('style');guideStyle.textContent=`
      .card-language{margin:10px 0 0;padding:8px 0 0;border-top:1px solid var(--pulse-separator);border-bottom:0;gap:8px;font-size:10px}
      .language-options{display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--pulse-control);flex:none}
      .language-options .language-button{position:relative;isolation:isolate;font-size:10px;padding:3px 6px;margin:0;border-radius:4px;background:transparent;color:var(--pulse-muted);line-height:16px;transition:color 140ms ease}
      .language-options .language-button::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.88);transition:transform 190ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
      .language-options .language-button:hover{color:var(--pulse-foreground)}.language-options .language-button:hover::before{opacity:1;transform:scale(1)}
      .language-options .language-button[aria-pressed=true]{color:var(--pulse-foreground)}.language-options .language-button[aria-pressed=true]::before{opacity:1;transform:scale(1);box-shadow:0 1px 2px var(--pulse-shadow)}
      .language-options .language-button:active::before{transform:scale(.93);transition-duration:75ms}
      .language-guide{position:fixed;inset:auto;margin:0;padding:10px 12px;border:1px solid var(--pulse-border);border-radius:10px;background:var(--pulse-card);color:var(--pulse-foreground);box-shadow:0 4px 16px var(--pulse-shadow);font-size:11px;z-index:2147483000;overflow:visible}
      .language-guide[hidden]{display:none}.language-guide::backdrop{background:transparent;pointer-events:none}
      .language-guide::after{content:'';position:absolute;left:calc(var(--guide-anchor) - 4px);width:7px;height:7px;transform:rotate(45deg);background:var(--pulse-card);pointer-events:none}
      .language-guide[data-side=above]::after{bottom:-4px;border-right:1px solid var(--pulse-border);border-bottom:1px solid var(--pulse-border)}
      .language-guide[data-side=below]::after{top:-4px;border-left:1px solid var(--pulse-border);border-top:1px solid var(--pulse-border)}
      .guide-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px}
      .guide-heading strong{font-size:11px;font-weight:600}.guide-heading strong span{font-weight:400;color:var(--pulse-muted)}
      .language-guide button{position:relative;isolation:isolate;border:0;background:transparent;color:var(--pulse-muted);border-radius:4px;cursor:pointer;font:inherit;transition:color 140ms ease}
      .language-guide button::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.92);transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
      .language-guide button:hover{color:var(--pulse-foreground)}.language-guide button:hover::before{opacity:1;transform:scale(1)}.language-guide button:active::before{transform:scale(.95);transition-duration:75ms}
      #guide-close{font-size:15px;line-height:18px;width:20px;height:20px;margin:-3px -4px -3px 0;padding:0}
      #guide-open{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;width:calc(100% + 8px);margin:5px -4px -3px;padding:4px;line-height:16px}
      #guide-open>span{display:grid;gap:1px}#guide-open span[lang]{font-size:10px;color:var(--pulse-muted)}#guide-open svg{width:14px;height:14px;flex:none;transition:transform 180ms cubic-bezier(.22,1,.36,1)}#guide-open:hover svg{transform:translateX(2px)}
      #guide-save-note:empty,#language-save-note:empty{display:none}#guide-save-note,#language-save-note{color:var(--pulse-warning)}
      .card-update{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid var(--pulse-separator);font-size:10px;color:var(--pulse-muted)}.card-update[hidden]{display:none}
      .update-info{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}.update-info[data-state=available]{color:var(--pulse-accent);font-weight:500}.update-info[data-state=updated]{color:var(--pulse-success)}.update-info[data-state=error]{color:var(--pulse-warning)}
      .update-actions{display:flex;align-items:center;gap:4px;flex:none}
      .update-btn{position:relative;isolation:isolate;border:0;background:transparent;color:var(--pulse-muted);border-radius:4px;font-size:10px;padding:3px 6px;line-height:14px;cursor:pointer;transition:color 140ms ease}
      .update-btn::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-control);transition:transform 190ms cubic-bezier(.22,1,.36,1),background-color 140ms ease;z-index:-1;pointer-events:none}
      .update-btn:hover:not(:disabled){color:var(--pulse-foreground)}.update-btn:hover:not(:disabled)::before{background:var(--pulse-hover);transform:scale(1.04)}
      .update-btn:active:not(:disabled)::before{transform:scale(.93);transition-duration:75ms}
      .update-btn:disabled{opacity:.6;cursor:wait}
      .update-btn[data-primary=true]{color:var(--pulse-accent);font-weight:500}.update-btn[data-primary=true]::before{background:color-mix(in srgb,var(--pulse-accent) 16%,transparent)}
      .update-btn[aria-pressed=true]{color:var(--pulse-foreground)}.update-btn[aria-pressed=true]::before{background:var(--pulse-hover)}
      .speed-head-left{display:flex;align-items:baseline;gap:5px;min-width:0}.speed-head-left svg{align-self:center}.speed-hero{font-size:15px;font-weight:600;letter-spacing:-.3px;font-variant-numeric:tabular-nums;color:var(--pulse-emphasis)}.speed-unit{font-size:9px;font-weight:400;color:var(--pulse-muted)}
      .sample-pills{display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--pulse-control);flex:none}
      .sample-pill{position:relative;isolation:isolate;border:0;background:transparent;color:var(--pulse-muted);border-radius:4px;font-size:9px;font-weight:500;padding:2px 5px;line-height:14px;font-variant-numeric:tabular-nums;transition:color 130ms ease}
      .sample-pill::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.86);transition:transform 190ms cubic-bezier(.22,1,.36,1),opacity 130ms ease;z-index:-1;pointer-events:none}
      .sample-pill:hover{color:var(--pulse-foreground)}.sample-pill:hover::before{opacity:.7;transform:scale(1)}
      .sample-pill[aria-pressed=true]{color:var(--pulse-foreground)}.sample-pill[aria-pressed=true]::before{opacity:1;transform:scale(1)}
      .sample-pill:active::before{transform:scale(.92);transition-duration:75ms}
      .tps-chart-box{position:relative;margin:2px 0 10px;padding:6px 8px 5px;border-radius:8px;background:var(--pulse-control);border:1px solid var(--pulse-separator)}
      .tps-chart-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:9px;color:var(--pulse-muted);font-variant-numeric:tabular-nums;margin-bottom:4px;min-height:13px}
      .tps-hover-readout{color:var(--pulse-emphasis);font-weight:600;transition:background-color 180ms ease,color 180ms ease}
      .tps-hover-readout[data-ttft="1"]{padding:1px 6px;border-radius:999px;background:color-mix(in srgb,var(--pulse-accent) 15%,transparent);color:var(--pulse-accent)}
      .tps-chart-svg{display:block;width:100%;height:86px;overflow:visible;cursor:crosshair}
      .tps-chart-empty{position:absolute;inset:20px 8px 6px;display:grid;place-items:center;font-size:10px;color:var(--pulse-muted);pointer-events:none}.tps-chart-empty[hidden]{display:none}
      .speed-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
      .metric-cell{display:flex;flex-direction:column;gap:3px;padding:7px 9px;border-radius:7px;background:var(--pulse-control);border:1px solid var(--pulse-separator);min-width:0;transition:border-color 200ms ease,background-color 200ms ease,box-shadow 200ms ease}
      .cell-label{display:flex;align-items:center;gap:5px;font-size:10px;color:var(--pulse-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .metric-cell strong{font-size:12px;font-weight:600;color:var(--pulse-foreground);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .metric-cell.live-active{border-color:color-mix(in srgb,var(--pulse-success) 45%,var(--pulse-separator))}
      .metric-cell.ttft-waiting{border-color:color-mix(in srgb,var(--pulse-accent) 62%,var(--pulse-separator));background:color-mix(in srgb,var(--pulse-accent) 11%,var(--pulse-control));box-shadow:0 0 0 1px color-mix(in srgb,var(--pulse-accent) 18%,transparent)}
      .metric-cell.ttft-waiting .cell-label{color:var(--pulse-foreground);font-weight:500}
      .metric-cell.ttft-waiting strong{color:var(--pulse-emphasis)}
      .metric-cell.ttft-landed{border-color:color-mix(in srgb,var(--pulse-accent) 38%,var(--pulse-separator));background:color-mix(in srgb,var(--pulse-accent) 6%,var(--pulse-control))}
      .metric-cell.ttft-landed strong{color:var(--pulse-emphasis)}
      .speed-model-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:-2px 0 8px;min-height:18px}.speed-model-bar[hidden]{display:none}
      .speed-model-name{font-size:11px;font-weight:500;color:var(--pulse-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
      .speed-model-id{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px;color:var(--pulse-muted);padding:1px 6px;border-radius:4px;background:var(--pulse-control);border:1px solid var(--pulse-separator);white-space:nowrap;flex:none;max-width:176px;overflow:hidden;text-overflow:ellipsis}
      .speed-model-id:empty{display:none}
      .speed-models{margin-top:8px;padding-top:7px;border-top:1px solid var(--pulse-separator)}.speed-models[hidden]{display:none}
      .speed-models-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;font-size:10px;color:var(--pulse-muted);font-weight:500}
      .speed-models-list{display:flex;flex-direction:column;gap:3px;max-height:126px;overflow-y:auto;scrollbar-width:thin}
      .speed-model-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:5px 7px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--pulse-foreground);text-align:left;transition:background-color 140ms ease,border-color 140ms ease}
      .speed-model-row:hover{background:var(--pulse-hover)}
      .speed-model-row[aria-selected="true"]{background:var(--pulse-selected);border-color:color-mix(in srgb,var(--pulse-accent) 34%,var(--pulse-separator))}
      .speed-model-row-l{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
      .speed-model-row-title{display:flex;align-items:center;gap:5px;min-width:0;font-size:10.5px;line-height:14px;font-weight:500;color:var(--pulse-foreground)}
      .speed-model-row-title>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .speed-model-now{flex:none;font-size:9px;line-height:12px;padding:0 4px;border-radius:4px;background:color-mix(in srgb,var(--pulse-accent) 16%,transparent);color:var(--pulse-accent);font-weight:600}
      .speed-model-row-id{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;line-height:13px;color:var(--pulse-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .speed-model-row-r{display:flex;flex-direction:column;align-items:flex-end;gap:1px;flex:none;font-variant-numeric:tabular-nums}
      .speed-model-row-tps{font-size:11px;line-height:14px;font-weight:600;color:var(--pulse-foreground);white-space:nowrap}
      .speed-model-row-req{font-size:9.5px;line-height:13px;color:var(--pulse-muted);white-space:nowrap}
      .work-section{margin-top:8px;padding-top:7px;border-top:1px solid var(--pulse-separator)}
      .work-toggle{position:relative;isolation:isolate;display:flex;align-items:center;justify-content:space-between;gap:8px;width:calc(100% + 8px);margin:0 -4px;padding:4px 6px;border:0;border-radius:6px;background:transparent;color:var(--pulse-label);font:inherit;font-size:10px;text-align:left;cursor:pointer;transition:color 140ms ease}
      .work-toggle::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.97);transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
      .work-toggle:hover{color:var(--pulse-foreground)}.work-toggle:hover::before{opacity:.75;transform:scale(1)}.work-toggle:active::before{transform:scale(.98);transition-duration:75ms}
      .work-toggle-left{display:flex;align-items:center;gap:5px;min-width:0;flex:1}
      .work-stage{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
      .work-toggle-right{display:flex;align-items:center;gap:5px;flex:none;color:var(--pulse-muted);font-variant-numeric:tabular-nums}
      .work-chevron{width:12px;height:12px;flex:none;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;transition:transform 210ms cubic-bezier(.22,1,.36,1)}
      .work-toggle[aria-expanded="true"] .work-chevron,.work-trace-toggle[aria-expanded="true"] .work-chevron{transform:rotate(180deg)}
      .work-section[data-stage="retry"] .work-stage{color:var(--pulse-warning);font-weight:600}
      .work-section[data-stage="wait"] .work-stage{color:var(--pulse-emphasis)}
      .work-panel,.work-trace-panel{overflow:hidden;will-change:height,opacity}
      .work-panel[data-open="false"],.work-trace-panel[data-open="false"]{height:0;opacity:0}
      .work-panel-inner{padding:2px 0 8px}
      .work-track{margin:8px 0 2px;height:7px;border-radius:5px;gap:2px;overflow:visible}
      .work-track>i{cursor:pointer;border-radius:2px;transition:opacity 150ms ease,transform 170ms cubic-bezier(.22,1,.36,1),filter 150ms ease}
      .work-track>i:first-child{border-radius:5px 2px 2px 5px}.work-track>i:last-child{border-radius:2px 5px 5px 2px}.work-track>i:only-child{border-radius:5px}
      .work-rows{display:flex;flex-direction:column;gap:2px}
      .work-row{display:grid;grid-template-columns:7px minmax(0,1fr) auto auto auto;align-items:center;gap:6px;font-size:10px;line-height:15px;padding:2.5px 6px;margin:0;border-radius:5px;cursor:pointer;transition:opacity 150ms ease,background-color 150ms ease}
      .work-row[data-active="1"] .work-name{color:var(--pulse-foreground);font-weight:600}
      .work-row[data-phase="retry"] .work-name{color:var(--pulse-warning)}
      .work-swatch{width:6px;height:6px;border-radius:2px;flex:none;transition:transform 160ms cubic-bezier(.22,1,.36,1)}
      .work-name{color:var(--pulse-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .work-cnt{color:var(--pulse-muted);font-variant-numeric:tabular-nums;font-size:9px;text-align:right}
      .work-sec{color:var(--pulse-foreground);font-variant-numeric:tabular-nums;font-weight:500;text-align:right;min-width:44px}
      .work-pct{color:var(--pulse-muted);font-variant-numeric:tabular-nums;font-size:9.5px;min-width:30px;text-align:right}
      .work-panel[data-hover-phase]:not([data-hover-phase=""]) .work-row:not([data-hovered="1"]){opacity:.34}
      .work-panel[data-hover-phase]:not([data-hover-phase=""]) .work-track>i:not([data-hovered="1"]){opacity:.28}
      .work-track>i[data-hovered="1"]{opacity:1;transform:scaleY(1.38);filter:brightness(1.14)}
      .work-row[data-hovered="1"]{opacity:1;background:color-mix(in srgb,var(--pulse-hover) 92%,transparent)}
      .work-row[data-hovered="1"] .work-swatch{transform:scale(1.25)}
      .work-row[data-hovered="1"] .work-name{color:var(--pulse-foreground);font-weight:650}
      .work-row[data-hovered="1"] .work-sec,.work-row[data-hovered="1"] .work-pct{color:var(--pulse-emphasis);font-weight:650}
      .speed-gauge{width:13px;height:13px;overflow:visible;flex:none;display:block}
      .speed-gauge>*{translate:0 .6px;transition:translate 280ms cubic-bezier(.22,1,.36,1)}
      [data-card="speed"][data-mode="ttft"] .speed-gauge>*{translate:0 0}
      .gauge-ring{fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;transform-origin:8px 8px;transform:rotate(148deg);stroke-dasharray:68 100;transition:stroke-dasharray 420ms cubic-bezier(.22,1,.36,1)}
      [data-card="speed"][data-mode="ttft"] .gauge-ring{stroke-dasharray:100 100}
      .gauge-hand-main{stroke:currentColor;stroke-width:1.2;stroke-linecap:round;transform-origin:8px 8px;transform:rotate(36deg);transition:transform 380ms cubic-bezier(.22,1,.36,1)}
      [data-card="speed"][data-mode="ttft"] .gauge-hand-main{animation:pulse-clock-minute 2.4s linear infinite}
      .gauge-hand-hour{stroke:currentColor;stroke-width:1.2;stroke-linecap:round;transform-origin:8px 8px;transform:rotate(36deg) scaleY(.45);opacity:0;transition:opacity 280ms ease,transform 380ms cubic-bezier(.22,1,.36,1)}
      [data-card="speed"][data-mode="ttft"] .gauge-hand-hour{opacity:.9;animation:pulse-clock-hour 14.4s linear infinite}
      .gauge-pivot{fill:currentColor;stroke:none;opacity:0;transition:opacity 280ms ease}
      [data-card="speed"][data-mode="ttft"] .gauge-pivot{opacity:1}
      [data-card="speed"][data-mode="ttft"] .speed-gauge{color:var(--pulse-accent)}
      [data-card="speed"][data-mode="ttft"][data-stage="retry"] .speed-gauge{color:var(--pulse-warning)}
      @keyframes pulse-clock-minute{from{transform:rotate(36deg)}to{transform:rotate(396deg)}}
      @keyframes pulse-clock-hour{from{transform:rotate(36deg) scaleY(1)}to{transform:rotate(396deg) scaleY(1)}}
      .odo-filters{position:absolute;width:0;height:0;overflow:hidden;pointer-events:none}
      .speed-readout{display:inline-flex;align-items:baseline;gap:2px;line-height:18px;transition:gap 250ms cubic-bezier(.16,1,.3,1)}
      .speed-readout[data-mode="ttft"]{gap:.5px}
      .tps-wrap{position:relative;display:inline-flex;align-items:center;font-weight:500;font-variant-numeric:tabular-nums;height:18px;line-height:18px}
      .tps-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;pointer-events:none}
      .tps-odo{display:inline-flex;align-items:center;height:18px;line-height:18px;overflow:hidden}
      .odo-col{display:block;height:18px;line-height:18px;overflow:hidden;transition:width 240ms cubic-bezier(.16,1,.3,1),opacity 180ms ease-out}
      .odo-digit{width:.54em}.odo-sep{width:auto;text-align:center}.odo-dash{width:1em;text-align:center}
      .odo-col.odo-leaving{width:0!important;opacity:0}
      .odo-strip{display:block;position:relative;top:0}
      .odo-strip>i{font-style:normal;display:block;height:18px;line-height:18px;text-align:center}
      .unit-reel{display:block;height:18px;line-height:18px;overflow:hidden;width:2.25em;font-weight:400;transition:width 250ms cubic-bezier(.16,1,.3,1)}
      .unit-reel[data-mode="ttft"]{width:.45em;font-weight:500}
      .unit-track{display:block;position:relative;top:0}
      .unit-reel[data-mode="ttft"] .unit-track{top:-18px}
      .unit-face{display:block;height:18px;line-height:18px;white-space:nowrap}
      .live-work-head{display:flex;align-items:center;gap:7px;min-width:0}
      .live-work-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:8px;background:color-mix(in srgb,var(--pulse-control) 82%,transparent);border:1px solid var(--pulse-separator);margin-bottom:8px;font-size:11px;line-height:16px}
      .live-work-banner[data-stage="retry"]{border-color:color-mix(in srgb,var(--pulse-warning) 50%,var(--pulse-border));color:var(--pulse-warning)}
      .live-work-banner[data-stage="wait"]{border-color:color-mix(in srgb,var(--pulse-accent) 45%,var(--pulse-border))}
      .live-work-stage-txt{font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
      .live-work-stage-dur{font-variant-numeric:tabular-nums;font-weight:600;color:var(--pulse-foreground);white-space:nowrap;flex:none}
      .live-work-banner[data-stage="retry"] .live-work-stage-dur{color:var(--pulse-warning)}
      .live-work-kpis{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.05fr) minmax(0,1.15fr);gap:6px;margin-bottom:8px}
      .live-work-kpis strong{font-size:11.5px;white-space:nowrap}
      .live-work-diag{margin:0 0 8px;padding:6px 8px;border-radius:7px;font-size:10px;line-height:15px;color:var(--pulse-warning);background:color-mix(in srgb,var(--pulse-warning) 10%,var(--pulse-control));border:1px solid color-mix(in srgb,var(--pulse-warning) 35%,var(--pulse-separator))}
      .live-work-diag[hidden]{display:none}
      .lw-trace-box{margin:0}
      .lw-trace-list{max-height:196px}
      .trace-sub{color:var(--pulse-muted);font-size:9px;margin-left:4px;font-weight:400}
      .live-anchor-pill{position:fixed;left:0;top:0;right:auto;bottom:auto;margin:0;z-index:10;display:inline-flex;align-items:center;gap:5px;max-width:min(360px,calc(100vw - 24px));padding:3px 9px;border-radius:999px;border:1px solid var(--pulse-border);background:color-mix(in srgb,var(--pulse-card) 92%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 2px 10px var(--pulse-shadow);color:var(--pulse-foreground);font:inherit;font-size:10.5px;line-height:15px;cursor:pointer;will-change:transform;contain:layout style}
      .live-anchor-pill[hidden]{display:none}
      .live-anchor-pill[data-stage="wait"],.live-anchor-pill[data-stage="compacting"]{border-color:color-mix(in srgb,var(--pulse-accent) 45%,var(--pulse-border))}
      .live-anchor-pill[data-stage="retry"]{border-color:color-mix(in srgb,var(--pulse-warning) 55%,var(--pulse-border));color:var(--pulse-warning)}
      .live-anchor-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
      .mini-speed-live{color:var(--pulse-emphasis);margin-top:2px}.mini-speed-live[hidden]{display:none}.mini-speed-live[data-stage="retry"]{color:var(--pulse-warning)}
      .work-trace-box{margin:0 0 6px;padding:6px 8px;border-radius:7px;background:color-mix(in srgb,var(--pulse-control) 75%,transparent);border:1px solid var(--pulse-separator)}
      .work-trace-collapsible{padding:4px 8px}
      .work-trace-box[hidden]{display:none}
      .work-trace-head{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:9.5px;color:var(--pulse-muted);margin-bottom:4px;font-weight:600}
      .work-trace-toggle{position:relative;isolation:isolate;display:flex;align-items:center;justify-content:space-between;gap:6px;width:calc(100% + 8px);margin:-1px -4px;padding:3px 4px;border:0;border-radius:5px;background:transparent;color:var(--pulse-muted);font:inherit;font-size:9.5px;font-weight:600;text-align:left;cursor:pointer;transition:color 140ms ease}
      .work-trace-toggle::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.97);transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
      .work-trace-toggle:hover{color:var(--pulse-foreground)}.work-trace-toggle:hover::before{opacity:.75;transform:scale(1)}.work-trace-toggle:active::before{transform:scale(.98);transition-duration:75ms}
      .work-trace-left{display:flex;align-items:center;min-width:0;flex:none}
      .work-trace-right{display:flex;align-items:center;justify-content:flex-end;gap:5px;min-width:0;flex:1}
      .work-trace-panel-inner{padding:5px 0 2px}
      .work-prev-fail{color:var(--pulse-warning);font-weight:500;font-size:9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.work-prev-fail[hidden]{display:none}
      .work-trace-list{display:flex;flex-direction:column;gap:3px;max-height:112px;overflow-y:auto;scrollbar-width:thin}
      .trace-row{display:grid;grid-template-columns:8px minmax(0,1fr) auto;align-items:center;gap:6px;font-size:10px;line-height:14px;color:var(--pulse-label)}
      .trace-dot{width:5px;height:5px;border-radius:50%;background:var(--pulse-muted);opacity:.65}
      .trace-row[data-status="running"] .trace-dot{background:var(--pulse-success);opacity:1}
      .trace-row[data-status="error"] .trace-dot,.trace-row[data-stage="retry"] .trace-dot{background:var(--pulse-warning);opacity:1}
      .trace-row[data-status="error"] .trace-lbl,.trace-row[data-stage="retry"] .trace-lbl{color:var(--pulse-warning);font-weight:500}
      .trace-row[data-status="running"] .trace-lbl{color:var(--pulse-foreground);font-weight:600}
      .trace-lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .trace-dur{color:var(--pulse-muted);font-variant-numeric:tabular-nums;font-size:9.5px;white-space:nowrap}
      .ctx-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:2px 0 8px}.ctx-top strong{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}.ctx-top span{font-size:11px;color:var(--pulse-label);font-variant-numeric:tabular-nums}
      .seg-track{display:flex;gap:1.5px;height:6px;border-radius:4px;background:var(--pulse-track);overflow:hidden;margin:0 0 10px}
      .seg-track>i{display:block;height:100%;min-width:2px;transition:width 180ms ease}
      .seg-track>i:first-child{border-radius:4px 0 0 4px}.seg-track>i:last-child{border-radius:0 4px 4px 0}.seg-track>i:only-child{border-radius:4px}
      .ctx-breakdown{display:flex;flex-direction:column;gap:5px;margin:2px 0 4px}.ctx-breakdown[hidden]{display:none}
      .ctx-row{display:grid;grid-template-columns:8px minmax(0,1fr) auto auto;align-items:center;gap:7px;font-size:11px;line-height:16px}
      .ctx-swatch{width:7px;height:7px;border-radius:2px;flex:none}
      .ctx-name{color:var(--pulse-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ctx-tok{color:var(--pulse-foreground);font-variant-numeric:tabular-nums;font-weight:500;text-align:right}
      .ctx-pct{color:var(--pulse-muted);font-size:10px;font-variant-numeric:tabular-nums;min-width:34px;text-align:right}
      .exit-stage{position:fixed;inset:0;margin:0;padding:0;border:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:transparent;visibility:visible!important;pointer-events:none;z-index:2147483000;overflow:visible}
      .exit-stage[hidden]{display:none}.exit-stage::backdrop{background:transparent;pointer-events:none}
      .mini-card{position:fixed;inset:auto;margin:0;z-index:2147483000;padding:7px 10px 8px;border-radius:9px;background:color-mix(in srgb,var(--pulse-card) 86%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 4px 16px var(--pulse-shadow);border:1px solid var(--pulse-border);color:var(--pulse-foreground);font-size:11px;pointer-events:none;overflow:hidden}
      .mini-card[hidden]{display:none}.mini-card::backdrop{background:transparent;pointer-events:none}
      .mini-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px;font-variant-numeric:tabular-nums}.mini-head strong{font-size:12px;font-weight:600;white-space:nowrap}.mini-head span{font-size:10px;color:var(--pulse-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mini-sub{display:flex;align-items:center;gap:5px;font-size:10px;line-height:14px;color:var(--pulse-muted);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mini-sub.live-active{color:var(--pulse-label)}
      .mini-track{height:4px;border-radius:3px;background:var(--pulse-track);overflow:hidden;margin-top:1px}.mini-track i{display:block;height:100%;width:0;border-radius:3px;background:var(--pulse-accent);transition:width 180ms cubic-bezier(.22,1,.36,1)}
      .card{background:linear-gradient(145deg,color-mix(in srgb,var(--pulse-card) 88%,transparent),color-mix(in srgb,var(--pulse-card-end) 88%,transparent));backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);overflow-x:hidden}
      .card[data-animating="1"]{overflow:hidden!important}
      .chip{position:relative;isolation:isolate;background:transparent!important;transition:color 150ms ease}
      .chip::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.88);transition:transform 210ms cubic-bezier(.22,1,.36,1),opacity 150ms ease;z-index:-1;pointer-events:none}
      .chip:hover,.chip[aria-expanded=true]{background:transparent!important;color:var(--pulse-hover-text)}
      .chip:hover::before,.chip[aria-expanded=true]::before{opacity:1;transform:scale(1)}
      .chip:active::before{transform:scale(.93);transition-duration:75ms}
      .chip svg,.chip .context-ring{transition:transform 210ms cubic-bezier(.22,1,.36,1)}
      .chip:hover svg,.chip:hover .context-ring{transform:scale(1.1)}
      .chip:active svg,.chip:active .context-ring{transform:scale(.9);transition-duration:75ms}
      .refresh svg{transition:transform 200ms cubic-bezier(.22,1,.36,1)}
      .refresh:hover:not([aria-busy=true]) svg{transform:scale(1.12)}
      .refresh:active:not([aria-busy=true]) svg{transform:scale(.9);transition-duration:75ms}
      .ide-quota-wrap[hidden]{display:none}
      @media(prefers-reduced-motion:reduce){.chip::before,.chip svg,.chip .context-ring,.sample-pill::before,.update-btn::before,.language-options .language-button::before,.language-guide button::before,#guide-open svg,.refresh svg,.work-toggle::before,.work-trace-toggle,.work-trace-toggle::before,.work-chevron,.work-panel,.work-panel-inner,.work-trace-panel,.work-row,.work-track>i,.speed-gauge>*,.gauge-ring,.gauge-hand-main,.gauge-hand-hour,.unit-reel,.unit-track,.odo-col,.odo-strip{transition:none}[data-card="speed"][data-mode="ttft"] .gauge-hand-main,[data-card="speed"][data-mode="ttft"] .gauge-hand-hour{animation:none}}
    `;root.append(guideStyle);
    const runUpdateAction=async payload=>{
      if(!host()?.runUpdate)return;
      try{
        const next=await host().runUpdate(payload);
        if(next&&typeof next==='object'&&data){data.update=next;renderUpdateRow();}
      }catch{}
    };
    $('update-action').addEventListener('click',()=>{
      const u=data?.update;if(!u||u.status==='checking'||u.status==='updating')return;
      const action=u.updateAvailable&&u.hasAssets&&!u.devCheckout?'apply':'check';
      if(data.update)data.update={...u,status:action==='apply'?'updating':'checking'};
      renderUpdateRow();
      void runUpdateAction({action});
    });
    $('update-auto').addEventListener('click',()=>{
      const u=data?.update;if(!u)return;
      void runUpdateAction({action:'set-auto',autoUpdate:!u.autoUpdate});
    });
    $('guide-close').addEventListener('click',()=>void dismissGuide());
    $('guide-open').addEventListener('click',()=>{guideOpened=true;show('context',{pinned:true});$('card-language-zh').scrollIntoView({block:'nearest'});$('card-language-zh').focus({preventScroll:true});});
    // Escape ancestor stacking/paint contexts; ordinary z-index cannot do this.
    if(typeof HTMLElement.prototype.showPopover==='function'){
      for(const card of root.querySelectorAll('.card:not([data-exit-ghost]),.mini-card:not([data-exit-ghost])'))card.setAttribute('popover','manual');
      $('exit-stage')?.setAttribute('popover','manual');
    }
    if(typeof guide.showPopover==='function')guide.setAttribute('popover','manual');
    themeController=theme.attach(node,{embedded:true});
    report('mounted',{editorFound:true,composerFound:true});
    observeComposer();
    for(const pill of root.querySelectorAll('.sample-pill')){
      pill.addEventListener('click',()=>{
        const ms=Number(pill.dataset.sampleMs);
        if(!SAMPLE_OPTIONS.includes(ms))return;
        sampleIntervalMs=ms;
        localSet('ag-pulse-tps-interval',String(ms));
        for(const b of bars)b.onSampleIntervalChanged(ms);
      });
    }
    const traceToggle=$('work-trace-toggle'),tracePanel=$('work-trace-panel');
    if(traceToggle&&tracePanel){
      setTracePanelState(traceExpanded,{immediate:true});
      traceToggle.addEventListener('click',()=>setTracePanelState(!traceExpanded));
    }
    const workToggle=$('work-toggle'),workPanel=$('work-panel');
    if(workToggle&&workPanel){
      setWorkPanelState(workExpanded,{immediate:true});
      workToggle.addEventListener('click',()=>setWorkPanelState(!workExpanded));
      const bindPhaseHover=container=>{
        if(!container)return;
        container.addEventListener('pointerover',e=>{
          const el=e.target?.closest?.('[data-phase]');
          setWorkHoverPhase(el?el.dataset.phase:'');
        });
        container.addEventListener('pointerleave',()=>setWorkHoverPhase(''));
      };
      bindPhaseHover($('work-track'));
      bindPhaseHover($('work-rows'));
    }
    const anchorPill=$('live-anchor-pill');
    if(anchorPill){
      anchorPill.addEventListener('click',e=>{
        e.stopPropagation();
        if(cardName==='live-work'){hide();return;}
        const r=anchorPill.getBoundingClientRect();
        show('live-work',{pinned:true,morphFrom:r.width>0?r:null,morphFromRadius:9});
      });
    }
    const chartSvg=$('tps-chart-svg');
    if(chartSvg){
      chartSvg.addEventListener('pointermove',event=>{
        const pts=displayedTpsPoints(data?.speed);
        if(!pts.length)return;
        const rect=chartSvg.getBoundingClientRect();
        if(rect.width<=0)return;
        const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
        const idx=pts.length===1?0:Math.round(ratio*(pts.length-1));
        if(idx!==tpsChartHoverIdx){tpsChartHoverIdx=idx;renderTpsChart();}
      });
      chartSvg.addEventListener('pointerleave',()=>{
        if(tpsChartHoverIdx!==null){tpsChartHoverIdx=null;renderTpsChart();}
      });
    }
    for(const chip of root.querySelectorAll('[data-card]')){
      const name=chip.dataset.card;
      chip.addEventListener('pointerenter',()=>hoverChip(name));
      chip.addEventListener('pointerleave',()=>leaveChip(name));
      chip.addEventListener('focus',()=>{if(chip.matches(':focus-visible'))show(name,{pinned:false});});
      chip.addEventListener('click',()=>{
        if(cardName===name)hide();
        else{
          const mini=$(`${name}-mini`);
          const fromMini=Boolean(mini&&!mini.hidden);
          const morphFrom=(fromMini?mini:chip).getBoundingClientRect();
          show(name,{pinned:true,morphFrom,morphFromRadius:fromMini?9:6});
        }
      });
    }
    for(const card of root.querySelectorAll('.card')){
      card.addEventListener('pointerenter',()=>clearTimeout(hoverTimer));card.addEventListener('pointerleave',scheduleHide);
    }
    // A host composer may focus its editor on bubbled clicks. Keep plugin
    // controls' mouse actions inside the shadow root while retaining their
    // default focus/click behavior and document-level outside-click dismissal.
    for(const type of ['pointerdown','mousedown','click'])root.addEventListener(type,event=>{
      if(type==='pointerdown'&&groupMenu&&!event.composedPath().some(el=>el===groupMenu||el?.classList?.contains?.('group-trigger')))closeGroup();
      event.stopPropagation();
    });
    node.addEventListener('pointerenter',()=>clearTimeout(hoverTimer));node.addEventListener('pointerleave',scheduleHide);
    root.addEventListener('focusout',()=>setTimeout(()=>{if(!cardEngaged())hide();},0));
    for(const button of root.querySelectorAll('.group-trigger'))button.addEventListener('click',()=>{
      const menu=button.parentElement.querySelector('.group-menu');const opening=menu.hidden;closeGroup();if(opening){groupMenu=menu;menu.hidden=false;button.setAttribute('aria-expanded','true');}
    });
    for(const button of root.querySelectorAll('.refresh'))button.addEventListener('click',refreshManually);
    for(const button of root.querySelectorAll('[data-language-choice]'))button.addEventListener('click',()=>{closeGroup();void preferences.choose(button.dataset.languageChoice);});
    if(window.__agPulseUsageFactory){
      const section=document.createElement('div');section.id='usage-entry';section.hidden=true;
      setMarkup(section,'<dl class="usage-summary"><div><dt id="usage-today-label"></dt><dd><strong id="usage-today"></strong><span class="usage-unit">Token</span></dd></div><div><dt id="usage-month-label"></dt><dd><strong id="usage-month"></strong><span class="usage-unit">Token</span></dd></div></dl><button type="button" id="open-usage"><span id="usage-open-label"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></button>');($('cache-card-body')||$('cache-card')).append(section);
      const css=document.createElement('style');css.textContent='#usage-entry{border-top:1px solid var(--pulse-separator);padding-top:13px;margin-top:14px}#usage-entry[hidden]{display:none}';root.append(css);
      css.textContent+=`
        .usage-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding-bottom:13px;border-bottom:1px solid var(--pulse-separator)}
        .usage-summary>div{display:block;min-width:0;margin:0}.usage-summary dt{font-size:10px;line-height:16px;color:var(--pulse-muted);margin:0 0 5px}.usage-summary dd{display:flex;align-items:baseline;justify-content:flex-start;gap:5px;margin:0;white-space:nowrap;text-align:left;line-height:24px}
        .usage-summary strong{font-size:20px;font-weight:550;letter-spacing:-.5px;color:var(--pulse-foreground);font-variant-numeric:tabular-nums}.usage-unit{font-size:9px;letter-spacing:0;color:var(--pulse-muted)}
        #open-usage{position:relative;isolation:isolate;display:flex;justify-content:space-between;align-items:center;min-height:34px;gap:12px;width:calc(100% + 12px);margin:5px -6px -3px;padding:7px 6px;border:0;border-radius:6px;background:transparent;color:var(--pulse-label);font:inherit;font-size:11px;text-align:left;line-height:20px;transition:color 140ms ease}
        #open-usage::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.95);transition:transform 200ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
        #open-usage:hover{color:var(--pulse-foreground)}#open-usage:hover::before{opacity:1;transform:scale(1)}#open-usage:active::before{transform:scale(.96);transition-duration:75ms}
        #open-usage svg{width:14px;height:14px;color:var(--pulse-muted);flex:none;transition:transform 200ms cubic-bezier(.22,1,.36,1),color 140ms ease}
        #open-usage:hover svg{transform:translateX(3px);color:var(--pulse-foreground)}
      `;
      usageDashboard=window.__agPulseUsageFactory({root,language,setMarkup,hostLabel:surface?.usageHostLabel||'Antigravity',guideDismissed:usageGuideDismissed,onDismissGuide:async()=>{const saved=await host().setPreferences({usageGuideDismissed:true});if(saved?.usageGuideDismissed!==true)throw Error('Usage guide could not be saved');syncGuide(saved);},onLanguage:next=>preferences.choose(next),onRefresh:()=>refreshManually(),onPricing:host()?.updatePricing?input=>host().updatePricing(input):null,onRecalibrate:host()?.recalibrateQuota?()=>host().recalibrateQuota():null});
      $('usage-dashboard')?.addEventListener('close',()=>scheduleReconcile());
      const dissolveActiveCard=()=>{
        const active=cardName?$(`${cardName}-card`):null;
        if(active&&!active.hidden){
          const restSh=getComputedStyle(active).boxShadow;
          hide({immediate:true});
          playExitGhost(active,[
            {opacity:1,backdropFilter:'blur(16px)',webkitBackdropFilter:'blur(16px)',boxShadow:restSh},
            {opacity:0,backdropFilter:'blur(0px)',webkitBackdropFilter:'blur(0px)',boxShadow:zeroShadow(restSh)},
          ],{duration:POPOVER_MS,easing:MOTION_EASE});
        }else hide({immediate:true});
      };
      $('open-usage').addEventListener('click',()=>{
        const originRect=$('open-usage')?.getBoundingClientRect()||null;
        const trigger=root.querySelector('[data-card=cache]');
        dissolveActiveCard();
        usageDashboard.open(data?.usage,trigger,null,originRect);
        updateGuide({immediate:true});
      });
      const estEntry=document.createElement('div');estEntry.id='est-entry';estEntry.hidden=true;
      setMarkup(estEntry,'<button type="button" id="open-estimate"><span id="est-open-label"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></button>');
      $('context-card').querySelector('.quota-details').after(estEntry);
      css.textContent+=`
        #est-entry{border-top:1px solid var(--pulse-separator);margin-top:10px;padding-top:6px}#est-entry[hidden]{display:none}
        #open-estimate{position:relative;isolation:isolate;width:calc(100% + 12px);display:flex;align-items:center;justify-content:space-between;min-height:30px;gap:12px;margin:0 -6px;padding:5px 6px;border:0;border-radius:6px;background:transparent;color:var(--pulse-label);font:inherit;font-size:11px;text-align:left;cursor:pointer;transition:color 140ms ease}
        #open-estimate::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.95);transition:transform 200ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
        #open-estimate:hover{color:var(--pulse-foreground)}#open-estimate:hover::before{opacity:1;transform:scale(1)}#open-estimate:active::before{transform:scale(.96);transition-duration:75ms}
        #open-estimate svg{width:14px;height:14px;color:var(--pulse-muted);flex:none;transition:transform 200ms cubic-bezier(.22,1,.36,1),color 140ms ease}
        #open-estimate:hover svg{transform:translateX(3px);color:var(--pulse-foreground)}
      `;
      $('open-estimate').addEventListener('click',()=>{
        const originRect=$('open-estimate')?.getBoundingClientRect()||null;
        const trigger=root.querySelector('[data-card=context]');
        dissolveActiveCard();
        usageDashboard.open(data?.usage,trigger,'estimate',originRect);
        updateGuide({immediate:true});
      });
    }
    localize();
    restartSampleTimer();
    render();refresh(false,{sessionOnly:Boolean(sharedAccount&&Date.now()-lastGlobalFullFetch<25000)});syncComposerBusy();
  }
  function liveSecondsValue(base,startedAt){
    const startMs=startedAt?Date.parse(startedAt):NaN;
    const active=Number.isFinite(startMs);
    const extra=active?Math.max(0,(Date.now()-startMs)/1000):0;
    const total=typeof base==='number'&&Number.isFinite(base)?base+extra:(active?extra:null);
    return {total,active};
  }
  function shortElapsed(value){
    if(typeof value!=='number'||!Number.isFinite(value))return '—';
    const zh=language.language==='zh-CN';
    if(value<60)return `${value.toFixed(1)}${zh?'秒':'s'}`;
    const whole=Math.round(value),h=Math.floor(whole/3600),m=Math.floor(whole%3600/60),s=whole%60;
    if(h>0)return zh?`${h}小时${m}分`:`${h}h ${m}m`;
    return zh?`${m}分${s}秒`:`${m}m ${s}s`;
  }
  function isRedStopTone(val){
    if(!val||val==='none'||val==='transparent')return false;
    const m=String(val).match(/rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:[,/\s]+(\d+(?:\.\d+)?))?\s*\)/i);
    if(!m)return false;
    const r=Number(m[1]),g=Number(m[2]),b=Number(m[3]),a=m[4]===undefined?1:Number(m[4]);
    return a>0.4&&r>=180&&g<=105&&b<=105&&r-g>=85&&r-b>=85;
  }
  function isComposerStopVisible(){
    const scope=composer?.box||composer?.row;
    if(!scope?.isConnected)return false;
    const buttons=scope.querySelectorAll('button,[role="button"]');
    for(const btn of buttons){
      if(!btn.isConnected||node?.contains(btn)||composer?.branch?.contains(btn))continue;
      if(btn.closest('[hidden],[inert]')||getComputedStyle(btn).visibility==='hidden')continue;
      const rect=btn.getBoundingClientRect();
      if(rect.width<=0||rect.height<=0)continue;
      if(composer?.box&&btn.closest('[data-testid="agent-input-box"]')&&btn.closest('[data-testid="agent-input-box"]')!==composer.box)continue;
      const tid=btn.getAttribute('data-testid')||'';
      const tip=btn.getAttribute('data-tooltip-id')||'';
      const lbl=(btn.getAttribute('aria-label')||btn.getAttribute('title')||'').trim();
      if(/(?:^|-)(?:stop|cancel)(?:-|$)|send-button-(?:loading|pending)/i.test(tid))return true;
      if(/(?:^|-)(?:stop|cancel)(?:-|$)/i.test(tip))return true;
      if(/^(?:cancel|stop|取消|停止|终止|中断)(?:\b|\s|生成|任务|响应|generation|response|agent|running|$)/i.test(lbl))return true;
      if(composer?.row?.contains(btn)&&rect.width<=44&&rect.height<=44){
        const nodes=[btn,...btn.querySelectorAll('*')];
        for(const el of nodes){
          const cs=getComputedStyle(el);
          if(isRedStopTone(cs.backgroundColor)||isRedStopTone(cs.fill)||((el.tagName==='svg'||el.closest('svg'))&&isRedStopTone(cs.color)))return true;
        }
      }
    }
    return false;
  }
  function syncComposerBusy(){
    if(disposed||!node?.isConnected||!composer)return;
    const nextBusy=isComposerStopVisible();
    if(nextBusy===composerBusy)return;
    composerBusy=nextBusy;
    const now=Date.now();
    const cid=lastConversation||data?.speed?.conversationId||'';
    if(nextBusy){
      if(ttftState.convo!==cid){
        ttftState=cid&&ttftStates.has(cid)?{...ttftStates.get(cid)}:blankTtft(cid);
        if(ttftState.baseReqs<0&&typeof data?.speed?.requests==='number')ttftState.baseReqs=data.speed.requests;
      }
      const lt=data?.speed?.liveTiming,ls=data?.speed?.liveStream;
      if(!lt?.waitingUser&&!lt?.activeToolStartedAt&&!ls?.hasFirstToken&&(!lt?.isRunning||lt?.waitingFirstToken)&&ttftState.phase!=='waiting'){
        ttftState.phase='waiting';
        ttftState.waitKey='optimistic';
        ttftState.waitStartMs=now;
        ttftState.holdValue=null;
        ttftState.holdUntilMs=0;
        ttftState.optimisticUntilMs=now+20000;
        if(typeof data?.speed?.requests==='number')ttftState.baseReqs=data.speed.requests;
        else if(ttftState.baseReqs<0)ttftState.baseReqs=0;
        rememberTtft(ttftState);
        updateLiveTiming();
        renderLiveTpsReadouts();
        if(cardName==='speed')renderTpsChart();
      }
      if(!pending)refresh(false,{sessionOnly:true,forceSession:true});
    }else{
      ttftState.optimisticUntilMs=0;
      if(ttftState.phase==='waiting'&&!data?.speed?.liveTiming?.isRunning){
        ttftState.phase='idle';
        ttftState.waitKey='';
        rememberTtft(ttftState);
        updateLiveTiming();
        renderLiveTpsReadouts();
        if(cardName==='speed')renderTpsChart();
      }
      if(!pending)refresh(false,{sessionOnly:true,forceSession:true});
      else{
        const ep=requestEpoch;
        refreshRequest?.finally(()=>{
          if(!disposed&&ep===requestEpoch&&!composerBusy&&(data?.speed?.liveTiming?.isRunning||ttftState.phase==='waiting')){
            refresh(false,{sessionOnly:true,forceSession:true});
          }
        });
      }
    }
  }
  function syncTtftState(speed){
    const now=Date.now();
    const cid=lastConversation||speed?.conversationId||'';
    if(ttftState.convo!==cid){
      if(!ttftState.convo&&cid&&ttftState.phase==='waiting'&&composerBusy){
        ttftState.convo=cid;
      }else{
        if(ttftState.convo)rememberTtft(ttftState);
        ttftState=cid&&ttftStates.has(cid)?{...ttftStates.get(cid)}:blankTtft(cid);
      }
    }
    if(!speed){rememberTtft(ttftState);return;}
    const lt=speed.liveTiming,ls=speed.liveStream;
    const reqs=typeof speed.requests==='number'?speed.requests:0;
    const stopActive=composerBusy||(composer?isComposerStopVisible():false);
    const provisional=Boolean(speed._cached||speed.speedRefreshing||(speed.restoredFromHistory&&speed.liveTimingFresh!==true));
    if(lt?.isRunning&&lt?.waitingFirstToken){
      const parsed=lt.firstTokenWaitStartedAt?Date.parse(lt.firstTokenWaitStartedAt):NaN;
      const key=lt.waitingRequestKey||'';
      if(ttftState.phase!=='waiting'||(key&&ttftState.waitKey&&ttftState.waitKey!=='optimistic'&&key!==ttftState.waitKey)){
        ttftState.phase='waiting';
        ttftState.waitKey=key;
        ttftState.waitStartMs=Number.isFinite(parsed)?Math.min(now,parsed):now;
        ttftState.holdValue=null;
        ttftState.holdUntilMs=0;
        ttftState.optimisticUntilMs=0;
        ttftState.baseReqs=reqs;
      }else{
        if(key)ttftState.waitKey=key;
        ttftState.optimisticUntilMs=0;
        if(Number.isFinite(parsed)&&parsed<ttftState.waitStartMs)ttftState.waitStartMs=parsed;
      }
      rememberTtft(ttftState);
      return;
    }
    const stepIdx=ls?.hasFirstToken?(ls.stepIndex??-1):-1;
    const streamTtft=typeof ls?.firstTokenSeconds==='number'&&Number.isFinite(ls.firstTokenSeconds)&&ls.firstTokenSeconds>=0?ls.firstTokenSeconds:null;
    const latestTtft=typeof speed.latestTtftSeconds==='number'&&Number.isFinite(speed.latestTtftSeconds)&&speed.latestTtftSeconds>=0?speed.latestTtftSeconds:null;
    if(ttftState.baseReqs<0&&ttftState.phase!=='waiting'){
      ttftState.baseReqs=reqs;
      ttftState.lastSeenStepIdx=stepIdx;
      const streamStartedMs=ls?.startedAt?Date.parse(ls.startedAt):NaN;
      if(lt?.isRunning&&ls?.hasFirstToken&&streamTtft!==null&&Number.isFinite(streamStartedMs)&&now>=streamStartedMs&&now-streamStartedMs<TTFT_HOLD_MS){
        ttftState.phase='hold';
        ttftState.holdValue=streamTtft;
        ttftState.holdUntilMs=streamStartedMs+TTFT_HOLD_MS;
      }
      rememberTtft(ttftState);
      return;
    }
    if(ttftState.phase==='waiting'){
      if(ls?.hasFirstToken||(ttftState.baseReqs>=0&&reqs>ttftState.baseReqs)){
        const elapsedSec=Math.max(0.01,(now-ttftState.waitStartMs)/1000);
        ttftState.phase='hold';
        ttftState.holdValue=streamTtft??(ttftState.baseReqs>=0&&reqs>ttftState.baseReqs?latestTtft:null)??elapsedSec;
        ttftState.holdUntilMs=now+TTFT_HOLD_MS;
        ttftState.optimisticUntilMs=0;
        if(stepIdx>=0)ttftState.lastSeenStepIdx=stepIdx;
        ttftState.baseReqs=reqs;
        rememberTtft(ttftState);
        return;
      }
      if(lt?.isRunning&&lt.waitingFirstToken===false){
        ttftState.phase='idle';
        ttftState.waitKey='';
        ttftState.optimisticUntilMs=0;
        if(stepIdx>=0)ttftState.lastSeenStepIdx=stepIdx;
        ttftState.baseReqs=reqs;
        rememberTtft(ttftState);
        return;
      }
      const optimisticActive=ttftState.waitKey==='optimistic'&&stopActive&&now<(ttftState.optimisticUntilMs||0);
      if((!provisional||!stopActive)&&(lt?.isRunning||!optimisticActive)){
        ttftState.phase='idle';
        ttftState.waitKey='';
        ttftState.optimisticUntilMs=0;
        ttftState.baseReqs=reqs;
      }else if(ttftState.baseReqs<0){
        ttftState.baseReqs=reqs;
      }
      rememberTtft(ttftState);
      return;
    }
    if(ttftState.phase==='hold'){
      if(reqs>ttftState.baseReqs){
        ttftState.baseReqs=reqs;
        if(latestTtft!==null)ttftState.holdValue=latestTtft;
      }else if(streamTtft!==null&&stepIdx===ttftState.lastSeenStepIdx){
        ttftState.holdValue=streamTtft;
      }
      if(stepIdx>=0)ttftState.lastSeenStepIdx=stepIdx;
      if(now>=ttftState.holdUntilMs){
        ttftState.phase='idle';
        ttftState.holdValue=null;
        ttftState.holdUntilMs=0;
      }
      rememberTtft(ttftState);
      return;
    }
    if(lt?.isRunning&&ls?.hasFirstToken&&stepIdx>=0&&stepIdx!==ttftState.lastSeenStepIdx&&streamTtft!==null){
      ttftState.phase='hold';
      ttftState.holdValue=streamTtft;
      ttftState.holdUntilMs=now+TTFT_HOLD_MS;
      ttftState.lastSeenStepIdx=stepIdx;
      ttftState.baseReqs=reqs;
      rememberTtft(ttftState);
      return;
    }
    if(reqs>ttftState.baseReqs){
      ttftState.baseReqs=reqs;
      if(stepIdx>=0)ttftState.lastSeenStepIdx=stepIdx;
      if(latestTtft!==null){
        ttftState.phase='hold';
        ttftState.holdValue=latestTtft;
        ttftState.holdUntilMs=now+TTFT_HOLD_MS;
      }
    }
    rememberTtft(ttftState);
  }
  function updateLiveTiming(){
    if(!root)return;
    const now=Date.now();
    let expiredHold=false;
    if(ttftState.phase==='hold'&&now>=ttftState.holdUntilMs){
      ttftState.phase='idle';
      ttftState.holdValue=null;
      ttftState.holdUntilMs=0;
      expiredHold=true;
    }
    const speed=data?.speed;
    const lt=speed?.liveTiming;
    const running=Boolean(lt?.isRunning);
    if(ttftState.phase==='waiting'&&!running&&!composerBusy&&(ttftState.waitKey!=='optimistic'||!ttftState.optimisticUntilMs||now>=ttftState.optimisticUntilMs)){
      ttftState.phase='idle';
      ttftState.waitKey='';
      ttftState.optimisticUntilMs=0;
      rememberTtft(ttftState);
      expiredHold=true;
    }
    const m=liveSecondsValue(speed?.modelSeconds,running?lt?.activeModelStartedAt:null);
    const tl=liveSecondsValue(speed?.toolSeconds,running?lt?.activeToolStartedAt:null);
    const view=resolveSpeedModelView(speed);
    const waitingTtft=ttftState.phase==='waiting';
    const holdingTtft=ttftState.phase==='hold'&&now<ttftState.holdUntilMs&&typeof ttftState.holdValue==='number'&&Number.isFinite(ttftState.holdValue);
    const liveWaitSec=waitingTtft?Math.max(0,(now-ttftState.waitStartMs)/1000):null;
    const cardWaitingTtft=view.isViewingActive&&waitingTtft;
    const cardHoldingTtft=view.isViewingActive&&holdingTtft;
    const cardTtftSec=view.item?view.item.ttftSeconds:speed?.ttftSeconds;
    const ttftCell=$('ttft-cell'),ttftLbl=$('ttft-label');
    const ttftKey=(cardWaitingTtft||cardHoldingTtft)?'firstToken':'ttft';
    if(ttftLbl&&ttftLbl.dataset.i18n!==ttftKey)ttftLbl.dataset.i18n=ttftKey;
    text('ttft-label',t(ttftKey));
    ttftCell?.classList.toggle('ttft-waiting',cardWaitingTtft);
    ttftCell?.classList.toggle('ttft-landed',cardHoldingTtft);
    text('ttft',cardWaitingTtft?seconds(liveWaitSec):cardHoldingTtft?seconds(ttftState.holdValue):seconds(cardTtftSec));
    text('model-time',seconds(m.total));
    text('tool-time',seconds(tl.total));
    $('model-time-cell')?.classList.toggle('live-active',m.active);
    $('tool-time-cell')?.classList.toggle('live-active',tl.active);
    $('mini-speed-row')?.classList.toggle('live-active',m.active||tl.active||waitingTtft);
    text('mini-speed-times',!speed&&!running?t('waitingRequest'):`${t('miniModel')} ${shortElapsed(m.total)} · ${t('miniTool')} ${shortElapsed(tl.total)}`);
    if(waitingTtft){
      text('mini-speed-avg',`${t('firstToken')} ${shortElapsed(liveWaitSec)}`);
    }else if(holdingTtft){
      text('mini-speed-avg',t('ttftLiveBadge',{value:shortElapsed(ttftState.holdValue)}));
    }else if(expiredHold){
      renderLiveTpsReadouts(now);
    }
    const speedChip=root.querySelector('[data-card="speed"]');
    if(running||waitingTtft||expiredHold||speedChip?.getAttribute('data-mode')==='ttft')renderLiveTpsReadouts(now);
    renderWorkBreakdown(now);
    if(cardName==='live-work')renderLiveWorkCard(now);
    if(expiredHold)renderTpsChart();
  }
  function effectiveStreamAvgTps(speed){
    return typeof speed?.outputTps==='number'&&Number.isFinite(speed.outputTps)?speed.outputTps:(typeof speed?.tps==='number'&&Number.isFinite(speed.tps)?speed.tps:null);
  }
  function effectiveAvgTps(speed){
    return effectiveStreamAvgTps(speed)??(typeof speed?.workingTps==='number'&&Number.isFinite(speed.workingTps)?speed.workingTps:null);
  }
  function effectiveLatestTps(speed){
    return typeof speed?.latestOutputTps==='number'&&Number.isFinite(speed.latestOutputTps)?speed.latestOutputTps:(typeof speed?.latestTps==='number'&&Number.isFinite(speed.latestTps)?speed.latestTps:(typeof speed?.latestWorkingTps==='number'&&Number.isFinite(speed.latestWorkingTps)?speed.latestWorkingTps:null));
  }
  function isModelActivelyGenerating(speed){
    const lt=speed?.liveTiming;
    return Boolean(lt?.isRunning&&(speed?.liveStream||(lt?.activeModelStartedAt&&!lt?.activeToolStartedAt)));
  }
  function resolveSpeedModelView(speed){
    const list=Array.isArray(speed?.modelTps)?speed.modelTps:[];
    const activeItem=list.find(m=>m.active)||list[0]||null;
    const selectedItem=(selectedModelKey&&list.find(m=>m.key===selectedModelKey))||activeItem;
    if(selectedModelKey&&(!selectedItem||selectedItem.key!==selectedModelKey))selectedModelKey=null;
    const isViewingActive=!selectedItem||!activeItem||selectedItem.key===activeItem.key;
    return {list,activeItem,item:selectedItem,isViewingActive};
  }
  function displayedTpsPoints(speed){
    const view=resolveSpeedModelView(speed);
    if(view.isViewingActive||!view.item)return tpsSeries;
    const useStreamHist=Boolean(view.item.tpsHistory?.length);
    const src=useStreamHist?view.item.tpsHistory:(view.item.workingHistory||[]);
    const allowZero=!useStreamHist&&Boolean(src.length);
    const hist=src.map(p=>p?.tps).filter(n=>typeof n==='number'&&Number.isFinite(n)&&(allowZero?n>=0:n>0));
    if(hist.length)return hist.slice(-24);
    const fallback=effectiveLatestTps(view.item)??effectiveAvgTps(view.item);
    return fallback!==null?[fallback]:[];
  }
  function animateSpeedModelSwap(){
    if(!root||cardName!=='speed'||densityMedia.matches)return;
    for(const id of ['speed-hero-tps','model-time','tool-time','ttft','tps-last-avg']){
      const el=$(id);
      if(!el?.animate)continue;
      el.animate([
        {opacity:0.25,transform:'translateY(4px)'},
        {opacity:1,transform:'translateY(0px)'},
      ],{duration:190,easing:MOTION_EASE});
    }
  }
  function renderSpeedModels(speed){
    const bar=$('speed-model-bar'),nameEl=$('speed-model-name'),idEl=$('speed-model-id');
    const wrap=$('speed-models'),listEl=$('speed-models-list'),cntEl=$('speed-models-count');
    const view=resolveSpeedModelView(speed);
    const dispName=view.item?.model||speed?.model||'';
    const dispId=view.item?.modelId||speed?.modelId||'';
    if(bar&&nameEl&&idEl){
      const hasAny=Boolean(dispName||dispId);
      hidden(bar,!hasAny);
      if(hasAny){
        const leftTxt=dispName||dispId;
        const rightTxt=dispId||'';
        if(nameEl.textContent!==leftTxt)nameEl.textContent=leftTxt;
        nameEl.title=leftTxt;
        if(idEl.textContent!==rightTxt)idEl.textContent=rightTxt;
        idEl.title=rightTxt;
      }
    }
    const nextModelKey=view.item?.key||(dispName||dispId?`${dispName}|${dispId}`:null);
    if(lastRenderedModelKey&&nextModelKey&&lastRenderedModelKey!==nextModelKey){
      animateSpeedModelSwap();
    }
    lastRenderedModelKey=nextModelKey;
    if(!wrap||!listEl)return;
    if(view.list.length<2){
      hidden(wrap,true);
      if(listEl.dataset.sig){delete listEl.dataset.sig;listEl.replaceChildren();}
      return;
    }
    hidden(wrap,false);
    if(cntEl)text('speed-models-count',String(view.list.length));
    const selKey=view.item?.key||'';
    const sig=view.list.map(m=>`${m.key}:${m.active?1:0}:${m.requests}:${rate(effectiveAvgTps(m))}:${m.key===selKey?1:0}`).join('|')+'|'+language.language;
    if(listEl.dataset.sig===sig&&listEl.childElementCount===view.list.length)return;
    listEl.dataset.sig=sig;
    listEl.replaceChildren(...view.list.map(m=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='speed-model-row';
      btn.setAttribute('role','option');
      const isSel=m.key===selKey;
      btn.setAttribute('aria-selected',String(isSel));
      btn.dataset.modelKey=m.key;
      const left=document.createElement('span');left.className='speed-model-row-l';
      const title=document.createElement('span');title.className='speed-model-row-title';
      const nm=document.createElement('span');nm.textContent=m.model||m.modelId||'—';nm.title=nm.textContent;
      title.append(nm);
      if(m.active){
        const tag=document.createElement('span');tag.className='speed-model-now';tag.textContent=t('tpsCurrent');
        title.append(tag);
      }
      left.append(title);
      if(m.modelId&&m.modelId!==m.model){
        const mid=document.createElement('code');mid.className='speed-model-row-id';mid.textContent=m.modelId;mid.title=m.modelId;
        left.append(mid);
      }
      const right=document.createElement('span');right.className='speed-model-row-r';
      const avgM=effectiveAvgTps(m);
      const tpsEl=document.createElement('strong');tpsEl.className='speed-model-row-tps';tpsEl.textContent=avgM!==null?`${rate(avgM)} tok/s`:'—';
      const reqEl=document.createElement('span');reqEl.className='speed-model-row-req';reqEl.textContent=t('tpsModelReqs',{n:m.requests});
      right.append(tpsEl,reqEl);
      btn.append(left,right);
      btn.addEventListener('click',()=>{
        const nextKey=m.active?null:m.key;
        if((selectedModelKey||view.activeItem?.key)===m.key)return;
        selectedModelKey=nextKey;
        tpsChartHoverIdx=null;
        renderSpeedModels(data?.speed);
        renderLiveTpsReadouts();
        renderTpsChart();
        updateLiveTiming();
        position();
      });
      return btn;
    }));
  }
  function liveWorkingMetrics(speed,now=Date.now()){
    const baseTokens=typeof speed?.activeModelOutputTokens==='number'&&Number.isFinite(speed.activeModelOutputTokens)
      ? speed.activeModelOutputTokens
      : (typeof speed?.counts?.output==='number'?speed.counts.output:0);
    const lt=speed?.liveTiming,ls=speed?.liveStream;
    const running=Boolean(lt?.isRunning);
    const liveBytes=running&&typeof ls?.bytes==='number'&&Number.isFinite(ls.bytes)&&ls.bytes>0?ls.bytes:0;
    const estLiveTokens=liveBytes>0?Math.round(liveBytes/3.7):0;
    const hasModelBase=typeof speed?.activeModelWorkingSeconds==='number'&&Number.isFinite(speed.activeModelWorkingSeconds);
    const hasBaseWorking=hasModelBase?speed.activeModelWorkingSeconds>0:(typeof speed?.workingSeconds==='number'&&Number.isFinite(speed.workingSeconds)&&speed.workingSeconds>0);
    const baseSec=hasModelBase?speed.activeModelWorkingSeconds:(hasBaseWorking?speed.workingSeconds:0);
    let sinceMs=lt?.liveWorkingSince?Date.parse(lt.liveWorkingSince):NaN;
    if(!Number.isFinite(sinceMs)&&ttftState.phase==='waiting'&&ttftState.waitStartMs>0)sinceMs=ttftState.waitStartMs;
    if(!Number.isFinite(sinceMs)&&running){
      const fallbackStart=lt.activeToolStartedAt||lt.activeModelStartedAt;
      if(fallbackStart)sinceMs=Date.parse(fallbackStart);
    }
    const settledEndMs=lt?.lastSettledEndAt?Date.parse(lt.lastSettledEndAt):0;
    if(Number.isFinite(sinceMs)&&Number.isFinite(settledEndMs)&&settledEndMs>sinceMs)sinceMs=settledEndMs;
    const extraSec=(running||ttftState.phase==='waiting')&&Number.isFinite(sinceMs)?Math.max(0,(now-sinceMs)/1000):0;
    const missingHistoricalBase=baseTokens>0&&!hasBaseWorking;
    const totalSec=baseSec+extraSec;
    const totalTok=baseTokens+estLiveTokens;
    const avgTps=missingHistoricalBase
      ? null
      : (totalSec>0&&totalTok>0&&(hasBaseWorking||totalSec>=0.5)
        ? totalTok/totalSec
        : (totalSec>=5&&totalTok===0&&(speed?.liveActivity?.retryAttempts>0||running)?0:null));
    let cycleTps=null;
    if(running&&ls?.hasFirstToken){
      const cycStart=lt.firstTokenWaitStartedAt?Date.parse(lt.firstTokenWaitStartedAt):(ls.startedAt?Date.parse(ls.startedAt):NaN);
      const cycSec=Number.isFinite(cycStart)?Math.max(0.5,(now-cycStart)/1000):0;
      if(estLiveTokens>0&&cycSec>=1)cycleTps=estLiveTokens/cycSec;
    }
    return {avgTps,cycleTps,totalSec,totalTok,extraSec,estLiveTokens};
  }
  function renderTraceList(traceList,traceItems,now,{rich=false}={}){
    if(!traceList)return;
    const rowData=traceItems.map(it=>{
      let lbl='',sub='';
      if(it.kind==='error'){
        const base=it.status==='running'?t('workStageRetry',{n:it.attempt||1}):t('traceAttempt',{n:it.attempt||1});
        lbl=`${base}: ${formatErrText(it.errKind,it.errDetail)}${it.tool?` · ${it.tool}`:''}`;
      }else if(it.kind==='compact'){
        lbl=it.tool==='/compact'?`${t('phaseCompacting')} (/compact)`:t('phaseCompacting');
      }else if(it.kind==='tool'){
        const st=t(WORK_STAGE_KEYS[it.stage]||'workStageOther');
        lbl=it.tool?`${it.tool} · ${st}`:st;
      }else{
        const st=t(WORK_STAGE_KEYS[it.stage]||'workStageOther');
        lbl=it.tool&&it.tool!=='tool_calls'?`${st} · ${it.tool}`:st;
      }
      if(rich){
        const details=[];
        if(typeof it.thinkingSec==='number'&&it.thinkingSec>0)details.push(t('liveWorkThinkTag',{sec:shortElapsed(it.thinkingSec)}));
        if(typeof it.responseTokens==='number'&&it.responseTokens>0)details.push(`${compact(it.responseTokens)} tok`);
        if(typeof it.thinkingTokens==='number'&&it.thinkingTokens>0)details.push(`${compact(it.thinkingTokens)} thk`);
        if(it.streamBytes>0&&!it.responseTokens)details.push(`~${compact(Math.round(it.streamBytes/3.7))} tok`);
        if(details.length)sub=details.join(' · ');
      }
      let dur='';
      if(it.status==='running'&&it.startedAt){
        const stMs=Date.parse(it.startedAt);
        const sec=Number.isFinite(stMs)?Math.max(0,(now-stMs)/1000):null;
        dur=sec!==null?`${t('traceRunning')} ${shortElapsed(sec)}`:t('traceRunning');
      }else if(typeof it.durationSec==='number'&&Number.isFinite(it.durationSec)){
        dur=it.status==='error'?`${t('traceError')} · ${shortElapsed(it.durationSec)}`:shortElapsed(it.durationSec);
      }else{
        dur=t(it.status==='running'?'traceRunning':it.status==='error'?'traceError':'traceDone');
      }
      return {status:it.status||'done',stage:it.stage||'',lbl,sub,dur};
    });
    const sig=rowData.map(r=>`${r.status}:${r.stage}:${r.lbl}:${r.sub}:${r.dur}`).join('|')+'|'+language.language;
    if(traceList.dataset.sig===sig)return;
    const hasLayout=traceList.clientHeight>0;
    const prevTop=traceList.scrollTop;
    const prevMax=Math.max(0,traceList.scrollHeight-traceList.clientHeight);
    const stick=!hasLayout?(traceList._stickBottom!==false):(prevMax<=1||prevTop>=prevMax-14);
    traceList.dataset.sig=sig;
    traceList.replaceChildren(...rowData.map(r=>{
      const row=document.createElement('div');
      row.className='trace-row';
      row.dataset.status=r.status;
      if(r.stage)row.dataset.stage=r.stage;
      const dt=document.createElement('i');dt.className='trace-dot';dt.setAttribute('aria-hidden','true');
      const lb=document.createElement('span');lb.className='trace-lbl';lb.textContent=r.lbl;lb.title=r.sub?`${r.lbl} (${r.sub})`:r.lbl;
      if(r.sub){const sb=document.createElement('span');sb.className='trace-sub';sb.textContent=r.sub;lb.append(sb);}
      const du=document.createElement('span');du.className='trace-dur';du.textContent=r.dur;
      row.append(dt,lb,du);
      return row;
    }));
    traceList._stickBottom=stick;
    if(stick)traceList.scrollTop=traceList.scrollHeight;
    else traceList.scrollTop=Math.min(prevTop,Math.max(0,traceList.scrollHeight-traceList.clientHeight));
  }
  function renderLiveWorkCard(now=Date.now()){
    const card=$('live-work-card');
    if(!card||cardName!=='live-work')return;
    const speed=data?.speed,lt=speed?.liveTiming,act=speed?.liveActivity;
    const running=Boolean(lt?.isRunning);
    const waitingOptimistic=ttftState.phase==='waiting';
    const liveStage=act?.stage||(running?(speed?.liveStream?.hasFirstToken?'generating':lt?.activeToolStartedAt?'other':'wait'):waitingOptimistic?'wait':'');
    attribute(card,'data-active',liveStage?'1':'');
    attribute(card,'data-stage',liveStage||'');
    const banner=$('live-work-banner');
    if(banner)attribute(banner,'data-stage',liveStage||'');
    text('live-work-badge',speed?.model||'—');
    if(liveStage){
      let stageStartMs=act?.startedAt?Date.parse(act.startedAt):NaN;
      if(!Number.isFinite(stageStartMs)&&waitingOptimistic&&ttftState.waitStartMs>0)stageStartMs=ttftState.waitStartMs;
      if(!Number.isFinite(stageStartMs)&&running){
        const fallback=lt?.activeToolStartedAt||lt?.activeModelStartedAt;
        if(fallback)stageStartMs=Date.parse(fallback);
      }
      const elapsedSec=Number.isFinite(stageStartMs)?Math.max(0,(now-stageStartMs)/1000):null;
      let stageText='';
      if(liveStage==='retry'){
        const reason=formatErrText(act?.errKind,act?.errDetail);
        const n=act?.retryAttempts||1;
        const base=act?.subStage==='compacting'?t('workStageCompactRetry',{n}):t('workStageRetry',{n});
        const extraTool=act?.tool&&act.tool!=='/compact'?` · ${act.tool}`:'';
        stageText=`${base}: ${reason}${extraTool}`;
      }else{
        const baseLbl=t(WORK_STAGE_KEYS[liveStage]||'workStageOther');
        const toolPart=act?.tool&&act.tool!=='/compact'&&liveStage!=='compacting'?` · ${act.tool}`:'';
        const cntTxt=(act?.activeToolCount||0)>1?` ×${act.activeToolCount}`:'';
        stageText=`${baseLbl}${toolPart}${cntTxt}`;
      }
      text('live-work-stage-txt',stageText);
      text('live-work-stage-dur',elapsedSec!==null?shortElapsed(elapsedSec):'—');
    }else{
      text('live-work-stage-txt',t('liveWorkIdle'));
      text('live-work-stage-dur','—');
    }
    const turnStartMs=act?.turnStartedAt?Date.parse(act.turnStartedAt):(waitingOptimistic&&ttftState.waitStartMs>0?ttftState.waitStartMs:NaN);
    const turnElapsedSec=Number.isFinite(turnStartMs)?Math.max(0,(now-turnStartMs)/1000):null;
    text('lw-turn-elapsed',turnElapsedSec!==null?shortElapsed(turnElapsedSec):'—');
    const stepMeta=(act?.streamBytes||0)>0
      ? t('liveWorkStreamTag',{tok:compact(Math.max(1,Math.round(act.streamBytes/3.7)))})
      : (act?.activeToolCount||0)>1
        ? t('liveWorkToolsCount',{n:act.activeToolCount})
        : waitingOptimistic
          ? t('workStageWait')
          : liveStage
            ? t(WORK_STAGE_KEYS[liveStage]||'workStageOther')
            : '—';
    text('lw-step-meta',stepMeta);
    const turnReqs=typeof act?.turnRequests==='number'?act.turnRequests:0;
    const turnTools=typeof act?.turnToolCount==='number'?act.turnToolCount:0;
    text('lw-turn-ops',(turnReqs||turnTools)?t('liveWorkReqOps',{reqs:turnReqs,tools:turnTools}):'—');
    const diag=$('live-work-diag');
    if(diag){
      const pf=speed?.previousFailure;
      const diagTxt=liveStage==='retry'
        ? `${t('workStageRetry',{n:act?.retryAttempts||1})}: ${formatErrText(act?.errKind,act?.errDetail)}`
        : pf ? t('workPrevFail',{n:pf.count||1,reason:formatErrText(pf.kind,pf.detail)}) : '';
      hidden(diag,!diagTxt);
      if(diag.textContent!==diagTxt)diag.textContent=diagTxt;
    }
    const traceItems=Array.isArray(speed?.recentTrace)?speed.recentTrace:[];
    text('lw-trace-count',traceItems.length?`${traceItems.length}`:'');
    renderTraceList($('lw-trace-list'),traceItems,now,{rich:true});
  }
  function renderWorkBreakdown(now=Date.now()){
    if(!root)return;
    const secEl=$('work-section'),stageEl=$('work-stage'),track=$('work-track'),rowsEl=$('work-rows');
    if(!secEl||!stageEl)return;
    const speed=data?.speed,lt=speed?.liveTiming,act=speed?.liveActivity;
    const running=Boolean(lt?.isRunning);
    const waitingOptimistic=ttftState.phase==='waiting';
    let liveStage=act?.stage||(running?(speed?.liveStream?.hasFirstToken?'generating':lt?.activeToolStartedAt?'other':'wait'):waitingOptimistic?'wait':'');
    let stageText='',anchorText='';
    if(liveStage){
      let stageStartMs=act?.startedAt?Date.parse(act.startedAt):NaN;
      if(!Number.isFinite(stageStartMs)&&waitingOptimistic&&ttftState.waitStartMs>0)stageStartMs=ttftState.waitStartMs;
      if(!Number.isFinite(stageStartMs)&&running){
        const fallback=lt?.activeToolStartedAt||lt?.activeModelStartedAt;
        if(fallback)stageStartMs=Date.parse(fallback);
      }
      const elapsedSec=Number.isFinite(stageStartMs)?Math.max(0,(now-stageStartMs)/1000):null;
      const durTxt=elapsedSec!==null?` (${shortElapsed(elapsedSec)})`:'';
      if(liveStage==='retry'){
        const reason=formatErrText(act?.errKind,act?.errDetail);
        const n=act?.retryAttempts||1;
        const base=act?.subStage==='compacting'?t('workStageCompactRetry',{n}):t('workStageRetry',{n});
        const extraTool=act?.tool&&act.tool!=='/compact'?` · ${act.tool}`:'';
        stageText=`${base}: ${reason}${extraTool}${durTxt}`;
        anchorText=`${base}: ${reason}${durTxt}`;
      }else{
        const baseLbl=t(WORK_STAGE_KEYS[liveStage]||'workStageOther');
        const toolPart=act?.tool&&act.tool!=='/compact'&&liveStage!=='compacting'?` · ${act.tool}`:'';
        const cntTxt=(act?.activeToolCount||0)>1?` ×${act.activeToolCount}`:'';
        stageText=`${baseLbl}${toolPart}${cntTxt}${durTxt}`;
        anchorText=`${baseLbl}${toolPart}${cntTxt}${durTxt}`;
      }
      attribute(secEl,'data-stage',liveStage);
      if(stageEl.dataset.i18n)delete stageEl.dataset.i18n;
      text('work-stage',stageText);
    }else{
      attribute(secEl,'data-stage','');
      if(stageEl.dataset.i18n!=='workDetails')stageEl.dataset.i18n='workDetails';
      text('work-stage',t('workDetails'));
    }
    const miniLive=$('mini-speed-live');
    if(miniLive){
      hidden(miniLive,!liveStage||!stageText);
      attribute(miniLive,'data-stage',liveStage||'');
      if(miniLive.textContent!==stageText)miniLive.textContent=stageText;
    }
    const anchorTxtEl=$('live-anchor-text');
    if(anchorTxtEl){
      const nextAnchor=anchorText||'';
      if(anchorTxtEl.textContent!==nextAnchor)anchorTxtEl.textContent=nextAnchor;
    }
    positionAnchorPill();
    syncAnchorTrackingLoop();
    if((!workExpanded&&!workPanelAnim)||!track||!rowsEl)return;
    const traceBox=$('work-trace-box'),prevFailEl=$('work-prev-fail'),traceList=$('work-trace-list');
    const pf=speed?.previousFailure;
    const traceItems=Array.isArray(speed?.recentTrace)?speed.recentTrace:[];
    const showTraceBox=Boolean(traceBox&&(traceItems.length||pf)&&(liveStage||pf||workExpanded||workPanelAnim||traceItems.some(it=>it.status!=='done')));
    if(traceBox){
      hidden(traceBox,!showTraceBox);
      if(showTraceBox){
        if(prevFailEl){
          const pfTxt=pf?t('workPrevFail',{n:pf.count||1,reason:formatErrText(pf.kind,pf.detail)}):'';
          hidden(prevFailEl,!pfTxt);
          if(prevFailEl.textContent!==pfTxt)prevFailEl.textContent=pfTxt;
        }
        if(traceList&&(traceExpanded||tracePanelAnim))renderTraceList(traceList,traceItems,now,{rich:false});
      }
    }
    const lw=liveWorkingMetrics(speed,now);
    const rawPhases=Array.isArray(speed?.workBreakdown?.phases)?speed.workBreakdown.phases:[];
    const byId=new Map(rawPhases.map(p=>[p.id,{id:p.id,count:p.count||0,seconds:p.seconds||0,active:false}]));
    if(liveStage&&lw.extraSec>0){
      const bucketId=liveStage==='generating'||liveStage==='tool-calling'?'output':liveStage;
      const prev=byId.get(bucketId)||{id:bucketId,count:1,seconds:0,active:true};
      byId.set(bucketId,{...prev,seconds:prev.seconds+lw.extraSec,count:Math.max(prev.count,1),active:true});
    }else if(liveStage){
      const bucketId=liveStage==='generating'||liveStage==='tool-calling'?'output':liveStage;
      if(byId.has(bucketId))byId.get(bucketId).active=true;
    }
    const phases=[...byId.values()].filter(p=>p.seconds>0||p.count>0).sort((a,b)=>b.seconds-a.seconds);
    const totalPhaseSec=phases.reduce((s,p)=>s+p.seconds,0);
    if(!phases.length){
      hidden(track,true);
      rowsEl.replaceChildren();
      return;
    }
    hidden(track,false);
    const barDenom=totalPhaseSec>0?totalPhaseSec:1;
    const barHtml=phases.filter(p=>p.seconds>0).map(p=>{
      const w=Math.max(0.8,Math.min(100,(p.seconds/barDenom)*100));
      const col=WORK_COLORS[p.id]||WORK_COLORS.other;
      return `<i data-phase="${p.id}" style="width:${w.toFixed(2)}%;background:${col}" title="${t(WORK_LABELS[p.id]||'phaseOther')}: ${seconds(p.seconds)}"></i>`;
    }).join('');
    if(track.dataset.sig!==barHtml){track.dataset.sig=barHtml;setMarkup(track,barHtml);}
    const rowSig=phases.map(p=>`${p.id}:${p.count}:${Math.round(p.seconds*10)}:${p.active?1:0}`).join('|')+'|'+language.language;
    if(rowsEl.dataset.sig!==rowSig){
      rowsEl.dataset.sig=rowSig;
      rowsEl.replaceChildren(...phases.map(p=>{
        const pctVal=totalPhaseSec>0?(p.seconds/totalPhaseSec)*100:0;
        const pctStr=pctVal>=10?`${Math.round(pctVal)}%`:pctVal>=0.1?`${pctVal.toFixed(1)}%`:'<0.1%';
        const row=document.createElement('div');
        row.className='work-row';
        row.dataset.phase=p.id;
        if(p.active)row.dataset.active='1';
        const sw=document.createElement('span');sw.className='work-swatch';sw.style.background=WORK_COLORS[p.id]||WORK_COLORS.other;
        const nm=document.createElement('span');nm.className='work-name';nm.textContent=t(WORK_LABELS[p.id]||'phaseOther');
        const cn=document.createElement('span');cn.className='work-cnt';cn.textContent=p.count>0?`×${p.count}`:'';
        const sc=document.createElement('span');sc.className='work-sec';sc.textContent=seconds(p.seconds);
        const pc=document.createElement('span');pc.className='work-pct';pc.textContent=pctStr;
        row.append(sw,nm,cn,sc,pc);
        return row;
      }));
    }
    syncWorkHoverHighlight();
  }
  function syncWorkHoverHighlight(){
    const panel=$('work-panel');
    if(!panel)return;
    attribute(panel,'data-hover-phase',workHoverPhase||null);
    for(const el of panel.querySelectorAll('#work-rows .work-row, #work-track > i')){
      attribute(el,'data-hovered',workHoverPhase&&el.dataset.phase===workHoverPhase?'1':null);
    }
  }
  function setWorkHoverPhase(phase){
    const next=phase||'';
    if(next===workHoverPhase)return;
    workHoverPhase=next;
    syncWorkHoverHighlight();
  }
  function syncCardOverflow(){
    if(!['speed','live-work'].includes(cardName))return;
    const card=$(`${cardName}-card`);
    if(!card||card.hidden)return;
    const maxH=parseFloat(card.style.maxHeight||'0');
    if(!maxH)return;
    const height=card.scrollHeight+card.offsetHeight-card.clientHeight;
    style(card,'overflow-y',height>maxH+1?'auto':'hidden');
  }
  function cancelWorkAnims(){
    if(workPanelAnim){workPanelAnim.cancel();workPanelAnim=null;}
    if(tracePanelAnim){tracePanelAnim.cancel();tracePanelAnim=null;}
  }
  function setCollapsiblePanel({toggle,panel,inner,getAnim,setAnim,open,immediate=false,onBeforeMeasure,onFinish}){
    if(!toggle||!panel||!inner)return;
    const isOpen=Boolean(open);
    const startH=panel.getBoundingClientRect().height;
    const compOp=parseFloat(getComputedStyle(panel).opacity);
    const startOp=Number.isFinite(compOp)?compOp:(isOpen?0:1);
    const prev=getAnim();
    if(prev){prev.cancel();setAnim(null);}
    toggle.setAttribute('aria-expanded',String(isOpen));
    panel.dataset.open=String(isOpen);
    panel.setAttribute('aria-hidden',String(!isOpen));
    panel.inert=!isOpen;
    if(onBeforeMeasure)onBeforeMeasure(isOpen);
    const fullH=inner.scrollHeight;
    const endH=isOpen?fullH:0;
    if(immediate||densityMedia.matches||!panel.animate||Math.abs(endH-startH)<0.5){
      panel.style.height=isOpen?'':'0px';
      panel.style.opacity=isOpen?'1':'0';
      if(onFinish)onFinish(isOpen);
      syncCardOverflow();
      return;
    }
    const card=cardName==='speed'?$('speed-card'):null;
    const maxH=card?parseFloat(card.style.maxHeight||'0'):0;
    if(card&&maxH>0){
      const projected=(card.scrollHeight+card.offsetHeight-card.clientHeight)+(endH-startH);
      if(projected>maxH+1)style(card,'overflow-y','auto');
    }
    const ratio=Math.min(1,Math.abs(endH-startH)/Math.max(1,fullH));
    const dur=Math.max(110,Math.round(240*Math.pow(ratio,0.55)));
    panel.style.height=`${endH}px`;
    panel.style.opacity=isOpen?'1':'0';
    const anim=panel.animate(
      [{height:`${startH}px`,opacity:startOp},{height:`${endH}px`,opacity:isOpen?1:0}],
      {duration:dur,easing:MOTION_EASE}
    );
    setAnim(anim);
    anim.onfinish=()=>{
      if(getAnim()!==anim)return;
      setAnim(null);
      panel.style.height=isOpen?'':'0px';
      panel.style.opacity=isOpen?'1':'0';
      if(onFinish)onFinish(isOpen);
      syncCardOverflow();
    };
    anim.oncancel=()=>{if(getAnim()===anim)setAnim(null);};
  }
  function snapTraceBottom(){
    const tl=$('work-trace-list');
    if(tl){tl._stickBottom=true;tl.scrollTop=tl.scrollHeight;}
  }
  function setWorkPanelState(open,{immediate=false}={}){
    workExpanded=Boolean(open);
    localSet('ag-pulse-work-open',workExpanded?'1':'0');
    setCollapsiblePanel({
      toggle:$('work-toggle'),panel:$('work-panel'),inner:$('work-panel-inner'),
      getAnim:()=>workPanelAnim,setAnim:a=>{workPanelAnim=a;},
      open:workExpanded,immediate,
      onBeforeMeasure:isOpen=>{
        if(!isOpen)setWorkHoverPhase('');
        else if(traceExpanded){const tl=$('work-trace-list');if(tl)tl._stickBottom=true;}
        renderWorkBreakdown();
        if(isOpen&&traceExpanded)snapTraceBottom();
      },
      onFinish:isOpen=>{if(isOpen&&traceExpanded)snapTraceBottom();}
    });
  }
  function setTracePanelState(open,{immediate=false}={}){
    traceExpanded=Boolean(open);
    localSet('ag-pulse-trace-open',traceExpanded?'1':'0');
    setCollapsiblePanel({
      toggle:$('work-trace-toggle'),panel:$('work-trace-panel'),inner:$('work-trace-panel-inner'),
      getAnim:()=>tracePanelAnim,setAnim:a=>{tracePanelAnim=a;},
      open:traceExpanded,immediate,
      onBeforeMeasure:isOpen=>{
        if(isOpen){const tl=$('work-trace-list');if(tl)tl._stickBottom=true;}
        renderWorkBreakdown();
        if(isOpen)snapTraceBottom();
      },
      onFinish:isOpen=>{if(isOpen)snapTraceBottom();}
    });
  }
  function resetStreamState(cid=null,reqs=-1,histSig='',activeModelKey=null){
    streamState={convo:cid,activeModelKey,stepIdx:-1,samples:[],startedAtMs:0,lastBytes:0,lastByteAt:0,lastPlotAt:0,liveTps:null,liveDecodeTps:null,lastCompletedReqs:reqs,lastHistSig:histSig};
  }
  function seedTpsSeries(speed){
    if(!speed){
      if(tpsSeries.length||tpsSeriesConvo){tpsSeries=[];tpsSeriesConvo=null;tpsChartHoverIdx=null;resetStreamState();}
      return;
    }
    const cid=lastConversation||speed.conversationId||'';
    const actKey=speed.activeModelKey||null;
    const useStreamHist=Boolean(speed.tpsHistory?.length);
    const histSrc=useStreamHist?speed.tpsHistory:(speed.workingHistory||[]);
    const allowZero=!useStreamHist&&Boolean(histSrc.length);
    const hist=histSrc.map(p=>p?.tps).filter(n=>typeof n==='number'&&Number.isFinite(n)&&(allowZero?n>=0:n>0));
    const histSig=hist.join(',');
    const initial=effectiveLatestTps(speed)??effectiveAvgTps(speed);
    if(tpsSeriesConvo!==cid||streamState.activeModelKey!==actKey){
      tpsSeriesConvo=cid;
      resetStreamState(cid,typeof speed.requests==='number'?speed.requests:0,histSig,actKey);
      if(hist.length)tpsSeries=hist.slice(-24);
      else tpsSeries=initial!==null?[initial]:[];
    }else if(hist.length&&histSig!==streamState.lastHistSig&&!isModelActivelyGenerating(speed)){
      streamState.lastHistSig=histSig;
      tpsSeries=hist.slice(-24);
    }else if(!hist.length&&initial===null&&!isModelActivelyGenerating(speed)){
      tpsSeries=[];tpsChartHoverIdx=null;
    }else if(!tpsSeries.length&&initial!==null){
      tpsSeries=[initial];
    }
  }
  function syncCompletedTpsSample(speed){
    if(!speed){seedTpsSeries(null);return;}
    seedTpsSeries(speed);
    const reqs=typeof speed.requests==='number'?speed.requests:0;
    if(streamState.lastCompletedReqs<0){streamState.lastCompletedReqs=reqs;return;}
    if(reqs>streamState.lastCompletedReqs){
      streamState.lastCompletedReqs=reqs;
      streamState.liveTps=null;
      streamState.liveDecodeTps=null;
      streamState.stepIdx=-1;
      streamState.samples=[];
      const useStreamHist=Boolean(speed.tpsHistory?.length);
      const histSrc=useStreamHist?speed.tpsHistory:(speed.workingHistory||[]);
      const allowZero=!useStreamHist&&Boolean(histSrc.length);
      const hist=histSrc.map(p=>p?.tps).filter(n=>typeof n==='number'&&Number.isFinite(n)&&(allowZero?n>=0:n>0));
      if(hist.length){
        streamState.lastHistSig=hist.join(',');
        tpsSeries=hist.slice(-24);
      }else{
        const val=effectiveLatestTps(speed);
        if(val!==null){
          tpsSeries.push(Math.round(val*10)/10);
          if(tpsSeries.length>40)tpsSeries.shift();
        }
      }
    }
  }
  function sampleLiveStreamingTps(){
    const speed=data?.speed;
    if(!speed)return;
    seedTpsSeries(speed);
    const ls=speed.liveStream;
    if(!isModelActivelyGenerating(speed)||!ls){
      if(streamState.liveTps!==null||streamState.liveDecodeTps!==null||streamState.stepIdx!==-1){
        streamState.liveTps=null;
        streamState.liveDecodeTps=null;
        streamState.stepIdx=-1;
        streamState.samples=[];
        renderLiveTpsReadouts();
      }
      return;
    }
    const now=Date.now();
    const lw=liveWorkingMetrics(speed,now);
    if(lw.cycleTps!==null)streamState.liveTps=lw.cycleTps;
    const stepIdx=ls.stepIndex??(typeof speed.steps==='number'?speed.steps:0);
    const backendBytes=typeof ls.bytes==='number'&&Number.isFinite(ls.bytes)&&ls.bytes>=0?ls.bytes:0;
    if(streamState.stepIdx!==stepIdx){
      const startMs=ls.startedAt?Date.parse(ls.startedAt):NaN;
      const effectiveStart=Number.isFinite(startMs)&&startMs<=now?startMs:now;
      streamState.stepIdx=stepIdx;
      streamState.startedAtMs=effectiveStart;
      streamState.lastBytes=backendBytes;
      streamState.lastByteAt=now;
      streamState.lastPlotAt=0;
      streamState.liveDecodeTps=null;
      streamState.samples=backendBytes>0&&now-effectiveStart>=1000
        ? [{at:effectiveStart,bytes:0},{at:now,bytes:backendBytes}]
        : [{at:now,bytes:backendBytes}];
      if(backendBytes>0&&now-effectiveStart>=1000){
        const raw=(backendBytes/3.7)/((now-effectiveStart)/1000);
        const decRef=effectiveStreamAvgTps(speed);
        const cap=decRef&&decRef>0?Math.max(600,decRef*5):1200;
        streamState.liveDecodeTps=Math.min(raw,cap);
        streamState.liveTps=streamState.liveDecodeTps??lw.cycleTps;
        streamState.lastPlotAt=now;
        if(streamState.liveTps!==null){
          tpsSeries.push(Math.round(streamState.liveTps*10)/10);
          if(tpsSeries.length>40)tpsSeries.shift();
        }
      }
      renderLiveTpsReadouts(now);
      if(cardName==='speed')renderTpsChart();
      return;
    }
    if(backendBytes>streamState.lastBytes){
      streamState.samples.push({at:now,bytes:backendBytes});
      streamState.lastBytes=backendBytes;
      streamState.lastByteAt=now;
      const winMs=Math.max(3000,sampleIntervalMs*3);
      while(streamState.samples.length>2&&now-streamState.samples[1].at>winMs*2)streamState.samples.shift();
      const minSpanMs=Math.max(1000,sampleIntervalMs);
      let ref=streamState.samples[0];
      for(let i=streamState.samples.length-2;i>=0;i--){
        if(now-streamState.samples[i].at>=minSpanMs){ref=streamState.samples[i];break;}
      }
      const spanSec=(now-ref.at)/1000;
      const dBytes=backendBytes-ref.bytes;
      if(spanSec>=0.5&&dBytes>0){
        const winTps=(dBytes/3.7)/spanSec;
        const decRef=effectiveStreamAvgTps(speed);
        const cap=decRef&&decRef>0?Math.max(600,decRef*5):1200;
        const bounded=spanSec<2.5?Math.min(winTps,cap):winTps;
        streamState.liveDecodeTps=streamState.liveDecodeTps!==null?streamState.liveDecodeTps*0.4+bounded*0.6:bounded;
        streamState.liveTps=streamState.liveDecodeTps??lw.cycleTps;
        if(now-streamState.lastPlotAt>=Math.max(350,sampleIntervalMs*0.8)){
          streamState.lastPlotAt=now;
          if(streamState.liveTps!==null){
            tpsSeries.push(Math.round(streamState.liveTps*10)/10);
            if(tpsSeries.length>40)tpsSeries.shift();
          }
        }
      }
      renderLiveTpsReadouts(now);
      if(cardName==='speed')renderTpsChart();
      return;
    }
    if(streamState.liveDecodeTps!==null&&now-streamState.lastByteAt>=4000){
      streamState.liveDecodeTps=null;
      streamState.liveTps=lw.cycleTps;
      renderLiveTpsReadouts(now);
    }
  }
  const ODO_STRIP_HTML='<i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i>';
  function tokenizeOdo(str){
    if(!str||!/\d/.test(str))return [{key:'dash',type:'dash',ch:str||'—'}];
    const dotIdx=str.indexOf('.');
    const intPart=dotIdx>=0?str.slice(0,dotIdx):str;
    const decPart=dotIdx>=0?str.slice(dotIdx+1):'';
    const tokens=[];
    let intPlace=0;
    for(let i=intPart.length-1;i>=0;i--){
      const ch=intPart[i];
      if(ch>='0'&&ch<='9'){
        tokens.unshift({key:`i${intPlace}`,type:'digit',ch,digit:ch.charCodeAt(0)-48});
        intPlace++;
      }else{
        tokens.unshift({key:`s${intPlace}`,type:'sep',ch});
      }
    }
    if(dotIdx>=0){
      tokens.push({key:'dot',type:'sep',ch:'.'});
      for(let i=0;i<decPart.length;i++){
        const ch=decPart[i];
        if(ch>='0'&&ch<='9')tokens.push({key:`d${i}`,type:'digit',ch,digit:ch.charCodeAt(0)-48});
        else tokens.push({key:`ds${i}`,type:'sep',ch});
      }
    }
    return tokens;
  }
  const ODO_EASE='cubic-bezier(0.16, 1, 0.3, 1)';
  function currentTranslateY(el,fallbackY){
    const tr=getComputedStyle(el).transform;
    if(!tr||tr==='none')return fallbackY;
    const m=tr.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([-\d.]+)\)/);
    if(m){const y=parseFloat(m[1]);if(Number.isFinite(y))return y;}
    return fallbackY;
  }
  function animateOdoRoll(strip,fromRow,toRow,doAnim){
    const toY=-toRow*18;
    let fromY=-fromRow*18;
    if(strip._anim){
      const prevTop=parseFloat(strip.style.top||'0')||0;
      const liveY=prevTop+currentTranslateY(strip,0);
      strip._anim.cancel();strip._anim=null;
      let wrapped=liveY;
      while(wrapped<=toY)wrapped+=180;
      while(wrapped-180>toY)wrapped-=180;
      if(wrapped>toY&&wrapped-toY<180)fromY=wrapped;
    }
    strip.style.top=`${toY}px`;
    strip.style.transform='';
    strip.style.filter='';
    if(!doAnim||densityMedia.matches||!strip.animate)return;
    const deltaY=fromY-toY;
    const steps=Math.max(1,Math.abs(toRow-fromRow));
    const dur=steps===1?250:Math.min(520,250+(steps-1)*30);
    const frames=steps===1
      ? [
          {offset:0,transform:`translateY(${deltaY}px)`,filter:'none'},
          {offset:0.16,filter:'url(#ag-smear-soft)'},
          {offset:0.56,filter:'url(#ag-smear-soft)'},
          {offset:0.86,filter:'none'},
          {offset:1,transform:'translateY(0px)',filter:'none'},
        ]
      : [
          {offset:0,transform:`translateY(${deltaY}px)`,filter:'none'},
          {offset:0.12,filter:'url(#ag-smear-fast)'},
          {offset:0.52,filter:'url(#ag-smear-soft)'},
          {offset:0.84,filter:'none'},
          {offset:1,transform:'translateY(0px)',filter:'none'},
        ];
    const anim=strip.animate(frames,{duration:dur,easing:ODO_EASE});
    strip._anim=anim;
    anim.onfinish=()=>{if(strip._anim===anim)strip._anim=null;};
    anim.oncancel=()=>{if(strip._anim===anim)strip._anim=null;};
  }
  function renderSpeedOdometer(str,animate=true){
    const box=$('tps-odo');
    if(!box)return;
    const textVal=String(str||'—');
    if(textVal===odoLastText&&box.childElementCount>0)return;
    const prevText=odoLastText;
    const doAnim=Boolean(animate&&prevText&&box.childElementCount>0&&/\d/.test(prevText)&&/\d/.test(textVal)&&!densityMedia.matches);
    odoLastText=textVal;
    const tokens=tokenizeOdo(textVal);
    const wanted=new Set(tokens.map(tok=>tok.key));
    const existing=new Map();
    for(const el of [...box.children]){
      const k=el.dataset.odoKey;
      if(!k)continue;
      if(wanted.has(k)){
        if(el._leaveTimer){clearTimeout(el._leaveTimer);el._leaveTimer=null;}
        el.classList.remove('odo-leaving');
        existing.set(k,el);
      }else{
        if(doAnim){
          if(!el.classList.contains('odo-leaving')){
            el.classList.add('odo-leaving');
            el._leaveTimer=setTimeout(()=>{el._leaveTimer=null;if(el.classList.contains('odo-leaving'))el.remove();},240);
          }
        }else{
          if(el._leaveTimer){clearTimeout(el._leaveTimer);el._leaveTimer=null;}
          el.remove();
        }
      }
    }
    let anchor=null;
    for(let i=tokens.length-1;i>=0;i--){
      const tok=tokens[i];
      let el=existing.get(tok.key);
      if(!el){
        el=document.createElement('span');
        el.dataset.odoKey=tok.key;
        if(tok.type==='digit'){
          el.className='odo-col odo-digit';
          const strip=document.createElement('span');
          strip.className='odo-strip';
          setMarkup(strip,ODO_STRIP_HTML);
          el.append(strip);
          const initRow=doAnim?0:tok.digit;
          el._row=initRow;
          strip.style.top=`${-initRow*18}px`;
          if(doAnim){
            el.classList.add('odo-leaving');
            box.insertBefore(el,anchor);
            void el.offsetWidth;
            el.classList.remove('odo-leaving');
            if(tok.digit>0){
              animateOdoRoll(strip,0,tok.digit,true);
              el._row=tok.digit;
            }
          }else{
            box.insertBefore(el,anchor);
          }
        }else{
          el.className=`odo-col ${tok.type==='dash'?'odo-dash':'odo-sep'}`;
          el.textContent=tok.ch;
          if(doAnim){
            el.classList.add('odo-leaving');
            box.insertBefore(el,anchor);
            void el.offsetWidth;
            el.classList.remove('odo-leaving');
          }else{
            box.insertBefore(el,anchor);
          }
        }
      }else{
        if(el.nextSibling!==anchor)box.insertBefore(el,anchor);
        if(tok.type==='digit'){
          const strip=el.firstElementChild;
          let cur=typeof el._row==='number'?el._row:0;
          if(cur%10!==tok.digit){
            if(cur>=10)cur-=10;
            const target=tok.digit>cur?tok.digit:tok.digit+10;
            animateOdoRoll(strip,cur,target,doAnim);
            el._row=target;
          }
        }else if(el.textContent!==tok.ch){
          el.textContent=tok.ch;
        }
      }
      anchor=el;
    }
  }
  function renderLiveTpsReadouts(now=Date.now()){
    if(!root||!data)return;
    const speed=data.speed;
    const avg=effectiveAvgTps(speed);
    const latest=effectiveLatestTps(speed);
    const waitingTtft=ttftState.phase==='waiting';
    const generating=Boolean(speed&&isModelActivelyGenerating(speed));
    const liveDecode=generating&&typeof streamState.liveDecodeTps==='number'&&Number.isFinite(streamState.liveDecodeTps)?streamState.liveDecodeTps:null;
    const liveCycle=generating&&typeof streamState.liveTps==='number'&&Number.isFinite(streamState.liveTps)?streamState.liveTps:null;
    const activeLive=liveDecode??liveCycle??(generating&&speed?.liveStream?.hasFirstToken?liveWorkingMetrics(speed,now).cycleTps:null);
    const liveSession=avg;
    const sessionVal=liveSession??latest??activeLive;
    const tpsText=rate(sessionVal);
    const waitSec=waitingTtft?Math.max(0,(now-ttftState.waitStartMs)/1000):0;
    const chipDisplay=waitingTtft?String(Math.floor(waitSec)):tpsText;
    const speedChip=root.querySelector('[data-card="speed"]');
    const speedReadout=$('speed-readout');
    const unitReel=$('speed-unit-reel');
    const unitTrack=$('speed-unit-track');
    const prevMode=unitReel?.getAttribute('data-mode')||'tps';
    const chipMode=waitingTtft?'ttft':'tps';
    const chipStage=waitingTtft&&speed?.liveActivity?.stage==='retry'?'retry':'';
    if(speedChip){
      attribute(speedChip,'data-mode',chipMode);
      attribute(speedChip,'data-stage',chipStage);
    }
    if(speedReadout)attribute(speedReadout,'data-mode',chipMode);
    if(unitReel)attribute(unitReel,'data-mode',chipMode);
    if(unitTrack&&prevMode!==chipMode&&!densityMedia.matches&&unitTrack.animate){
      const deltaY=chipMode==='ttft'?18:-18;
      unitTrack.animate([{offset:0,transform:`translateY(${deltaY}px)`,filter:'none'},{offset:0.18,filter:'url(#ag-smear-soft)'},{offset:0.58,filter:'url(#ag-smear-soft)'},{offset:0.86,filter:'none'},{offset:1,transform:'translateY(0px)',filter:'none'}],{duration:250,easing:ODO_EASE});
    }
    text('tps',chipDisplay);
    renderSpeedOdometer(chipDisplay,true);
    const view=resolveSpeedModelView(speed);
    const cardAvg=view.isViewingActive?liveSession:effectiveAvgTps(view.item);
    const cardLatest=view.isViewingActive?(activeLive!==null?activeLive:latest):effectiveLatestTps(view.item);
    const cardHeroVal=cardAvg??cardLatest;
    text('speed-hero-tps',rate(cardHeroVal));
    text('mini-speed-tps',typeof sessionVal==='number'&&Number.isFinite(sessionVal)?`${tpsText} tok/s`:'—');
    if(waitingTtft){
      text('mini-speed-avg',`${t('firstToken')} ${shortElapsed(waitSec)}`);
    }else if(ttftState.phase==='hold'&&now<ttftState.holdUntilMs&&typeof ttftState.holdValue==='number'&&Number.isFinite(ttftState.holdValue)){
      text('mini-speed-avg',t('ttftLiveBadge',{value:shortElapsed(ttftState.holdValue)}));
    }else{
      text('mini-speed-avg',typeof liveSession==='number'&&Number.isFinite(liveSession)?`${t('tpsAvg')} ${rate(liveSession)}`:'');
    }
    const cardRateStatus=view.item?.latestRateStatus??speed?.latestRateStatus;
    const lastStr=typeof cardLatest==='number'?rate(cardLatest):cardRateStatus==='unreliable'?t('timingUnreliable'):cardRateStatus==='legacy'?t('ratePending'):rate(cardLatest);
    const avgStr=cardRateStatus==='legacy'&&cardAvg===null?t('ratePending'):rate(cardAvg);
    text('tps-last-avg',`${lastStr} / ${avgStr}`);
  }
  function renderTpsChart(){
    if(!root)return;
    const svgEl=$('tps-chart-svg'),emptyEl=$('tps-chart-empty'),hoverEl=$('tps-chart-hover');
    if(!svgEl||!emptyEl)return;
    const speed=data?.speed;
    const view=resolveSpeedModelView(speed);
    const avg=view.isViewingActive?effectiveAvgTps(speed):effectiveAvgTps(view.item);
    const pts=displayedTpsPoints(speed);
    const holdActive=view.isViewingActive&&ttftState.phase==='hold'&&Date.now()<ttftState.holdUntilMs&&typeof ttftState.holdValue==='number'&&Number.isFinite(ttftState.holdValue);
    const holdBadge=holdActive?t('ttftLiveBadge',{value:seconds(ttftState.holdValue)}):'';
    if(!pts.length){
      hidden(emptyEl,false);
      if(svgEl.childElementCount||svgEl.dataset.sig){svgEl.replaceChildren();delete svgEl.dataset.sig;}
      text('tps-chart-peak','—');
      text('tps-chart-avg-label',avg!==null?`${t('tpsAvg')} ${rate(avg)}`:'—');
      text('tps-chart-hover',holdBadge);
      if(hoverEl){if(holdActive)hoverEl.dataset.ttft='1';else delete hoverEl.dataset.ttft;}
      return;
    }
    hidden(emptyEl,true);
    const W=288,H=86,padT=8,padB=8,padL=2,padR=4;
    const plotW=W-padL-padR,plotH=H-padT-padB;
    const allVals=avg!==null?[...pts,avg]:pts;
    const rawMax=Math.max(...allVals,1);
    const maxV=Math.max(10,Math.ceil(rawMax*1.18/5)*5);
    const minV=0;
    const xAt=i=>pts.length===1?padL+plotW:padL+(i/(pts.length-1))*plotW;
    const yAt=v=>padT+plotH-((Math.max(minV,Math.min(maxV,v))-minV)/(maxV-minV))*plotH;
    const coords=pts.map((v,i)=>[xAt(i),yAt(v)]);
    const linePts=coords.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const areaPts=coords.length===1
      ? `${padL},${padT+plotH} ${padL},${coords[0][1].toFixed(1)} ${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)} ${coords[0][0].toFixed(1)},${padT+plotH}`
      : `${coords[0][0].toFixed(1)},${padT+plotH} ${linePts} ${coords.at(-1)[0].toFixed(1)},${padT+plotH}`;
    const midY=(padT+plotH/2).toFixed(1);
    const avgY=avg!==null?yAt(avg).toFixed(1):null;
    const last=coords.at(-1);
    const hoverIdx=tpsChartHoverIdx!==null&&tpsChartHoverIdx>=0&&tpsChartHoverIdx<pts.length?tpsChartHoverIdx:null;
    const hoverPt=hoverIdx!==null?coords[hoverIdx]:null;
    const peak=Math.max(...pts);
    text('tps-chart-peak',`${t('tpsPeak')} ${rate(peak)}`);
    text('tps-chart-avg-label',avg!==null?`${t('tpsAvg')} ${rate(avg)}`:'—');
    text('tps-chart-hover',hoverIdx!==null?`${rate(pts[hoverIdx])} tok/s`:holdBadge);
    if(hoverEl){if(hoverIdx===null&&holdActive)hoverEl.dataset.ttft='1';else delete hoverEl.dataset.ttft;}
    const generating=view.isViewingActive&&isModelActivelyGenerating(speed);
    const chartMarkup=`<defs><linearGradient id="ag-tps-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--pulse-accent)" stop-opacity="0.28"/><stop offset="100%" stop-color="var(--pulse-accent)" stop-opacity="0.02"/></linearGradient></defs>`
      +`<line x1="${padL}" y1="${padT}" x2="${W-padR}" y2="${padT}" stroke="var(--pulse-separator)" stroke-width="0.8"/>`
      +`<line x1="${padL}" y1="${midY}" x2="${W-padR}" y2="${midY}" stroke="var(--pulse-separator)" stroke-width="0.8" stroke-dasharray="2 3"/>`
      +`<line x1="${padL}" y1="${padT+plotH}" x2="${W-padR}" y2="${padT+plotH}" stroke="var(--pulse-separator)" stroke-width="0.8"/>`
      +`<polygon points="${areaPts}" fill="url(#ag-tps-grad)"/>`
      +(avgY!==null?`<line x1="${padL}" y1="${avgY}" x2="${W-padR}" y2="${avgY}" stroke="var(--pulse-muted)" stroke-width="1" stroke-dasharray="3 3" opacity="0.75"/>`:'')
      +(coords.length===1
        ? `<line x1="${padL}" y1="${last[1].toFixed(1)}" x2="${last[0].toFixed(1)}" y2="${last[1].toFixed(1)}" stroke="var(--pulse-accent)" stroke-width="1.8" stroke-linecap="round"/>`
        : `<polyline points="${linePts}" fill="none" stroke="var(--pulse-accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`)
      +(hoverPt?`<line x1="${hoverPt[0].toFixed(1)}" y1="${padT}" x2="${hoverPt[0].toFixed(1)}" y2="${padT+plotH}" stroke="var(--pulse-muted)" stroke-width="1" stroke-dasharray="2 2"/><circle cx="${hoverPt[0].toFixed(1)}" cy="${hoverPt[1].toFixed(1)}" r="3.4" fill="var(--pulse-accent)" stroke="var(--pulse-card)" stroke-width="1.4"/>`:'')
      +`<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="${generating?'3.4':'2.5'}" fill="var(--pulse-accent)" stroke="var(--pulse-card)" stroke-width="1.2"/>`;
    if(svgEl.dataset.sig!==chartMarkup){setMarkup(svgEl,chartMarkup);svgEl.dataset.sig=chartMarkup;}
  }
  function restartSampleTimer(){
    clearInterval(sampleTimerId);
    sampleTimerId=setInterval(()=>{
      if(disposed||!node?.isConnected)return;
      if(data?.speed&&isModelActivelyGenerating(data.speed)){
        sampleLiveStreamingTps();
      }
      const errBackoff=data?.sessionError&&!data?.speed?.liveTiming?.isRunning?2500:0;
      if(!document.hidden&&(data?.speed?.liveTiming?.isRunning||composerBusy)&&Date.now()-lastFetch>=Math.max(450,sampleIntervalMs-50,errBackoff)){
        refresh(false,{sessionOnly:true,forceSession:Boolean(composerBusy&&!data?.speed?.liveTiming?.isRunning)});
      }
    },sampleIntervalMs);
  }
  function renderSegBar(container,context,fallbackEl){
    if(!container)return;
    const hasCapacity=typeof context?.usedFraction==='number';
    const items=context?.breakdown?.items;
    if(items?.length){
      const denom=context.maxTokens&&context.maxTokens>0?context.maxTokens:(context.breakdown.totalTokens||context.usedTokens||1);
      const scale=denom>0&&context.usedTokens>denom?denom/context.usedTokens:1;
      const html=items.map(item=>{
        const w=Math.max(0.8,Math.min(100,(item.tokens/denom)*100*scale));
        const col=CTX_COLORS[item.key]||CTX_COLORS.other;
        return `<i style="width:${w.toFixed(2)}%;background:${col}" title="${t(CTX_LABELS[item.key]||'ctxOther')}: ${count(item.tokens)}"></i>`;
      }).join('');
      if(container.dataset.sig!==html){container.dataset.sig=html;setMarkup(container,html);}
    }else if(fallbackEl){
      if(container.dataset.sig)delete container.dataset.sig;
      if(!fallbackEl.isConnected){container.replaceChildren(fallbackEl);}
      style(fallbackEl,'width',hasCapacity?`${Math.min(1,context.usedFraction)*100}%`:'0%');
      style(fallbackEl,'background',hasCapacity&&context.usedFraction>=.9?'var(--pulse-danger)':'var(--pulse-accent)');
    }else{
      const pctW=hasCapacity?Math.min(100,context.usedFraction*100):0;
      const col=hasCapacity&&context.usedFraction>=.9?'var(--pulse-danger)':'var(--pulse-accent)';
      const html=pctW>0?`<i style="width:${pctW.toFixed(2)}%;background:${col}"></i>`:'';
      if(container.dataset.sig!==html){container.dataset.sig=html;setMarkup(container,html);}
    }
  }
  function renderContextBreakdown(context){
    const hasCapacity=typeof context?.usedFraction==='number';
    text('mini-ctx-pct',hasCapacity?`${Math.round(context.usedFraction*100)}%`:'—');
    text('mini-ctx-tokens',context?`${compact(context.usedTokens)} / ${context.maxTokens===null?'—':compact(context.maxTokens)}`:'—');
    const miniFill=$('mini-ctx-fill');
    if(miniFill){
      style(miniFill,'width',hasCapacity?`${Math.min(1,context.usedFraction)*100}%`:'0%');
      style(miniFill,'background',hasCapacity&&context.usedFraction>=.9?'var(--pulse-danger)':'var(--pulse-accent)');
    }
    renderSegBar($('context-track'),context,$('context-fill'));
    const list=$('context-breakdown');
    if(!list)return;
    const items=context?.breakdown?.items;
    if(!items?.length){hidden(list,true);if(list.dataset.sig)delete list.dataset.sig;if(list.childElementCount)list.replaceChildren();return;}
    hidden(list,false);
    const denom=context.maxTokens&&context.maxTokens>0?context.maxTokens:(context.breakdown.totalTokens||context.usedTokens||1);
    const sig=items.map(i=>`${i.key}:${i.tokens}`).join('|')+'|'+denom+'|'+language.language;
    if(list.dataset.sig===sig&&list.childElementCount===items.length)return;
    list.dataset.sig=sig;
    list.replaceChildren(...items.map(item=>{
      const col=CTX_COLORS[item.key]||CTX_COLORS.other;
      const name=t(CTX_LABELS[item.key]||'ctxOther');
      const pctVal=denom>0?(item.tokens/denom)*100:0;
      const pctStr=pctVal>=10?`${Math.round(pctVal)}%`:pctVal>=0.1?`${pctVal.toFixed(1)}%`:'<0.1%';
      const rowEl=document.createElement('div');
      rowEl.className='ctx-row';
      rowEl.title=`${name}: ${count(item.tokens)}`;
      const sw=document.createElement('span');sw.className='ctx-swatch';sw.style.background=col;
      const nm=document.createElement('span');nm.className='ctx-name';nm.textContent=name;
      const tk=document.createElement('span');tk.className='ctx-tok';tk.textContent=compact(item.tokens);
      const pc=document.createElement('span');pc.className='ctx-pct';pc.textContent=pctStr;
      rowEl.append(sw,nm,tk,pc);
      return rowEl;
    }));
  }
  // Move per-bar render..refresh above native usage popup enhancer so createBarController closes cleanly.
  function render(){
    if(!root||!data)return;
    syncConversation();
    if(usageDashboard){
      const available=Boolean(data.usage);hidden($('usage-entry'),!available);
      if($('est-entry'))hidden($('est-entry'),!surface||!available||!(data.quotaEstimate?.groups?.length));
      text('usage-today',compact(data.usage?.todayTokens));text('usage-month',compact(data.usage?.monthTokens));usageDashboard.update(data.usage);
    }
    const groups=data.groups||[],model=composer?.model?.getAttribute('aria-label')||composer?.model?.textContent||data.speed?.model||'';
    group=groups.find(g=>g.id===chosen)||groups.find(g=>/gemini/i.test(model)?/gemini/i.test(g.id):/claude|gpt/i.test(model)?/3p|claude|gpt/i.test(g.id):false)||groups[0];
    if(!groupMenu){
      for(const button of root.querySelectorAll('.group-trigger')){
        if(button.textContent!==`${label(group)} ▾`)button.textContent=`${label(group)} ▾`;
        const menu=button.parentElement.querySelector('.group-menu'),signature=groups.map(g=>g.id).join('|');
        if(menu.dataset.signature!==signature){menu.replaceChildren(...groups.map(g=>{const option=document.createElement('button');option.type='button';option.setAttribute('role','option');option.textContent=label(g);option.dataset.group=g.id;option.addEventListener('click',()=>{chosen=g.id;localSet('ag-pulse-group',chosen);for(const b of bars)b.onGroupChanged();menu.parentElement.querySelector('.group-trigger')?.focus({preventScroll:true});});return option;}));menu.dataset.signature=signature;}
        for(const option of menu.children)attribute(option,'aria-selected',option.dataset.group===group?.id);
      }
    }
    const speed=data.speed;
    hidden(root.querySelector('[data-card="speed"]'),!lastConversation&&!surface?.showEmpty);
    hidden(root.querySelector('[data-card="cache"]'),!lastConversation&&!surface?.showEmpty&&!data.usage);
    const context=speed?.context, hasCapacity=typeof context?.usedFraction==='number';
    hidden(root.querySelector('[data-card="context"]'),false);
    const empty=surface?.conversationState?.(composer).status==='new'&&!lastConversation&&data.connection==='live';
    text('context-percent',hasCapacity?`${Math.round(context.usedFraction*100)}%`:'—');
    style($('context-ring'),'--used-angle',`${hasCapacity?Math.min(1,context.usedFraction)*360:0}deg`);
    text('context-summary',hasCapacity?t('contextUsed',{used:Math.round(context.usedFraction*100),remaining:Math.round(context.remainingFraction*100)}):t(empty?'waitingRequest':'contextUnknown'));
    text('context-tokens',context?t('contextTokens',{used:compact(context.usedTokens),max:context.maxTokens===null?'—':compact(context.maxTokens)}):'—');
    const restored=context&&(speed.contextRestored===true||speed.restoredFromHistory&&speed.contextRestored!==false);
    text('context-note',[context?t('contextBasis'):t(empty?'newConversationStats':'contextUnavailable'),restored?t('contextSaved',{time:speed.savedAt?language.resetDate(speed.savedAt):'—'}):'',hasCapacity&&context.usedFraction>1?t('contextExceeded'):''].filter(Boolean).join(' '));
    renderContextBreakdown(context);
    attribute($('context-track'),'aria-valuenow',hasCapacity?Math.min(100,context.usedFraction*100):null);attribute($('context-track'),'aria-valuemin','0');attribute($('context-track'),'aria-valuemax','100');
    text('rounds',speed?t('rounds',{rounds:speed.rounds,steps:speed.steps}):'');
    text('samples',speed?(language.language==='zh-CN'?`${speed.rounds}轮 ${speed.steps}步 (${speed.measuredRequests}次)`:`${speed.rounds} turns, ${speed.steps} steps (${speed.measuredRequests})`):t('waitingRequest'));
    text('tokens',speed?`${count(speed.counts.responseOutput)} / ${count(speed.counts.thinkingOutput)}`:'—');
    syncTtftState(speed);
    syncCompletedTpsSample(speed);
    sampleLiveStreamingTps();
    renderSpeedModels(speed);
    renderLiveTpsReadouts();
    renderTpsChart();
    updateLiveTiming();
    const savedNote=speed?.restoredFromHistory?t('savedStats',{time:speed.savedAt?language.resetDate(speed.savedAt):'—'}):'';
    const saveWarning=data.persistenceError?t('saveFailed'):'';
    text('rate-note',[language.errorMessage(data.error||data.sessionError),language.rateNote(speed),savedNote,saveWarning].filter(Boolean).join(' '));
    const cache=speed?.cache;
    text('cache-rate',pct(cache?.hitRate));text('cache-detail-rate',pct(cache?.hitRate));
    text('cache-total',cache?.measuredRequests?compact(cache.totalTokens):'—');
    for(const [field,id]of[['cachedTokens','cache-read'],['uncachedTokens','cache-miss'],['cacheWriteTokens','cache-write'],['outputTokens','cache-output']])text(id,cache?.measuredRequests?`${count(cache[field])} tok`:'—');
    hidden($('cache-write-row'),!(cache?.cacheWriteTokens>0));
    if(cache?.measuredRequests){
      text('mini-cache-main',compact(cache.totalTokens));
      text('mini-cache-meta',`${t('miniHit')} ${pct(cache.hitRate)}`);
      text('mini-cache-sub',data.usage?`${t('miniToday')} ${compact(data.usage.todayTokens)} · ${t('miniMonth')} ${compact(data.usage.monthTokens)}`:`${t('miniRead')} ${compact(cache.cachedTokens)} · ${t('miniOut')} ${compact(cache.outputTokens)}`);
    }else if(data.usage){
      text('mini-cache-main',compact(data.usage.todayTokens));
      text('mini-cache-meta',t('miniToday'));
      text('mini-cache-sub',`${t('miniMonth')} ${compact(data.usage.monthTokens)} · ${t('miniTotal')} ${compact(data.usage.totalTokens)}`);
    }else{
      text('mini-cache-main','—');
      text('mini-cache-meta','');
      text('mini-cache-sub',t(empty?'newConversationStats':'cacheUnavailable'));
    }
    text('cache-note',[cache?.measuredRequests?t('cacheBasis'):t(empty?'newConversationStats':'cacheUnavailable'),cache?.measuredRequests&&cache.missingRequests?t('cacheMissing',{n:cache.missingRequests}):'',savedNote.trim(),saveWarning.trim()].filter(Boolean).join(' '));
    const estGroup=(data.quotaEstimate?.groups||[]).find(g=>g.id===group?.id)||null;
    for(const [window,name]of[['5h','five'],['weekly','week']]){
      const b=group?.windows?.[window];text(name,pct(b?.remaining));text(`${name}-balance`,pct(b?.remaining));text(`${name}-reset`,date(b?.resetAt));
      style($(`${name}-fill`),'width',typeof b?.remaining==='number'?`${b.remaining*100}%`:'0%');style($(`${name}-fill`),'background',b?.remaining<.05?'var(--pulse-danger)':b?.remaining<.2?'var(--pulse-warning)':'');
      attribute($(`${name}-track`),'aria-valuenow',typeof b?.remaining==='number'?b.remaining*100:null);attribute($(`${name}-track`),'aria-valuemin','0');attribute($(`${name}-track`),'aria-valuemax','100');
      const estW=estGroup?.windows?.[window];
      if(estW?.available&&estW.calibrated){
        hidden($(`${name}-est-usd-row`),estW.totalQuotaUsd==null);
        if(estW.totalQuotaUsd!=null)text(`${name}-est-usd`,`~${fmtUsd(estW.remainingQuotaUsd)} / ~${fmtUsd(estW.totalQuotaUsd)}`);
        hidden($(`${name}-est-tok-row`),false);
        const tok=estW.estimatedRemainingTokens,totTok=estW.estimatedTotalTokens;
        text(`${name}-est-tok`,tok==null?'—':tok===0?(totTok!=null?`0 / ~${compact(totTok)}`:'0'):(totTok!=null?`~${compact(tok)} / ~${compact(totTok)}`:`~${compact(tok)}`));
        const tokEl=$(`${name}-est-tok`);
        if(tokEl)tokEl.title=tok!=null?`${count(tok)}${totTok!=null?' / '+count(totTok):''} tok${estW.calibrationSource==='prior-window'?' ('+t('estPrior')+')':''}`:'';
      }else if(estW?.available&&!estW.disabled){
        hidden($(`${name}-est-usd-row`),true);
        hidden($(`${name}-est-tok-row`),false);
        text(`${name}-est-tok`,t(estW.recalibratedAt?'estWaitingRecal':'estWaiting'));
      }else{
        hidden($(`${name}-est-usd-row`),true);hidden($(`${name}-est-tok-row`),true);
      }
      const errNote=language.errorMessage(data.error)||(b?.disabled?(estW?.blockedByWeekly?t('estWeeklyPausedSub'):t('disabledQuota')):!b?.available?t('noQuota'):'');
      const updNote=window==='weekly'&&!errNote&&data.quotaUpdatedAt?t('updated',{time:new Date(data.quotaUpdatedAt).toLocaleTimeString(language.language,{hour12:false})}):'';
      text(`${name}-note`,[composer?.kind==='subagent'&&window==='5h'?t('accountQuota'):'',errNote,updNote].filter(Boolean).join(' — '));
    }
    attribute($('dot'),'class',`dot ${data.connection}`);attribute($('dot'),'title',t(data.connection==='live'?'live':data.connection==='stale'?'stale':'offline'));renderUpdateRow();renderNativeUsagePanel();tick();fit();position();
  }
  function renderUpdateRow(){
    const row=$('update-row');if(!row)return;
    const u=data?.update;
    const visible=Boolean(u&&host()?.runUpdate);
    hidden(row,!visible);
    if(!visible)return;
    const info=$('update-info'),actionBtn=$('update-action'),autoBtn=$('update-auto');
    const ver=`v${u.currentVersion||'0.0.0'}`;
    let statusText='';
    if(u.status==='updating')statusText=t('updateUpdating');
    else if(u.status==='checking')statusText=t('updateChecking');
    else if(u.status==='updated')statusText=t('updateApplied',{version:u.lastUpdatedVersion||u.latestVersion||u.currentVersion});
    else if(u.updateAvailable&&u.latestVersion)statusText=t('updateAvailable',{version:u.latestVersion});
    else if(u.status==='error')statusText=t('updateFailed');
    else if(u.status==='up-to-date')statusText=t('updateLatest');
    else if(u.devCheckout)statusText=t('updateDev');
    info.textContent=statusText?`${ver} (${statusText})`:ver;
    info.dataset.state=u.status||'idle';
    info.title=u.error||u.releaseUrl||'';
    const busy=u.status==='checking'||u.status==='updating';
    const canApply=Boolean(u.updateAvailable&&u.hasAssets&&!u.devCheckout);
    actionBtn.disabled=busy;
    actionBtn.dataset.primary=String(canApply&&!busy);
    actionBtn.textContent=u.status==='updating'?t('updateUpdating'):u.status==='checking'?t('updateChecking'):canApply?t('updateNow'):t('updateCheck');
    autoBtn.textContent=t('updateAuto');
    autoBtn.setAttribute('aria-pressed',String(Boolean(u.autoUpdate)));
    hidden(autoBtn,Boolean(u.devCheckout));
  }
  function tick(){
    if(!root)return;
    updateLiveTiming();
    for(const [window,name]of[['5h','five'],['weekly','week']]){const b=group?.windows?.[window];text(`${name}-timer`,timer(b?.resetAt,true));text(`${name}-countdown`,timer(b?.resetAt));if(b?.resetAt&&Date.parse(b.resetAt)<=Date.now()&&Date.now()-lastExpiredRefresh>10000){lastExpiredRefresh=Date.now();refresh(true);}}
  }
  function refreshBusy(busy){
    for(const button of root?.querySelectorAll('.refresh')||[]){
      button.setAttribute('aria-busy',String(busy));button.setAttribute('aria-disabled',String(busy));
      button.dataset.i18nAria=busy?'refreshing':'refresh';button.title=t(button.dataset.i18nAria);button.setAttribute('aria-label',button.title);
    }
  }
  function refreshManually(){
    if(manualRequest)return manualRequest.promise;
    closeGroup();refreshBusy(true);const started=performance.now();
    const epoch=requestEpoch,request={};manualRequest=request;
    request.promise=(async()=>{
      try{if(pending)await refreshRequest;if(!disposed&&epoch===requestEpoch)await refresh(true);}
      finally{
        const remaining=250-(performance.now()-started);
        if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
        if(manualRequest===request){refreshBusy(false);manualRequest=null;}
      }
    })();
    return request.promise;
  }
  function refresh(force=false,opts={}){
    if(disposed)return;
    if(syncConversation())render();
    if(pending)return refreshRequest;
    if(!node?.isConnected)return;
    const conversation=conversationId();
    const epoch=requestEpoch;
    const current=()=>!disposed&&epoch===requestEpoch&&conversation===conversationId()&&conversation===lastConversation&&node?.isConnected;
    const preferCached=!force&&opts.preferCached===true;
    const forceSession=!force&&opts.forceSession===true;
    const sessionOnly=!force&&opts.sessionOnly===true&&Boolean(data&&(data.groups?.length||data.usage))&&Date.now()-lastFullFetch<30000;
    const payload={conversationId:conversation,force};
    if(barSlot>0)payload.slot=barSlot;
    if(preferCached)payload.preferCached=true;
    if(sessionOnly)payload.sessionOnly=true;
    if(forceSession)payload.forceSession=true;
    pending=true;lastFetch=Date.now();
    refreshRequest=(async()=>{
      try{
        const result=await host().getMetrics(payload);
        if(!current()||result?.superseded)return result;
        if(result.enabled===false){node.style.visibility='hidden';hide();return result;}
        node.style.visibility='';
        let nextSpeed=result.speed||null;
        if(!conversation||nextSpeed&&nextSpeed.conversationId!==conversation)nextSpeed=null;
        if(nextSpeed&&conversation)cacheSpeed(conversation,nextSpeed);
        if(result.partial===true&&data){
          data={
            ...data,
            connection:result.connection||data.connection,
            error:result.error??data.error,
            sessionError:result.sessionError??null,
            serverTime:result.serverTime||data.serverTime,
            speed:nextSpeed??(preferCached?data.speed:null),
            persistenceError:result.persistenceError??data.persistenceError,
          };
        }else{
          lastFullFetch=Date.now();
          lastGlobalFullFetch=lastFullFetch;
          result.speed=nextSpeed;
          data=result;
          sharedAccount={...result,speed:null};
          if(result.preferences){syncGuide(result.preferences);preferences.sync(result.preferences);guideReady=!preferences.error;}
          if(Object.hasOwn(result,'theme')){themeController?.setHostTheme(result.theme);}
          broadcastAccount(self);
        }
        render();
        return result;
      }
      catch{if(current()&&data){data.connection='stale';data.error=t('reconnecting');render();}}
      finally{if(epoch===requestEpoch){pending=false;refreshRequest=null;}}
    })();
    return refreshRequest;
  }
  function disposeBar(){
    if(disposed)return;
    disposed=true;requestEpoch++;pending=false;refreshRequest=null;clearTimeout(switchTimer);switchTimer=null;
    stopDensityMotion();densityFrame=null;densityProbe=null;stopAnchorTrackingLoop();anchorTrack.el=null;
    cardAnim?.cancel();cardAnim=null;cardBodyAnim?.cancel();cardBodyAnim=null;miniAnim?.cancel();miniAnim=null;cancelWorkAnims();clearExitStage();
    clearInterval(sampleTimerId);sampleTimerId=null;clearTimeout(hoverTimer);clearTimeout(openTimer);clearTimeout(layoutThrottleTimer);layoutThrottleTimer=null;
    if(layoutFrame!==null){cancelAnimationFrame(layoutFrame);layoutFrame=null;}
    resizeObserver?.disconnect();themeController?.dispose();hide({immediate:true});usageDashboard?.dispose();usageDashboard=null;node?.remove();
    node=null;root=null;composer=null;
  }
  self={
    slot:barSlot,
    get node(){return node;},
    get composer(){return composer;},
    getData:()=>data,
    getUsageDashboard:()=>usageDashboard,
    hasOpenUsage:()=>Boolean(usageDashboard?.isOpen&&node),
    parkIfDetached:()=>{
      if(usageDashboard?.isOpen&&node&&(!node.isConnected||!node.getClientRects().length)){
        node.dataset.layout='blocked';document.body.append(node);usageDashboard.restoreModal();
      }
    },
    mountFound:found=>mount(found),
    syncGuideDismissed:()=>usageDashboard?.syncGuideDismissed(),
    onPreferencesChanged:()=>{if(root){localize();render();tick();position();}},
    onGroupChanged:()=>{if(root){closeGroup();render();}},
    onSampleIntervalChanged:ms=>{
      if(!root)return;
      for(const p of root.querySelectorAll('.sample-pill'))p.setAttribute('aria-pressed',String(Number(p.dataset.sampleMs)===ms));
      restartSampleTimer();renderTpsChart();
    },
    onAccountSynced:acct=>{
      if(!acct||disposed)return;
      lastFullFetch=lastGlobalFullFetch;
      data=data?{...data,groups:acct.groups,quotaUpdatedAt:acct.quotaUpdatedAt,quotaEstimate:acct.quotaEstimate,usage:acct.usage,update:acct.update??data.update,keepAlive:acct.keepAlive??data.keepAlive,connection:acct.connection||data.connection,error:acct.error??data.error}:{...acct,speed:null};
      if(Object.hasOwn(acct,'theme'))themeController?.setHostTheme(acct.theme);
      if(root)render();
    },
    refresh:(force,opts)=>refresh(force,opts),
    stopDensityMotion:()=>stopDensityMotion(),
    onKey:e=>{if(e.key==='Escape'){if(groupMenu)closeGroup();else hide();}},
    onPointerDown:e=>{if(node&&!e.composedPath().includes(node))hide();},
    onResize:()=>{positionAnchorPill(true);scheduleLayout();},
    onScroll:e=>{
      if(node&&(e.target===node||node.contains(e.target)))return;
      positionAnchorPill();
      if(cardName||miniName||(guideReady&&!guideDismissed&&!guideOpened))position();
      if(composer?.row?.isConnected){
        const rr=composer.row.getBoundingClientRect(),prev=lastComposerRowRect;
        if(!prev||Math.abs(rr.left-prev.left)>0.5||Math.abs(rr.top-prev.top)>0.5||Math.abs(rr.width-prev.width)>0.5||Math.abs(rr.height-prev.height)>0.5)scheduleLayout(true);
      }
    },
    onVisibility:()=>{if(document.hidden){stopAnchorTrackingLoop();return;}positionAnchorPill(true);syncAnchorTrackingLoop();},
    onMutation:(touches,dirty)=>{
      if(touches)syncComposerBusy();
      if(dirty){anchorTrack.domDirty=true;scheduleLayout(true);}
    },
    onLiveTick:()=>{
      if(disposed||document.hidden)return;
      const running=Boolean(data?.speed?.liveTiming?.isRunning);
      if(!running&&ttftState.phase==='idle')return;
      updateLiveTiming();
    },
    onHeartbeat:()=>{
      syncComposerBusy();fit();tick();position();
      if(conversationId()!==lastConversation){if(syncConversation())render();}
      else if(!switchTimer&&Date.now()-lastFetch>(document.hidden?10000:2200))refresh(false,{sessionOnly:Boolean(sharedAccount&&Date.now()-lastGlobalFullFetch<25000)});
    },
    updateGuide:opts=>updateGuide(opts),
    disposeBar,
  };
  return self;
  }
  function ensureNativeUsageStyle(){
    if(nativeUsageStyle?.isConnected)return;
    nativeUsageStyle=document.getElementById(NATIVE_USAGE_STYLE_ID);
    if(!nativeUsageStyle){
      nativeUsageStyle=document.createElement('style');
      nativeUsageStyle.id=NATIVE_USAGE_STYLE_ID;
      nativeUsageStyle.textContent=`
        [data-ag-pulse-usage-popup="1"]{width:min(424px,calc(100vw - 24px))!important;max-height:min(460px,calc(100vh - 32px))!important;padding:10px 10px 8px!important;border-radius:12px!important;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
        [data-ag-pulse-usage-popup="1"]>div>div:first-child{padding:0 2px 7px!important;font-size:11px!important;line-height:14px!important;font-weight:600!important;letter-spacing:.02em;opacity:.75}
        [data-ag-pulse-usage-popup="1"] .custom-scrollbar{gap:10px!important}
        [data-ag-pulse-usage-popup="1"] [role="group"]:has([data-ag-pulse-has-est="1"]){display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px!important;align-items:stretch}
        [data-ag-pulse-usage-popup="1"] [role="group"]:has([data-ag-pulse-has-est="1"])>[role="presentation"]{grid-column:1 / -1;padding:0 2px 2px!important;font-size:12px!important;line-height:16px!important;font-weight:600!important}
        [data-ag-pulse-has-est="1"]{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;grid-template-rows:auto auto 1fr auto!important;align-items:start!important;gap:0 6px!important;padding:9px 11px 8px!important;border-radius:10px!important;background:var(--muted,rgba(128,128,128,.055))!important;border:1px solid var(--border,rgba(128,128,128,.12))!important;transition:background-color 150ms ease,border-color 150ms ease}
        [data-ag-pulse-has-est="1"]:nth-child(2):last-child{grid-column:1 / -1}
        [data-ag-pulse-has-est="1"]>:nth-child(1){grid-column:1;grid-row:1;align-self:baseline;font-size:11px!important;line-height:18px!important;font-weight:500!important;color:var(--muted-foreground,rgba(128,128,128,.9))!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        [data-ag-pulse-has-est="1"]>:nth-child(2){grid-column:2;grid-row:1;align-self:baseline;gap:0!important;font-variant-numeric:tabular-nums}
        [data-ag-pulse-has-est="1"]>:nth-child(2)>span:first-child{font-size:15px!important;line-height:19px!important;font-weight:660!important;letter-spacing:-.025em;color:var(--foreground,inherit)!important;opacity:1!important}
        [data-ag-pulse-has-est="1"][data-ag-pulse-quota-level="low"]>:nth-child(2)>span:first-child{color:#f59e0b!important}
        [data-ag-pulse-has-est="1"][data-ag-pulse-quota-level="critical"]>:nth-child(2)>span:first-child{color:#ef4444!important}
        [data-ag-pulse-has-est="1"][data-ag-pulse-quota-level="disabled"]>:nth-child(2)>span:first-child{opacity:.58!important}
        [data-ag-pulse-has-est="1"]>:nth-child(2)>div{display:none!important}
        [data-ag-pulse-quota-ext="bar"]{grid-column:1 / -1;grid-row:2;margin-top:7px}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-track{height:6px;width:100%;border-radius:999px;background:color-mix(in srgb,var(--foreground,#888) 14%,transparent);overflow:hidden}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-track[data-empty="1"]{background:color-mix(in srgb,#ef4444 18%,transparent)}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-fill{display:block;height:100%;width:0;border-radius:999px;background:#22c55e;transition:width 220ms cubic-bezier(.22,1,.36,1),background-color 180ms ease}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-fill[data-level="low"]{background:#f59e0b}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-fill[data-level="critical"]{background:#ef4444}
        [data-ag-pulse-quota-ext="bar"] .ag-rem-fill[data-level="disabled"]{background:color-mix(in srgb,var(--foreground,#888) 28%,transparent)}
        [data-ag-pulse-has-est="1"]>.col-span-2{grid-column:1 / -1!important;grid-row:3!important;margin-top:7px!important;padding-top:0!important;border-top:0!important;font-size:11.5px!important;line-height:16px!important;font-weight:560!important;color:var(--foreground,inherit)!important;opacity:.94!important;white-space:normal!important;overflow:visible!important;text-overflow:clip!important;font-variant-numeric:tabular-nums}
        [data-ag-pulse-has-est="1"]>.col-span-2 *{color:inherit!important;opacity:1!important}
        [data-ag-pulse-quota-ext="est"]{grid-column:1 / -1;grid-row:4;display:flex;align-items:baseline;justify-content:space-between;gap:6px;margin-top:7px;padding-top:5px;border-top:1px solid var(--border,rgba(128,128,128,.1));min-width:0;font-variant-numeric:tabular-nums}
        [data-ag-pulse-quota-ext="est"] .ag-est-usd{display:inline-flex;align-items:baseline;gap:3px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:10px;line-height:14px}
        [data-ag-pulse-quota-ext="est"] .ag-est-rem{font-weight:450;color:var(--muted-foreground,rgba(128,128,128,.85));opacity:.72}
        [data-ag-pulse-quota-ext="est"] .ag-est-tot{font-size:10px;font-weight:400;color:var(--muted-foreground,rgba(128,128,128,.85));opacity:.62}
        [data-ag-pulse-quota-ext="est"] .ag-est-tok{font-size:10px;line-height:14px;color:var(--muted-foreground,rgba(128,128,128,.85));opacity:.66;white-space:nowrap;flex:none}
        [data-ag-pulse-quota-ext="est"] .ag-est-pending{font-size:10px;font-weight:400;line-height:14px;color:var(--muted-foreground,rgba(128,128,128,.85));opacity:.58;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        [data-ag-pulse-quota-ext="footer"]{display:flex;align-items:center;justify-content:space-between;gap:6px;flex:none;width:100%;margin-top:9px;padding:7px 2px 3px;border:0;border-top:1px solid var(--border,rgba(128,128,128,.16))}
        [data-ag-pulse-usage-popup="1"] [data-testid="model-quota-plan-footer"]{flex-shrink:0}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn{position:relative;isolation:isolate;display:inline-flex;align-items:center;justify-content:space-between;gap:7px;flex:1 1 auto;min-width:0;padding:5px 7px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground,inherit);font:inherit;font-size:12px;font-weight:500;cursor:pointer;transition:color 140ms ease}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--secondary,rgba(128,128,128,.1));opacity:0;transform:scale(.96);transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn:hover{color:var(--foreground,inherit)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn:hover::before{opacity:1;transform:scale(1)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn:active::before{transform:scale(.97);transition-duration:75ms}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;flex:none;opacity:.7;transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn:hover svg{transform:translateX(2.5px);opacity:1}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-btn,[data-ag-pulse-quota-ext="footer"] .ag-ext-recal-cancel,[data-ag-pulse-quota-ext="footer"] .ag-ext-recal-confirm{flex:none;height:25px;padding:0 8px;border-radius:6px;border:1px solid var(--border,rgba(128,128,128,.2));background:transparent;color:var(--muted-foreground,inherit);font:inherit;font-size:11px;font-weight:500;white-space:nowrap;cursor:pointer;transition:background-color 140ms ease,color 140ms ease,border-color 140ms ease}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-btn:hover:not(:disabled),[data-ag-pulse-quota-ext="footer"] .ag-ext-recal-cancel:hover:not(:disabled){background:var(--secondary,rgba(128,128,128,.12));color:var(--foreground,inherit)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-btn[data-done="1"]{color:#22c55e;border-color:color-mix(in srgb,#22c55e 38%,transparent)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-btn[data-err="1"]{color:#f59e0b;border-color:color-mix(in srgb,#f59e0b 40%,transparent)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-prompt{flex:1 1 auto;min-width:0;padding:0 4px;font-size:11px;line-height:15px;color:var(--foreground,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-actions{display:inline-flex;align-items:center;gap:5px;flex:none}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-confirm{background:var(--foreground,#111);border-color:var(--foreground,#111);color:var(--background,#fff)}
        [data-ag-pulse-quota-ext="footer"] .ag-ext-recal-confirm:hover:not(:disabled){opacity:.88}
        [data-ag-pulse-quota-ext="footer"] button:disabled{opacity:.5;cursor:default}
        @media(prefers-reduced-motion:reduce){[data-ag-pulse-usage-popup="1"],[data-ag-pulse-has-est="1"],[data-ag-pulse-quota-ext="bar"] .ag-rem-fill,[data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn::before,[data-ag-pulse-quota-ext="footer"] .ag-ext-open-btn svg{transition:none}}
      `;
      (document.head||document.documentElement).append(nativeUsageStyle);
    }
  }
  const isUsageQuotaRow=g=>/%\s*left/i.test(g?.children?.[1]?.textContent||g?.textContent||'');
  const isQuotaPlanMenuItem=el=>el.getAttribute('data-testid')==='model-quota-plan-footer'||Boolean(el.closest?.('[data-testid="model-quota-panel"]')&&!el.closest?.('[data-testid="model-selector-panel"],[data-testid="model-selector-view-usage"]'));
  const isDisallowedUsageHostMenu=menu=>Boolean(
    menu.querySelector('[role="menuitemradio"],[data-testid="model-selector-panel"],[data-testid="model-selector-view-usage"],[data-testid="model-selector-trigger"]')
    ||[...menu.querySelectorAll('[role="menuitem"]')].some(el=>!isQuotaPlanMenuItem(el))
  );
  function findNativeUsagePopup(){
    if(surface)return null;
    const menus=document.querySelectorAll('[data-base-ui-portal] [role="menu"]');
    if(!menus.length&&!nativeUsageInjected)return null;
    // Defensive cleanup: never allow quota extensions inside model menus.
    if(nativeUsageInjected){
      for(const stray of document.querySelectorAll('[data-ag-pulse-quota-ext]')){
        const hostMenu=stray.closest('[role="menu"]');
        if(hostMenu&&isDisallowedUsageHostMenu(hostMenu))stray.remove();
      }
    }
    for(const popup of menus){
      if(!popup.isConnected)continue;
      const r=popup.getBoundingClientRect();
      const w=popup.offsetWidth||r.width,h=popup.offsetHeight||r.height;
      if(w<160||w>560||h<40||h>680)continue;
      // 2.37.0 renders an upgrade plan footer (role="menuitem") inside low-quota Usage popups.
      if(isDisallowedUsageHostMenu(popup))continue;
      const txt=(popup.textContent||'').trim();
      if(!txt||txt.length>1800||/\bView Usage\b/i.test(txt))continue;
      const rows=[...popup.querySelectorAll('div.grid')].filter(isUsageQuotaRow);
      const hasSignal=rows.length>0||Boolean(popup.querySelector('[data-testid="model-quota-refreshing"]'))||/No quota information available/i.test(txt);
      if(!hasSignal)continue;
      const inner=popup.querySelector('[data-testid="model-quota-panel"],div.flex.flex-col.min-h-0.select-none')||[...popup.children].find(c=>c.classList?.contains('flex-col'))||popup;
      return {popup,inner};
    }
    return null;
  }
  function matchEstimateGroup(estGroups,groupTitle){
    if(!estGroups?.length)return null;
    const title=String(groupTitle||'');
    const hay=g=>`${g?.id||''} ${g?.name||''}`;
    if(/gemini/i.test(title))return estGroups.find(g=>/gemini/i.test(hay(g)))||null;
    if(/claude|gpt|3p|anthropic|openai/i.test(title))return estGroups.find(g=>/3p|claude|gpt|anthropic|openai/i.test(hay(g)))||null;
    return estGroups.find(g=>String(g.name||'').toLowerCase()===title.toLowerCase())||estGroups[0]||null;
  }
  const parseResetsInInfo=txt=>{
    const m=String(txt||'').match(/Resets?\s+in\s+(?:(\d+)\s*d)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i);
    if(!m||(!m[1]&&!m[2]&&!m[3]))return null;
    return {
      sec:(Number(m[1]||0)*86400)+(Number(m[2]||0)*3600)+(Number(m[3]||0)*60),
      hasMinutes:Boolean(m[3]),
    };
  };
  function syncNativePopupObserver(popup){
    if(observedNativePopup===popup)return;
    nativePopupObserver?.disconnect();
    nativePopupObserver=null;
    observedNativePopup=null;
    if(!popup||pageDisposed)return;
    observedNativePopup=popup;
    nativePopupObserver=new MutationObserver(records=>{
      const relevant=records.some(record=>{
        const hostEl=record.target?.nodeType===3?record.target.parentElement:record.target;
        if(hostEl instanceof Element&&(hostEl.hasAttribute('data-ag-pulse-quota-ext')||hostEl.closest('[data-ag-pulse-quota-ext]')))return false;
        if(record.type==='attributes'&&['data-ag-pulse-usage-popup','data-ag-pulse-has-est','data-ag-pulse-quota-level'].includes(record.attributeName))return false;
        return true;
      });
      if(relevant)scheduleNativeUsageSync();
    });
    nativePopupObserver.observe(popup,{childList:true,subtree:true,characterData:true});
  }
  function triggerNativeUsageRefresh(reason='open'){
    if(pageDisposed||surface||nativeQuotaForceQueued)return;
    const minGap=reason==='mismatch'?2500:5000;
    if(Date.now()-nativeQuotaForceAt<minGap)return;
    nativeQuotaForceAt=Date.now();
    nativeQuotaForceQueued=true;
    (async()=>{
      try{
        const target=primaryBar();
        if(!pageDisposed&&target&&findNativeUsagePopup())await target.refresh(true);
      }finally{
        nativeQuotaForceQueued=false;
      }
    })();
  }
  function enhanceNativeUsagePopup(){
    const acct=primaryBar()?.getData()||sharedAccount;
    if(pageDisposed||surface||!acct)return;
    const found=findNativeUsagePopup();
    if(!found){syncNativePopupObserver(null);return;}
    ensureNativeUsageStyle();
    nativeUsageInjected=true;
    const {popup,inner}=found;
    syncNativePopupObserver(popup);
    if(!seenNativePopups.has(popup)){
      seenNativePopups.add(popup);
      triggerNativeUsageRefresh('open');
    }
    if(popup.getAttribute('data-ag-pulse-usage-popup')!=='1')popup.setAttribute('data-ag-pulse-usage-popup','1');
    const estGroups=acct.quotaEstimate?.groups||[];
    const rows=[...inner.querySelectorAll('div.grid')].filter(isUsageQuotaRow);
    const now=Date.now();
    let hasMismatch=false;
    const domParts=[];
    for(const row of rows){
      const firstText=(row.children[0]?.textContent||'').trim();
      const pctText=(row.children[1]?.textContent||'').trim();
      const subText=(row.children[2]&&!row.children[2].hasAttribute('data-ag-pulse-quota-ext')?row.children[2].textContent:'').trim();
      domParts.push(`${firstText}|${pctText}|${subText}`);
      const groupContainer=row.closest('[role="group"]')||row.parentElement;
      const parentFirst=groupContainer?.firstElementChild;
      const groupTitle=(parentFirst&&parentFirst!==row&&!parentFirst.classList.contains('grid')&&!parentFirst.contains(row))?(parentFirst.textContent||'').trim():firstText;
      const estGroup=matchEstimateGroup(estGroups,groupTitle);
      const matchWin=s=>/\b5\s*-?\s*h(?:our)?\b/i.test(s)?'5h':/\b(?:week(?:ly)?|7\s*-?\s*d(?:ay)?)\b/i.test(s)?'weekly':null;
      const winKey=matchWin(firstText)||matchWin(subText);
      const w=winKey?estGroup?.windows?.[winKey]:null;
      let barWrap=row.querySelector('[data-ag-pulse-quota-ext="bar"]');
      let badge=row.querySelector('[data-ag-pulse-quota-ext="est"]');
      if(!w?.available){
        if(barWrap)barWrap.remove();
        if(badge)badge.remove();
        row.removeAttribute('data-ag-pulse-has-est');
        row.removeAttribute('data-ag-pulse-quota-level');
        continue;
      }
      const isDisabled=Boolean(w.disabled);
      const pm=pctText.match(/(\d+(?:\.\d+)?)\s*%/);
      const domFrac=pm?Math.max(0,Math.min(1,Number(pm[1])/100)):null;
      const estFrac=typeof w.remaining==='number'&&Number.isFinite(w.remaining)?Math.max(0,Math.min(1,w.remaining)):null;
      const fracMismatch=!isDisabled&&domFrac!==null&&estFrac!==null&&(Math.abs(domFrac-estFrac)>0.015||(domFrac===0&&estFrac>=0.006));
      const estResetMs=w.resetAt?Date.parse(w.resetAt):NaN;
      const estResetSec=Number.isFinite(estResetMs)?Math.max(0,(estResetMs-now)/1000):null;
      const domReset=parseResetsInInfo(subText);
      const resetTol=domReset?.hasMinutes?1800:4200;
      const resetMismatch=!isDisabled&&domReset!==null&&estResetSec!==null&&Math.abs(domReset.sec-estResetSec)>resetTol;
      const quotaMismatch=fracMismatch||resetMismatch;
      if(quotaMismatch)hasMismatch=true;
      // Trust live DOM percentage whenever backend estimate lags across account switch or reset.
      const remFrac=domFrac!==null?(estFrac!==null&&!fracMismatch?estFrac:domFrac):estFrac;
      const level=isDisabled?'disabled':(remFrac!==null?(remFrac<0.05?'critical':remFrac<0.2?'low':'ok'):'ok');
      if(row.getAttribute('data-ag-pulse-quota-level')!==level)row.setAttribute('data-ag-pulse-quota-level',level);
      if(!barWrap){
        barWrap=document.createElement('div');
        barWrap.setAttribute('data-ag-pulse-quota-ext','bar');
        const track=document.createElement('div');track.className='ag-rem-track';
        const fill=document.createElement('i');fill.className='ag-rem-fill';
        track.append(fill);barWrap.append(track);
        row.append(barWrap);
      }
      const barSig=`${remFrac===null?'':Math.round(remFrac*1000)}|${level}`;
      if(barWrap.dataset.sig!==barSig){
        barWrap.dataset.sig=barSig;
        const track=barWrap.firstElementChild,fill=track?.firstElementChild;
        if(track&&fill){
          if(remFrac===0)track.setAttribute('data-empty','1');else track.removeAttribute('data-empty');
          fill.setAttribute('data-level',level);
          fill.style.width=remFrac===null?'0%':`${(remFrac*100).toFixed(1)}%`;
          fill.style.minWidth=remFrac!==null&&remFrac>0?'4px':'0';
        }
      }
      if(!badge){
        badge=document.createElement('div');
        badge.setAttribute('data-ag-pulse-quota-ext','est');
        row.append(badge);
      }
      if(row.getAttribute('data-ag-pulse-has-est')!=='1')row.setAttribute('data-ag-pulse-has-est','1');
      let remUsd='',totUsd='',tokStr='',titleStr='',isPending=false,pendingText='';
      if(isDisabled){
        isPending=true;
        pendingText=t(w.blockedByWeekly?'estWeeklyPaused':'estWindowDisabled');
        titleStr=w.blockedByWeekly?t('estWeeklyPausedSub'):t('disabledQuota');
      }else if(!quotaMismatch&&w.calibrated){
        if(w.totalQuotaUsd!=null){
          remUsd=`~${fmtShortUsd(w.remainingQuotaUsd)}`;
          totUsd=`/ ${fmtShortUsd(w.totalQuotaUsd)}`;
        }
        const tok=w.estimatedRemainingTokens,totTok=w.estimatedTotalTokens;
        tokStr=tok==null?'':tok===0?'0 tok':`${compact(tok)} tok`;
        const prior=w.calibrationSource==='prior-window'?` (${t('estPrior')})`:'';
        const usdTip=w.totalQuotaUsd!=null?`~${fmtUsd(w.remainingQuotaUsd)} / ~${fmtUsd(w.totalQuotaUsd)}`:'';
        const tokTip=tok!=null?`${count(tok)}${totTok!=null?' / '+count(totTok):''} tok`:'';
        titleStr=[usdTip,tokTip].filter(Boolean).join(' · ')+prior;
      }else{
        isPending=true;
        const isRecal=Boolean(w.recalibratedAt);
        pendingText=t(isRecal?'estWaitingRecal':'estWaiting');
        titleStr=`${pendingText} · ${t(isRecal?'estWaitingRecalSub':'estWaitingSub')}`;
      }
      const sig=`${isPending?pendingText:''}|${remUsd}|${totUsd}|${tokStr}|${language.language}`;
      if(badge.dataset.sig!==sig){
        badge.dataset.sig=sig;
        badge.replaceChildren();
        if(isPending){
          const p=document.createElement('span');p.className='ag-est-pending';p.textContent=pendingText;
          badge.append(p);
        }else if(remUsd){
          const usd=document.createElement('span');usd.className='ag-est-usd';
          const rem=document.createElement('span');rem.className='ag-est-rem';rem.textContent=remUsd;
          const tot=document.createElement('span');tot.className='ag-est-tot';tot.textContent=totUsd;
          usd.append(rem,tot);
          badge.append(usd);
          if(tokStr){
            const tk=document.createElement('span');tk.className='ag-est-tok';tk.textContent=tokStr;
            badge.append(tk);
          }
        }else if(tokStr){
          const usd=document.createElement('span');usd.className='ag-est-usd';
          const rem=document.createElement('span');rem.className='ag-est-rem';rem.textContent=`~${tokStr}`;
          usd.append(rem);
          badge.append(usd);
        }
      }
      if(badge.title!==titleStr)badge.title=titleStr;
    }
    if(hasMismatch){
      const domSig=domParts.join('\n');
      let st=popupMismatchState.get(popup);
      if(!st||st.sig!==domSig){st={sig:domSig,tries:0};popupMismatchState.set(popup,st);}
      if(st.tries<2){st.tries++;triggerNativeUsageRefresh('mismatch');}
    }
    let footer=inner.querySelector('[data-ag-pulse-quota-ext="footer"]');
    const pBar=primaryBar(),pDash=pBar?.getUsageDashboard();
    const canOpenEst=Boolean(pDash&&acct.usage);
    const canRecal=Boolean(host()?.recalibrateQuota);
    if(canOpenEst||canRecal){
      if(!footer||footer.tagName==='BUTTON'){
        footer?.remove();
        footer=document.createElement('div');
        footer.setAttribute('data-ag-pulse-quota-ext','footer');
        for(const ev of ['pointerdown','mousedown','mouseup','click'])footer.addEventListener(ev,e=>e.stopPropagation());
        inner.append(footer);
      }
      const rState=popup._agRecalState||'idle';
      const sig=`${rState}|${canOpenEst?1:0}|${canRecal?1:0}|${language.language}`;
      if(footer.dataset.sig!==sig){
        footer.dataset.sig=sig;
        footer.replaceChildren();
        if(rState==='confirm'||rState==='busy'){
          const prompt=document.createElement('span');
          prompt.className='ag-ext-recal-prompt';
          prompt.textContent=t('estRecalibrateConfirmPopup');
          prompt.title=t('estRecalibrateConfirmPopup');
          const actions=document.createElement('div');
          actions.className='ag-ext-recal-actions';
          const cancelBtn=document.createElement('button');
          cancelBtn.type='button';
          cancelBtn.className='ag-ext-recal-cancel';
          cancelBtn.setAttribute('data-ag-pulse-recal','cancel');
          cancelBtn.disabled=rState==='busy';
          cancelBtn.textContent=t('estCancel');
          cancelBtn.addEventListener('click',e=>{
            e.stopPropagation();
            if(popup._agRecalState==='busy')return;
            popup._agRecalState='idle';
            enhanceNativeUsagePopup();
          });
          const confirmBtn=document.createElement('button');
          confirmBtn.type='button';
          confirmBtn.className='ag-ext-recal-confirm';
          confirmBtn.setAttribute('data-ag-pulse-recal','confirm');
          confirmBtn.disabled=rState==='busy';
          confirmBtn.textContent=t(rState==='busy'?'estRecalibrating':'estConfirm');
          confirmBtn.addEventListener('click',async e=>{
            e.stopPropagation();
            if(popup._agRecalState==='busy'||!host()?.recalibrateQuota)return;
            popup._agRecalState='busy';
            enhanceNativeUsagePopup();
            try{
              const res=await host().recalibrateQuota();
              if(res&&res.ok===false)throw new Error(res.error||'Recalibration failed');
              await primaryBar()?.refresh(true);
              popup._agRecalState='done';
            }catch{
              popup._agRecalState='err';
            }
            clearTimeout(popup._agRecalTimer);
            popup._agRecalTimer=setTimeout(()=>{
              if(popup._agRecalState==='done'||popup._agRecalState==='err'){
                popup._agRecalState='idle';
                if(popup.isConnected)enhanceNativeUsagePopup();
              }
            },2200);
            if(popup.isConnected)enhanceNativeUsagePopup();
          });
          actions.append(cancelBtn,confirmBtn);
          footer.append(prompt,actions);
        }else{
          if(canOpenEst){
            const openBtn=document.createElement('button');
            openBtn.type='button';
            openBtn.className='ag-ext-open-btn';
            openBtn.setAttribute('data-ag-pulse-recal','open-estimate');
            const lbl=document.createElement('span');
            lbl.textContent=t('estCalibrationBtn');
            const ns='http://www.w3.org/2000/svg';
            const svgNode=document.createElementNS(ns,'svg');
            svgNode.setAttribute('viewBox','0 0 16 16');svgNode.setAttribute('aria-hidden','true');
            const pathNode=document.createElementNS(ns,'path');
            pathNode.setAttribute('d','M3 8h10M9 4l4 4-4 4');
            svgNode.append(pathNode);
            openBtn.append(lbl,svgNode);
            openBtn.addEventListener('click',e=>{
              e.stopPropagation();
              const originRect=openBtn.getBoundingClientRect();
              const curBar=primaryBar(),curDash=curBar?.getUsageDashboard(),curAcct=curBar?.getData()||sharedAccount;
              const resolveTrigger=()=>document.querySelector('[data-testid="model-selector-trigger"]')||curBar?.node?.shadowRoot?.querySelector('[data-card="context"]')||null;
              const escInit={key:'Escape',code:'Escape',keyCode:27,which:27,bubbles:true,cancelable:true};
              popup.dispatchEvent(new KeyboardEvent('keydown',escInit));
              document.activeElement?.dispatchEvent?.(new KeyboardEvent('keydown',escInit));
              curDash?.open(curAcct?.usage,resolveTrigger,'estimate',originRect);
            });
            footer.append(openBtn);
          }
          if(canRecal){
            const recalBtn=document.createElement('button');
            recalBtn.type='button';
            recalBtn.className='ag-ext-recal-btn';
            recalBtn.setAttribute('data-ag-pulse-recal','trigger');
            if(rState==='done')recalBtn.dataset.done='1';
            if(rState==='err')recalBtn.dataset.err='1';
            recalBtn.textContent=t(rState==='done'?'estRecalibrated':rState==='err'?'estRecalibrateFailed':'estRecalibrate');
            recalBtn.addEventListener('click',e=>{
              e.stopPropagation();
              popup._agRecalState='confirm';
              enhanceNativeUsagePopup();
            });
            footer.append(recalBtn);
          }
        }
      }
    }else if(footer){
      footer.remove();
    }
  }
  function renderNativeUsagePanel(){enhanceNativeUsagePopup();}
  function syncNativeUsagePanel(){enhanceNativeUsagePopup();}
  function scheduleNativeUsageSync(){
    if(surface||nativeUsageFrame!==null)return;
    nativeUsageFrame=requestAnimationFrame(()=>{nativeUsageFrame=null;enhanceNativeUsagePopup();});
  }
  function disposeNativeUsagePanel(){
    if(nativeUsageFrame!==null){cancelAnimationFrame(nativeUsageFrame);nativeUsageFrame=null;}
    syncNativePopupObserver(null);
    for(const el of document.querySelectorAll('[data-ag-pulse-quota-ext]'))el.remove();
    for(const el of document.querySelectorAll('[data-ag-pulse-usage-popup]'))el.removeAttribute('data-ag-pulse-usage-popup');
    for(const el of document.querySelectorAll('[data-ag-pulse-has-est]'))el.removeAttribute('data-ag-pulse-has-est');
    for(const el of document.querySelectorAll('[data-ag-pulse-quota-level]'))el.removeAttribute('data-ag-pulse-quota-level');
    nativeUsageStyle?.remove();nativeUsageStyle=null;
  }
  function reconcileBars(){
    if(pageDisposed)return;
    if(bars.some(b=>b.hasOpenUsage())){
      for(const b of bars)if(b.hasOpenUsage())b.parkIfDetached();
      syncBarIds();
      return;
    }
    const retainedUnboxed=bars.find(b=>b.composer&&!b.composer.box)?.composer||null;
    const foundList=findComposers(retainedUnboxed);
    const usedBars=new Set(),assigned=new Map();
    for(const found of foundList){
      const match=bars.find(b=>!usedBars.has(b)&&b.composer?.editor===found.editor);
      if(match){usedBars.add(match);assigned.set(found,match);}
    }
    for(const found of foundList){
      if(assigned.has(found))continue;
      const match=bars.find(b=>!usedBars.has(b)&&((found.box&&b.composer?.box===found.box)||(b.composer?.row===found.row&&b.composer?.branch===found.branch)));
      if(match){usedBars.add(match);assigned.set(found,match);}
    }
    for(const found of foundList){
      if(assigned.has(found))continue;
      const reusable=bars.find(b=>!usedBars.has(b)&&(!b.node?.isConnected||!b.composer?.row?.isConnected||b.node?.parentElement===document.body));
      if(reusable){usedBars.add(reusable);assigned.set(found,reusable);}
    }
    for(const found of foundList){
      let b=assigned.get(found);
      if(!b){b=createBarController(allocBarSlot());bars.push(b);usedBars.add(b);}
      b.mountFound(found);
    }
    for(let i=bars.length-1;i>=0;i--){
      const b=bars[i];
      if(usedBars.has(b))continue;
      b.disposeBar();
      bars.splice(i,1);
    }
    syncBarIds();
  }
  function scheduleReconcile(throttled=false,quiet=false){
    if(pageDisposed||reconcileFrame!==null)return;
    if(throttled===true&&bars.length){
      const minGap=quiet&&bars.every(b=>b.node?.isConnected&&b.composer?.row?.isConnected&&(!b.composer?.editor||b.composer.editor.isConnected))?500:90;
      const wait=minGap-(Date.now()-lastReconcileAt);
      if(wait>0){
        if(reconcileTimer===null)reconcileTimer=setTimeout(()=>{reconcileTimer=null;scheduleReconcile(false);},wait);
        return;
      }
    }
    if(reconcileTimer!==null){clearTimeout(reconcileTimer);reconcileTimer=null;}
    reconcileFrame=requestAnimationFrame(()=>{reconcileFrame=null;lastReconcileAt=Date.now();reconcileBars();});
  }
  const observer=new MutationObserver(records=>{
    let layoutDirty=false,popupRelevant=nativeUsageInjected,structuralDirty=false;
    const touchedBars=new Set();
    for(const record of records){
      const tEl=record.target;
      const hostEl=tEl?.nodeType===3?tEl.parentElement:tEl;
      if(hostEl instanceof Element&&(hostEl.hasAttribute('data-ag-pulse-bar')||hostEl.closest('[data-ag-pulse-bar]')))continue;
      for(const b of bars){
        const sc=b.composer?.box||b.composer?.row;
        if(sc&&(tEl===sc||sc.contains(hostEl)))touchedBars.add(b);
      }
      if(hostEl instanceof Element&&(hostEl.hasAttribute('data-ag-pulse-quota-ext')||hostEl.closest('[data-ag-pulse-quota-ext]')))continue;
      if(record.type==='attributes'&&['data-ag-pulse-usage-popup','data-ag-pulse-has-est','data-ag-pulse-quota-level'].includes(record.attributeName))continue;
      const inPortal=hostEl instanceof Element&&Boolean(hostEl.closest('[data-base-ui-portal],[role="menu"],[role="dialog"]'));
      if(!popupRelevant){
        if(inPortal||hostEl===document.body||hostEl===document.documentElement)popupRelevant=true;
        else if(record.type==='childList'&&record.addedNodes.length){
          for(const n of record.addedNodes){
            if(n instanceof Element&&(n.matches('[data-base-ui-portal],[role="menu"],[role="dialog"]')||n.hasAttribute('data-ag-pulse-usage-popup'))){popupRelevant=true;break;}
          }
        }
      }
      if(!structuralDirty&&(hostEl===document.body||hostEl===document.documentElement||(record.type==='attributes'&&(record.attributeName==='data-cascade-id'||record.attributeName==='data-testid'||record.attributeName==='contenteditable'))))structuralDirty=true;
      if(!layoutDirty&&(!inPortal||(record.type==='childList'&&hostEl instanceof Element&&hostEl.hasAttribute('data-base-ui-portal'))))layoutDirty=true;
    }
    if(touchedBars.size||layoutDirty){
      for(const b of bars)b.onMutation(touchedBars.has(b),layoutDirty);
    }
    if(layoutDirty)scheduleReconcile(true,!structuralDirty&&touchedBars.size===0);
    if(popupRelevant)scheduleNativeUsageSync();
  });
  observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['style','class','hidden','inert','disabled','title','data-cascade-id','data-testid','data-tooltip-id','aria-label','role','contenteditable','data-side']});
  const onKey=e=>{for(const b of bars)b.onKey(e);};
  const onPointer=e=>{for(const b of bars)b.onPointerDown(e);};
  const onFocusIn=()=>{if(!bars.length||bars.some(b=>!b.composer?.box))scheduleReconcile();};
  const onResize=()=>{reconcileBars();for(const b of bars)b.onResize();scheduleNativeUsageSync();};
  const onScroll=e=>{
    for(const b of bars)b.onScroll(e);
    if(!bars.length||bars.some(b=>!b.node?.isConnected))scheduleReconcile(true);
    if(nativeUsageInjected)scheduleNativeUsageSync();
  };
  const onVisibility=()=>{for(const b of bars)b.onVisibility();};
  const onDensityMedia=()=>{for(const b of bars)b.stopDensityMotion();};
  document.addEventListener('keydown',onKey);document.addEventListener('pointerdown',onPointer);
  document.addEventListener('focusin',onFocusIn);
  window.addEventListener('resize',onResize);document.addEventListener('scroll',onScroll,{capture:true,passive:true});
  document.addEventListener('visibilitychange',onVisibility);
  densityMedia.addEventListener('change',onDensityMedia);
  const liveTimerId=setInterval(()=>{if(!pageDisposed&&!document.hidden)for(const b of bars)b.onLiveTick();},100);
  const timerId=setInterval(()=>{reconcileBars();for(const b of bars)b.onHeartbeat();syncNativeUsagePanel();},1000);
  window.__agPulseDispose=()=>{
    pageDisposed=true;nativeQuotaForceQueued=false;nativeQuotaForceAt=0;convoCache.clear();ttftStates.clear();sharedAccount=null;
    clearInterval(timerId);clearInterval(liveTimerId);
    if(reconcileTimer!==null){clearTimeout(reconcileTimer);reconcileTimer=null;}
    if(reconcileFrame!==null){cancelAnimationFrame(reconcileFrame);reconcileFrame=null;}
    observer.disconnect();
    for(const b of bars.splice(0))b.disposeBar();
    preferences.dispose();disposeNativeUsagePanel();
    document.removeEventListener('keydown',onKey);document.removeEventListener('pointerdown',onPointer);
    document.removeEventListener('focusin',onFocusIn);
    document.removeEventListener('scroll',onScroll,{capture:true});window.removeEventListener('resize',onResize);
    document.removeEventListener('visibilitychange',onVisibility);
    densityMedia.removeEventListener('change',onDensityMedia);
    document.removeEventListener('DOMContentLoaded',reconcileBars);
    window.__agPulseInlineInstalled=false;delete window.__agPulseDispose;
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',reconcileBars,{once:true});else reconcileBars();
};
