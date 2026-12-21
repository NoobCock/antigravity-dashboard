// Load the production widget: copying its timer functions would miss DOM and
// top-layer lifecycle failures when the host removes/replaces its composer.
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {dirname,join} from 'node:path';
import assert from 'node:assert/strict';

const repo=join(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const factories=['i18n','theme','inline-widget'].map(name=>require(join(repo,'compat',`${name}.cjs`)).toString());
const install=`window.__agPulseI18nFactory=${factories[0]};window.__agPulseThemeFactory=${factories[1]};(${factories[2]})();`;
const html=await readFile(join(repo,'sidecars','panel','toolbar-preview.html'),'utf8');
const conversation='11111111-1111-1111-1111-111111111111';
const preferences={language:'en',languageGuideDismissed:true,revision:1};
const baseMetrics={connection:'live',groups:[],speed:{conversationId:conversation,counts:{},cache:null,context:null}};
let metrics=baseMetrics;
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!['/fixture','/inline-widget.js','/api/preferences','/api/metrics'].includes(path)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':path==='/fixture'?'text/html;charset=utf-8':path==='/inline-widget.js'?'text/javascript':'application/json'});
  res.end(path==='/fixture'?html:path==='/inline-widget.js'?install:JSON.stringify(path==='/api/preferences'?preferences:metrics));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
let browser;
const results=[],errors=[];
const host=page=>page.locator('#ag-pulse-status-bar');
const chip=(page,name)=>host(page).locator(`[data-card=${name}]`);
const mini=(page,name)=>host(page).locator(`#${name}-mini`);
const card=(page,name)=>host(page).locator(`#${name}-card`);
const outside=page=>page.mouse.move(10,700);
async function check(name,run,{realTimers=false,initialMetrics=baseMetrics}={}){
  metrics=initialMetrics;
  const page=await browser.newPage({viewport:{width:1100,height:850}});
  page.on('pageerror',error=>errors.push({case:name,message:error.message}));
  try{
    // Install before the widget registers timers/rAF callbacks. Replacing the
    // clock after mount can strand a native layout callback on macOS Chromium.
    if(!realTimers){await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+100));}
    await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
    await chip(page,'speed').waitFor();
    if(!realTimers)await page.clock.runFor(32);
    await run(page);
    assert.deepEqual(errors,[],'Production widget must not throw browser errors');
    results.push(name);
  }finally{await page.close();}
}
try{
  browser=await chromium.launch(process.platform==='win32'&&!process.env.CI?{channel:'msedge',headless:true}:{headless:true});
  await check('cold hover waits exactly 250ms and opens mini preview only',async page=>{
    await chip(page,'speed').hover();assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await card(page,'speed').isVisible(),false);
    await page.clock.runFor(249);assert.equal(await mini(page,'speed').isVisible(),false);
    await page.clock.runFor(1);assert.equal(await mini(page,'speed').isVisible(),true);assert.equal(await card(page,'speed').isVisible(),false);
  });
  await check('leaving before the delay cancels opening',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await outside(page);await page.clock.runFor(500);assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await card(page,'speed').isVisible(),false);
  });
  await check('switching cold chips cancels the previous timer',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await chip(page,'cache').hover();await page.clock.runFor(150);
    assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await mini(page,'cache').isVisible(),false);
    await page.clock.runFor(100);assert.equal(await mini(page,'cache').isVisible(),true);assert.equal(await card(page,'cache').isVisible(),false);
  });
  await check('warm switching across all three mini previews remains immediate and stable',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(250);assert.equal(await mini(page,'speed').isVisible(),true);
    await chip(page,'cache').hover();assert.equal(await mini(page,'cache').isVisible(),true);assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await card(page,'cache').isVisible(),false);
    await chip(page,'context').hover();assert.equal(await mini(page,'context').isVisible(),true);assert.equal(await mini(page,'cache').isVisible(),false);assert.equal(await card(page,'context').isVisible(),false);
    await outside(page);await page.clock.runFor(120);assert.equal(await mini(page,'context').isVisible(),false);
  });
  for(const elapsed of [349,350,400])await check(`warm window expires 350ms after leaving (${elapsed}ms)`,async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(250);
    await outside(page);await page.clock.runFor(elapsed);await chip(page,'cache').hover();
    assert.equal(await mini(page,'cache').isVisible(),elapsed<350);
    if(elapsed>=350){await page.clock.runFor(249);assert.equal(await mini(page,'cache').isVisible(),false);await page.clock.runFor(1);assert.equal(await mini(page,'cache').isVisible(),true);}
  });
  await check('click and keyboard focus open full cards immediately',async page=>{
    await chip(page,'speed').click();assert.equal(await card(page,'speed').isVisible(),true);assert.equal(await mini(page,'speed').isVisible(),false);
    await chip(page,'speed').click();assert.equal(await card(page,'speed').isVisible(),false);
    await chip(page,'cache').click();assert.equal(await card(page,'cache').isVisible(),true);
    await page.keyboard.press('Escape');assert.equal(await card(page,'cache').isVisible(),false);
    await chip(page,'context').click();assert.equal(await card(page,'context').isVisible(),true);
    await page.keyboard.press('Escape');assert.equal(await card(page,'context').isVisible(),false);
    await chip(page,'speed').focus();assert.equal(await card(page,'speed').isVisible(),true);
  });
  for(const dismissal of ['Escape','outside click'])await check(`${dismissal} resets warm state`,async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(250);assert.equal(await mini(page,'speed').isVisible(),true);
    if(dismissal==='Escape')await page.keyboard.press('Escape');else await page.mouse.click(10,700);
    await chip(page,'cache').hover();assert.equal(await mini(page,'cache').isVisible(),false);
    await page.clock.runFor(250);assert.equal(await mini(page,'cache').isVisible(),true);
  });
  await check('blocked layout cancels a pending popup',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    const width=await host(page).evaluate(node=>{
      node.style.flex='0 0 40px';node.style.maxWidth='40px';
      const width=node.getBoundingClientRect().width;
      // Exercise the production resize listener under the same clock; native
      // ResizeObserver delivery is asynchronous and not driven by runFor().
      window.dispatchEvent(new Event('resize'));
      return width;
    });
    assert.ok(width>0&&width<=40,'The fixture must actually constrain the strip to 40px');
    await page.clock.runFor(16);assert.equal(await host(page).getAttribute('data-layout'),'blocked');
    await page.clock.runFor(500);assert.equal(await host(page).getAttribute('data-layout'),'blocked');assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await card(page,'speed').isVisible(),false);
  });
  await check('navigation rejects an old pending popup before the next heartbeat',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await page.evaluate(()=>history.pushState({},'', '/c/22222222-2222-2222-2222-222222222222'));
    await page.clock.runFor(150);assert.equal(await mini(page,'speed').isVisible(),false);assert.equal(await card(page,'speed').isVisible(),false);
  });
  await check('detached composer cancels pending work and recovers after remount',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await page.evaluate(()=>{window.savedComposer=document.querySelector('.rounded-composer');window.savedComposer.remove();});
    await page.clock.runFor(500);assert.equal(await host(page).count(),0);
    // Restoring a control under a stationary pointer can legitimately emit a
    // new pointerenter. Isolate cancellation of the removed control's timer.
    await outside(page);
    await page.evaluate(()=>document.body.append(window.savedComposer));await page.clock.runFor(1000);
    assert.equal(await host(page).count(),1);assert.equal(await mini(page,'speed').isVisible(),false);
    await outside(page);
    await chip(page,'speed').hover();assert.equal(await mini(page,'speed').isVisible(),false);
    await page.clock.runFor(250);assert.equal(await mini(page,'speed').isVisible(),true);
  });
  await check('replacement editor does not inherit a pending hover',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await page.evaluate(()=>{const editor=document.querySelector('.editor');editor.replaceWith(editor.cloneNode(true));});
    await page.clock.runFor(500);assert.equal(await mini(page,'speed').isVisible(),false);
  });
  await check('disposal cancels pending work',async page=>{
    await chip(page,'speed').hover();await page.clock.runFor(100);
    await page.evaluate(()=>window.__agPulseDispose());await page.clock.runFor(500);assert.equal(await host(page).count(),0);
  });
  await check('first token wait switches Avg TTFT to highlighted First Token stopwatch, holds TTFT on TPS chart, then restores Avg TTFT',async page=>{
    await chip(page,'speed').click();
    assert.equal(await card(page,'speed').isVisible(),true);
    const ttftCell=host(page).locator('#ttft-cell');
    const ttftLabel=host(page).locator('#ttft-label');
    const ttftVal=host(page).locator('#ttft');
    const chartHover=host(page).locator('#tps-chart-hover');
    await ttftVal.filter({hasText:'1.20s'}).waitFor();
    assert.equal(await ttftLabel.textContent(),'Avg TTFT');
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-waiting')||el.classList.contains('ttft-landed')),false);
    assert.equal(await chartHover.textContent(),'');

    const nowMs=await page.evaluate(()=>Date.now());
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:4,requests:2,measuredRequests:2,
        tps:82,outputTps:82,latestOutputTps:85,tpsHistory:[{tps:80,duration:3},{tps:85,duration:4}],
        modelSeconds:6,toolSeconds:1,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{responseOutput:200,thinkingOutput:100},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(nowMs-200).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(nowMs-200).toISOString(),waitingRequestKey:'req-after:3'},
        liveStream:{stepIndex:4,startedAt:new Date(nowMs-200).toISOString(),bytes:0,hasFirstToken:false,firstTokenSeconds:null},
      },
    };
    await page.clock.runFor(3000);
    await ttftLabel.filter({hasText:'First Token'}).waitFor();
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-waiting')&&!el.classList.contains('ttft-landed')),true);
    const tick1=parseFloat(await ttftVal.textContent());
    await page.clock.runFor(400);
    const tick2=parseFloat(await ttftVal.textContent());
    assert.ok(tick2>=tick1+0.35,`Expected stopwatch to advance over 400ms, got ${tick1} -> ${tick2}`);

    const tokenNowMs=await page.evaluate(()=>Date.now());
    metrics={
      ...metrics,
      speed:{
        ...metrics.speed,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(nowMs-200).toISOString(),activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveStream:{stepIndex:4,startedAt:new Date(tokenNowMs).toISOString(),bytes:64,hasFirstToken:true,firstTokenSeconds:2.45},
      },
    };
    await page.clock.runFor(1000);
    await chartHover.filter({hasText:'TTFT 2.45s'}).waitFor();
    assert.equal(await ttftLabel.textContent(),'First Token');
    assert.equal(await ttftVal.textContent(),'2.45s');
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-landed')&&!el.classList.contains('ttft-waiting')),true);
    assert.equal(await chartHover.getAttribute('data-ttft'),'1');

    // Request completes mid-hold with upstream timeToFirstToken = 2.40s and session avg = 1.60s
    metrics={
      ...metrics,
      speed:{
        ...metrics.speed,
        requests:3,measuredRequests:3,ttftSeconds:1.6,latestTtftSeconds:2.4,
        liveTiming:{isRunning:false,activeModelStartedAt:null,activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveStream:null,
      },
    };
    await page.clock.runFor(1000);
    await ttftVal.filter({hasText:'2.40s'}).waitFor();
    assert.equal(await ttftLabel.textContent(),'First Token');
    assert.equal(await chartHover.textContent(),'TTFT 2.40s');

    // Advance past remaining 2.8s of the 3.8s hold window while idle -> must revert to Avg TTFT and clear chart badge
    await page.clock.runFor(2900);
    assert.equal(await ttftLabel.textContent(),'Avg TTFT');
    assert.equal(await ttftVal.textContent(),'1.60s');
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-waiting')||el.classList.contains('ttft-landed')),false);
    assert.equal(await chartHover.textContent(),'');
    assert.equal(await chartHover.getAttribute('data-ttft'),null);
  },{
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:1,steps:2,requests:2,measuredRequests:2,
        tps:82,outputTps:82,latestOutputTps:85,tpsHistory:[{tps:80,duration:3},{tps:85,duration:4}],
        modelSeconds:6,toolSeconds:1,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{responseOutput:200,thinkingOutput:100},cache:null,context:null,
        liveTiming:{isRunning:false,activeModelStartedAt:null,activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveStream:null,
      },
    },
  });
  await check('composer Stop button triggers highlighted First Token stopwatch immediately even before backend status flips',async page=>{
    await chip(page,'speed').click();
    const ttftCell=host(page).locator('#ttft-cell');
    const ttftLabel=host(page).locator('#ttft-label');
    const ttftVal=host(page).locator('#ttft');
    await ttftVal.filter({hasText:'1.20s'}).waitFor();
    assert.equal(await ttftLabel.textContent(),'Avg TTFT');

    // Simulate user sending message: composer Send button turns into red square Stop button while backend still temporarily reports IDLE
    await page.evaluate(()=>{
      const btn=document.querySelector('.send');
      btn.setAttribute('aria-label','');
      btn.innerHTML='<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#ef4444"></span>';
    });
    await page.clock.runFor(20);
    assert.equal(await ttftLabel.textContent(),'First Token');
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-waiting')),true);
    const t0=parseFloat(await ttftVal.textContent());
    await page.clock.runFor(500);
    const t1=parseFloat(await ttftVal.textContent());
    assert.ok(t1>=t0+0.4,`Optimistic First Token stopwatch must keep ticking while red Stop square is visible: ${t0} -> ${t1}`);

    // /compact finishes with no new assistant message (requests unchanged, restoredFromHistory: true): Stop disappears -> must exit TTFT wait immediately
    const nowCompact=await page.evaluate(()=>Date.now());
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:4,steps:8,requests:3,measuredRequests:3,
        tps:95,outputTps:95,latestOutputTps:92,tpsHistory:[{tps:95,duration:4}],
        modelSeconds:12,toolSeconds:2,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{responseOutput:300,thinkingOutput:120},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(nowCompact-400).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(nowCompact-400).toISOString(),waitingRequestKey:'req-after:7'},
        liveActivity:{stage:'compacting',subStage:'compacting',tool:'/compact',startedAt:new Date(nowCompact-400).toISOString(),waitSince:new Date(nowCompact-400).toISOString(),retryAttempts:0,activeToolCount:0,streamBytes:0},
        liveStream:null,
      },
    };
    await page.clock.runFor(1100);
    assert.equal(await chip(page,'speed').getAttribute('data-mode'),'ttft');
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:4,steps:9,requests:3,measuredRequests:3,
        tps:95,outputTps:95,latestOutputTps:92,tpsHistory:[{tps:95,duration:4}],
        modelSeconds:12,toolSeconds:2,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{responseOutput:300,thinkingOutput:120},cache:null,context:null,
        restoredFromHistory:true,liveTimingFresh:true,
        liveTiming:{isRunning:false,activeModelStartedAt:null,activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveActivity:null,liveStream:null,
      },
    };
    await page.evaluate(()=>{
      const btn=document.querySelector('.send');
      btn.setAttribute('aria-label','Send');
      btn.textContent='Send';
    });
    await page.clock.runFor(1200);
    assert.equal(await chip(page,'speed').getAttribute('data-mode'),'tps','Post-/compact idle without assistant message must exit TTFT wait back to TPS mode');
    assert.equal(await ttftLabel.textContent(),'Avg TTFT');
    assert.equal(await ttftCell.evaluate(el=>el.classList.contains('ttft-waiting')),false);
  },{
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:3,steps:6,requests:3,measuredRequests:3,
        tps:95,outputTps:95,latestOutputTps:92,tpsHistory:[{tps:95,duration:4}],
        modelSeconds:12,toolSeconds:2,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{responseOutput:300,thinkingOutput:120},cache:null,context:null,
        liveTiming:{isRunning:false,activeModelStartedAt:null,activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveStream:null,
      },
    },
  });
  await check('switching to another conversation and returning preserves waiting First Token stopwatch without resetting',async page=>{
    const convoB='22222222-2222-2222-2222-222222222222';
    const baseAt=await page.evaluate(()=>Date.now());
    const waitingMetrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:4,requests:2,measuredRequests:2,
        tps:90,outputTps:90,workingTps:30,latestWorkingTps:28,workingSeconds:10,
        modelSeconds:6,toolSeconds:1,ttftSeconds:1.2,latestTtftSeconds:1.1,
        counts:{output:300,responseOutput:200,thinkingOutput:100},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(baseAt-5000).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(baseAt-5000).toISOString(),waitingRequestKey:'req-after:3'},
        liveActivity:{stage:'wait',startedAt:new Date(baseAt-5000).toISOString(),waitSince:new Date(baseAt-5000).toISOString(),retryAttempts:0,activeToolCount:0,streamBytes:0},
        liveStream:null,
      },
    };
    const idleB={
      connection:'live',groups:[],
      speed:{conversationId:convoB,rounds:1,steps:2,requests:1,measuredRequests:1,tps:50,outputTps:50,workingTps:25,latestWorkingTps:25,workingSeconds:4,modelSeconds:2,toolSeconds:0,ttftSeconds:1,latestTtftSeconds:1,counts:{output:100,responseOutput:100,thinkingOutput:0},cache:null,context:null,liveTiming:{isRunning:false},liveStream:null},
    };
    metrics=waitingMetrics;
    await chip(page,'speed').click();
    await page.clock.runFor(3000);
    await host(page).locator('#ttft-label').filter({hasText:'First Token'}).waitFor();
    const beforeSwitch=parseFloat(await host(page).locator('#ttft').textContent());
    assert.ok(beforeSwitch>=7.5,`Expected >=7.5s wait elapsed, got ${beforeSwitch}`);

    // Switch away to idle conversation B
    metrics=idleB;
    await page.evaluate(id=>history.pushState({},'', '/c/'+id),convoB);
    await page.clock.runFor(1500);
    assert.equal(await host(page).locator('#ttft-label').textContent(),'Avg TTFT');

    // Switch back to conversation A (even before backend returns fresh poll!)
    metrics=waitingMetrics;
    await page.evaluate(id=>history.pushState({},'', '/c/'+id),conversation);
    await page.clock.runFor(1200);
    await chip(page,'speed').click();
    await host(page).locator('#ttft-label').filter({hasText:'First Token'}).waitFor();
    const afterReturn=parseFloat(await host(page).locator('#ttft').textContent());
    assert.ok(afterReturn>=beforeSwitch+1.0,`Stopwatch reset on conversation switch back! before=${beforeSwitch}, after=${afterReturn}`);
  });
  await check('Working details panel shows retry stage, comprehensive TPS vs Decode, and toggles smoothly',async page=>{
    const baseAt=await page.evaluate(()=>Date.now());
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:6,requests:2,measuredRequests:2,
        tps:160,outputTps:160,latestOutputTps:155,
        workingTps:24,latestWorkingTps:18,workingSeconds:40,
        workingHistory:[{tps:30,duration:15,tokens:450},{tps:18,duration:25,tokens:450}],
        workBreakdown:{
          totalSeconds:40,outputTokens:900,streamSeconds:5.6,streamTps:160,
          phases:[{id:'retry',count:3,seconds:24},{id:'wait',count:2,seconds:4},{id:'thinking',count:2,seconds:3.6},{id:'output',count:2,seconds:2},{id:'edit',count:2,seconds:6.4}],
        },
        modelSeconds:9.6,toolSeconds:6.4,ttftSeconds:2,latestTtftSeconds:2,
        counts:{output:900,responseOutput:450,thinkingOutput:450},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(baseAt-2000).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(baseAt-4000).toISOString(),waitingRequestKey:'req-after:5',liveWorkingSince:new Date(baseAt-2000).toISOString()},
        liveActivity:{stage:'retry',startedAt:new Date(baseAt-2000).toISOString(),waitSince:new Date(baseAt-4000).toISOString(),retryAttempts:3,activeToolCount:0,streamBytes:0},
        liveStream:null,
      },
    };
    await chip(page,'speed').click();
    await page.clock.runFor(3000);
    assert.equal(await host(page).locator('#work-section').getAttribute('data-stage'),'retry');
    assert.match(await host(page).locator('#work-stage').textContent(),/Retry #3/);
    assert.equal(await host(page).locator('#work-decode-tag').count(),0);
    const heroVal=parseFloat(await host(page).locator('#speed-hero-tps').textContent());
    assert.equal(heroVal,160,`Hero TPS must show pure model outputTps (160.0) instead of tool/retry-diluted workingTps (24): got ${heroVal}`);
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="true"]').waitFor();
    await page.clock.runFor(280);
    assert.ok(await host(page).locator('#work-rows .work-row').count()>=5);
    assert.equal(await host(page).locator('#work-compare').count(),0);
    const rowsBox=await host(page).locator('#work-rows').boundingBox();
    const trackBox=await host(page).locator('#work-track').boundingBox();
    assert.ok(trackBox.y>=rowsBox.y+rowsBox.height-2,'Proportion bar must sit at the bottom of working details');
    await host(page).locator('#work-track i[data-phase="edit"]').hover();
    assert.equal(await host(page).locator('#work-panel').getAttribute('data-hover-phase'),'edit');
    assert.equal(await host(page).locator('#work-rows .work-row[data-phase="edit"]').getAttribute('data-hovered'),'1');
    await outside(page);
    await host(page).locator('#work-toggle').click();
    await page.clock.runFor(60);
    // Interrupt mid-collapse and re-expand cleanly
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="true"]').waitFor();
    await page.clock.runFor(260);
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="false"]').waitFor();
  });
  await check('Working details expands upward while keeping toggle locked under cursor and is interruptible',async page=>{
    await page.evaluate(()=>{const c=document.querySelector('.rounded-composer');if(c)c.style.marginTop='540px';});
    await page.waitForTimeout(100);
    await chip(page,'speed').click();
    await card(page,'speed').waitFor();
    await page.waitForTimeout(350);
    assert.equal(await card(page,'speed').getAttribute('data-side'),'above');
    const toggleBefore=await host(page).locator('#work-toggle').boundingBox();
    const cardBefore=await card(page,'speed').boundingBox();
    await host(page).locator('#work-toggle').click();
    // Mid-flight check: toggle stays stationary even halfway through animation!
    await page.waitForTimeout(80);
    const toggleMid=await host(page).locator('#work-toggle').boundingBox();
    assert.ok(Math.abs(toggleMid.y-toggleBefore.y)<2,`Toggle moved mid-animation: before=${toggleBefore.y}, mid=${toggleMid.y}`);
    // Interrupt mid-flight -> collapse -> immediately re-open!
    await host(page).locator('#work-toggle').click();
    await page.waitForTimeout(60);
    await host(page).locator('#work-toggle').click();
    await page.waitForTimeout(320);
    const toggleAfter=await host(page).locator('#work-toggle').boundingBox();
    const cardAfter=await card(page,'speed').boundingBox();
    assert.ok(cardAfter.y<cardBefore.y-30,`Card must expand upward: before.y=${cardBefore.y}, after.y=${cardAfter.y}`);
    assert.ok(Math.abs(toggleAfter.y-toggleBefore.y)<2,`Work toggle must stay stationary under cursor: before=${toggleBefore.y}, after=${toggleAfter.y}`);
  },{
    realTimers:true,
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:6,requests:2,measuredRequests:2,
        tps:140,outputTps:140,workingTps:45,latestWorkingTps:42,workingSeconds:20,
        workingHistory:[{tps:45,duration:20,tokens:900}],
        workBreakdown:{totalSeconds:20,outputTokens:900,streamSeconds:6.4,streamTps:140,phases:[{id:'wait',count:2,seconds:4},{id:'thinking',count:2,seconds:5},{id:'output',count:2,seconds:4},{id:'edit',count:2,seconds:7}]},
        modelSeconds:13,toolSeconds:7,ttftSeconds:2,latestTtftSeconds:2,
        counts:{output:900,responseOutput:500,thinkingOutput:400},cache:null,context:null,
        liveTiming:{isRunning:false},liveActivity:null,liveStream:null,
      },
    },
  });
  await check('Live turn activity belongs to Working details collapse target and supports inner toggle',async page=>{
    await chip(page,'speed').click();
    await card(page,'speed').waitFor();
    await host(page).locator('#speed-card:not([data-animating])').waitFor();
    assert.equal(await host(page).locator('#work-decode-tag').count(),0);
    // When Working details is collapsed, Live turn activity is collapsed along with it
    await host(page).locator('#work-panel[data-open="false"]').waitFor({state:'attached'});
    const workCollapsedBox=await host(page).locator('#work-panel').boundingBox();
    assert.ok(!workCollapsedBox||workCollapsedBox.height<1,`Expected collapsed Working details height 0, got ${workCollapsedBox?.height}`);
    // Expanding Working details expands both Live turn activity and phase breakdown
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="true"]').waitFor();
    await host(page).locator('#work-trace-box:not([hidden])').waitFor();
    await host(page).locator('#work-trace-panel[data-open="true"]').waitFor();
    await page.waitForTimeout(300);
    const traceOpenBox=await host(page).locator('#work-trace-panel').boundingBox();
    assert.ok(traceOpenBox&&traceOpenBox.height>40,`Expected expanded Live turn activity panel height > 40, got ${traceOpenBox?.height}`);
    const scrollOpen=await host(page).locator('#work-trace-list').evaluate(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight}));
    assert.ok(scrollOpen.max>10&&Math.abs(scrollOpen.top-scrollOpen.max)<=2,`Expected Live turn activity list auto-scrolled to bottom on open: ${JSON.stringify(scrollOpen)}`);
    // Inner Live turn activity toggle still collapses/expands cleanly while Working details stays open
    await host(page).locator('#work-trace-toggle').click();
    await page.waitForTimeout(60);
    await host(page).locator('#work-trace-toggle').click();
    await page.waitForTimeout(300);
    assert.equal(await host(page).locator('#work-trace-toggle').getAttribute('aria-expanded'),'true');
    await host(page).locator('#work-trace-toggle').click();
    await host(page).locator('#work-trace-panel[data-open="false"]').waitFor({state:'attached'});
    await page.waitForTimeout(300);
    const traceClosedBox=await host(page).locator('#work-trace-panel').boundingBox();
    assert.ok(!traceClosedBox||traceClosedBox.height<1,`Collapsed Live turn activity panel must settle to 0 height: got ${traceClosedBox?.height}`);
    assert.equal(await host(page).locator('#work-trace-toggle').getAttribute('aria-expanded'),'false');
    await host(page).locator('#work-trace-toggle').click();
    await host(page).locator('#work-trace-panel[data-open="true"]').waitFor();
    await page.waitForTimeout(300);
    const traceReopenBox=await host(page).locator('#work-trace-panel').boundingBox();
    assert.ok(traceReopenBox&&traceReopenBox.height>40,`Re-expanded Live turn activity height must restore: got ${traceReopenBox?.height}`);
    const scrollReopen=await host(page).locator('#work-trace-list').evaluate(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight}));
    assert.ok(Math.abs(scrollReopen.top-scrollReopen.max)<=2,`Expected Live turn activity list auto-scrolled to bottom on re-expand: ${JSON.stringify(scrollReopen)}`);
    // Collapsing Working details collapses both Live turn activity and phase breakdown together
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="false"]').waitFor({state:'attached'});
    await page.waitForTimeout(300);
    const workReclosedBox=await host(page).locator('#work-panel').boundingBox();
    assert.ok(!workReclosedBox||workReclosedBox.height<1,`Re-collapsed Working details must collapse Live turn activity too: got ${workReclosedBox?.height}`);
  },{
    realTimers:true,
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:16,requests:2,measuredRequests:2,
        tps:140,outputTps:140,workingTps:45,workingSeconds:20,
        workBreakdown:{totalSeconds:20,outputTokens:900,phases:[{id:'read',count:8,seconds:10},{id:'edit',count:4,seconds:10}]},
        recentTrace:Array.from({length:12},(_,i)=>({kind:'tool',stage:i%2?'edit':'read',tool:`step_${i+1}`,status:i===11?'running':'done',durationSec:1.2})),
        modelSeconds:10,toolSeconds:10,ttftSeconds:2,counts:{output:900},cache:null,context:null,
        liveTiming:{isRunning:true},liveActivity:{stage:'edit',tool:'step_12',activeToolCount:1,streamBytes:0},liveStream:null,
      },
    },
  });
  await check('live anchor pill beside host Compacting/Working, clock morph with odometer counter, and trace box on click',async page=>{
    const baseAt=await page.evaluate(()=>Date.now());
    await page.evaluate(()=>{
      const p=document.querySelector('.project');
      if(p){const s=document.createElement('span');s.id='host-compacting-status';s.style.cssText='display:inline-block;margin:8px 0;font-size:12px;';s.textContent='Compacting · 11m 15s';p.append(s);}
    });
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:3,steps:10,requests:2,measuredRequests:2,
        tps:120,outputTps:120,latestOutputTps:115,
        workingTps:18.5,latestWorkingTps:12,workingSeconds:120,
        workingHistory:[{tps:25,duration:60,tokens:1500},{tps:12,duration:60,tokens:720}],
        workBreakdown:{totalSeconds:120,outputTokens:2220,streamSeconds:18.5,streamTps:120,phases:[{id:'retry',count:1,seconds:80},{id:'wait',count:2,seconds:20},{id:'output',count:2,seconds:20}]},
        modelSeconds:20,toolSeconds:20,ttftSeconds:10,latestTtftSeconds:10,
        counts:{output:2220,responseOutput:1200,thinkingOutput:1020},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(baseAt-605000).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(baseAt-605000).toISOString(),waitingRequestKey:'req-after:9',liveWorkingSince:new Date(baseAt-5000).toISOString()},
        liveActivity:{stage:'retry',subStage:'compacting',tool:'/compact',startedAt:new Date(baseAt-5000).toISOString(),waitSince:new Date(baseAt-605000).toISOString(),retryAttempts:1,errKind:'stream-timeout',errDetail:'10m0s',activeToolCount:0,streamBytes:0},
        previousFailure:{count:2,kind:'conn-closed',detail:'wsasend',lastAt:new Date(baseAt-900000).toISOString()},
        recentTrace:[
          {kind:'compact',stage:'compacting',tool:'/compact',status:'running',startedAt:new Date(baseAt-605000).toISOString()},
          {kind:'error',stage:'retry',status:'error',source:'log',attempt:1,errKind:'stream-timeout',errDetail:'10m0s',completedAt:new Date(baseAt-5000).toISOString(),durationSec:600},
          {kind:'error',stage:'retry',status:'running',tool:'/compact',attempt:2,errKind:'stream-timeout',errDetail:'10m0s',startedAt:new Date(baseAt-5000).toISOString()},
        ],
        liveStream:null,
      },
    };
    await page.clock.runFor(4200);
    await host(page).locator('#live-anchor-pill:not([hidden])').waitFor();
    assert.equal(await host(page).locator('#live-anchor-pill').getAttribute('data-stage'),'retry');
    assert.match(await host(page).locator('#live-anchor-text').textContent(),/Compacting.*Retry #1.*Stream idle timeout/i);
    assert.equal(await host(page).locator('#strip-live-tag').count(),0,'Abrupt strip-live-tag capsule must be removed');
    assert.equal(await chip(page,'speed').getAttribute('data-mode'),'ttft');
    assert.equal(await chip(page,'speed').getAttribute('data-stage'),'retry');
    assert.equal(await host(page).locator('#speed-unit-reel').getAttribute('data-mode'),'ttft');
    assert.ok(await host(page).locator('#tps-odo .odo-digit').count()>=3,'Odometer digit reels must render');
    const waitStr1=await host(page).locator('#tps').textContent();
    assert.equal(waitStr1.includes('.'),false,`Waiting time must show integer seconds without decimal: got ${waitStr1}`);
    const waitT1=Number(waitStr1);
    await page.clock.runFor(1200);
    const waitT2=Number(await host(page).locator('#tps').textContent());
    assert.ok(waitT2>=waitT1+1,`Odometer TTFT counter must tick up by whole seconds: ${waitT1} -> ${waitT2}`);
    const statusBox=await page.locator('#host-compacting-status').boundingBox();
    const pillBox=await host(page).locator('#live-anchor-pill').boundingBox();
    assert.ok(pillBox.x>=statusBox.x+statusBox.width,'Anchor pill must sit to the right of host Compacting text');
    assert.ok(Math.abs((pillBox.y+pillBox.height/2)-(statusBox.y+statusBox.height/2))<16,'Anchor pill must align vertically with host Compacting text');

    await chip(page,'speed').hover();await page.clock.runFor(250);
    assert.match(await host(page).locator('#mini-speed-live').textContent(),/Stream idle timeout/);
    await outside(page);await page.clock.runFor(150);

    await host(page).locator('#live-anchor-pill').click();
    await card(page,'live-work').waitFor();
    assert.equal(await card(page,'speed').isVisible(),false,'Anchor pill must open live-work inspector, not session breakdown speed card');
    assert.equal(await host(page).locator('#live-anchor-pill').isVisible(),false);
    await host(page).locator('#lw-trace-box').waitFor();
    assert.match(await host(page).locator('#live-work-stage-txt').textContent(),/Compacting.*Retry #1.*Stream idle timeout/i);
    assert.match(await host(page).locator('#live-work-diag').textContent(),/Stream idle timeout/i);
    assert.ok(await host(page).locator('#lw-trace-list .trace-row').count()>=3);
    assert.match(await host(page).locator('#lw-trace-list').textContent(),/10m0s/);

    // Pinned live-work card stays open on hover-leave and closes cleanly on outside click
    await outside(page);
    await page.clock.runFor(200);
    assert.equal(await card(page,'live-work').isVisible(),true,'Pinned live-work card should stay open until clicked outside or dismissed');
    await page.mouse.click(10,700);
    await page.clock.runFor(200);
    assert.equal(await card(page,'live-work').isVisible(),false);

    // Clicking bottom speed chip still opens session breakdown (#speed-card)
    await chip(page,'speed').click();
    await card(page,'speed').waitFor();
    await host(page).locator('#speed-card:not([data-animating])').waitFor();
    await host(page).locator('#work-toggle').waitFor();
    await host(page).locator('#work-toggle').click();
    await host(page).locator('#work-panel[data-open="true"]').waitFor();
    await host(page).locator('#work-trace-box:not([hidden])').waitFor();
    await host(page).locator('#work-trace-toggle').waitFor();
    await page.mouse.click(10,700);
    await page.clock.runFor(200);

    // Measure TTFT-mode chip geometry & spacing vs cache/context chips
    const ttftGeom=await host(page).evaluate(()=>{
      const q=s=>document.querySelector('#ag-pulse-status-bar')?.shadowRoot?.querySelector(s);
      const spSvg=q('[data-card="speed"] svg')?.getBoundingClientRect();
      const caSvg=q('[data-card="cache"] svg')?.getBoundingClientRect();
      const spOdo=q('#tps-odo')?.getBoundingClientRect();
      const spDigits=[...q('#tps-odo')?.querySelectorAll('.odo-col')||[]].filter(e=>!e.classList.contains('odo-leaving')).map(e=>e.getBoundingClientRect());
      const spUnit=q('#speed-unit-reel')?.getBoundingClientRect();
      const unitFontWeight=q('#speed-unit-reel')?getComputedStyle(q('#speed-unit-reel')).fontWeight:null;
      const caTxt=q('#cache-rate')?.getBoundingClientRect();
      return {
        spSvg,caSvg,spOdo,lastDigit:spDigits.at(-1)||null,spUnit,unitFontWeight,caTxt,
        svgDeltaY:spSvg&&caSvg?Math.abs((spSvg.top+spSvg.height/2)-(caSvg.top+caSvg.height/2)):null,
        txtDeltaY:spOdo&&caTxt?Math.abs((spOdo.top+spOdo.height/2)-(caTxt.top+caTxt.height/2)):null,
        digitUnitGap:spDigits.length&&spUnit?spUnit.left-spDigits.at(-1).right:null,
      };
    });
    assert.ok(ttftGeom.svgDeltaY!==null&&ttftGeom.svgDeltaY<=1.5,`TTFT clock icon must vertically align with cache icon: delta=${ttftGeom.svgDeltaY}`);
    assert.ok(ttftGeom.txtDeltaY!==null&&ttftGeom.txtDeltaY<=1.5,`TTFT odometer must vertically align with cache text: delta=${ttftGeom.txtDeltaY}`);
    assert.ok(ttftGeom.digitUnitGap!==null&&ttftGeom.digitUnitGap>=-0.5&&ttftGeom.digitUnitGap<=2.5,`TTFT digit-to-unit gap must be tight: gap=${ttftGeom.digitUnitGap}`);
    assert.equal(ttftGeom.unitFontWeight,'500','TTFT unit s must match numeric weight 500');

    // First token arrives -> chip smoothly morphs back to speedometer + tok/s
    metrics={
      ...metrics,
      speed:{
        ...metrics.speed,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(baseAt-605000).toISOString(),activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:new Date(baseAt-605000).toISOString(),waitingRequestKey:null},
        liveActivity:{stage:'generating',startedAt:new Date(baseAt).toISOString(),retryAttempts:0,activeToolCount:0,streamBytes:240},
        liveStream:{stepIndex:10,startedAt:new Date(baseAt-1000).toISOString(),bytes:240,hasFirstToken:true,ttftSeconds:605},
      },
    };
    await page.clock.runFor(3500);
    assert.equal(await chip(page,'speed').getAttribute('data-mode'),'tps');
    assert.equal(await host(page).locator('#speed-unit-reel').getAttribute('data-mode'),'tps');
    const tpsGeom=await host(page).evaluate(()=>{
      const q=s=>document.querySelector('#ag-pulse-status-bar')?.shadowRoot?.querySelector(s);
      const spDigits=[...q('#tps-odo')?.querySelectorAll('.odo-col')||[]].filter(e=>!e.classList.contains('odo-leaving')).map(e=>e.getBoundingClientRect());
      const spUnit=q('#speed-unit-reel')?.getBoundingClientRect();
      return { digitUnitGap:spDigits.length&&spUnit?spUnit.left-spDigits.at(-1).right:null, unitWidth:spUnit?.width??null };
    });
    assert.ok(tpsGeom.digitUnitGap!==null&&tpsGeom.digitUnitGap>=0&&tpsGeom.digitUnitGap<=4.5,`TPS number-to-unit gap must stay compact: gap=${tpsGeom.digitUnitGap}`);

    // Overflowing Live turn activity auto-scrolls to bottom on open and on new trace rows
    metrics={
      ...metrics,
      speed:{
        ...metrics.speed,
        liveTiming:{isRunning:true,activeModelStartedAt:null,activeToolStartedAt:new Date(baseAt-2000).toISOString(),waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveActivity:{stage:'cmd',tool:'run_command',startedAt:new Date(baseAt-2000).toISOString(),turnStartedAt:new Date(baseAt-60000).toISOString(),turnRequests:5,turnToolCount:14,retryAttempts:0,activeToolCount:1,streamBytes:0},
        recentTrace:Array.from({length:14},(_,i)=>({kind:'tool',stage:'cmd',tool:`run_command`,status:i===13?'running':'done',durationSec:i+1,startedAt:i===13?new Date(baseAt-2000).toISOString():undefined})),
      },
    };
    await page.clock.runFor(3500);
    await host(page).locator('#live-anchor-pill').click();
    await card(page,'live-work').waitFor();
    await page.clock.runFor(300);
    const traceScroll1=await host(page).evaluate(()=>{
      const tl=document.querySelector('#ag-pulse-status-bar')?.shadowRoot?.getElementById('lw-trace-list');
      return tl?{top:tl.scrollTop,max:tl.scrollHeight-tl.clientHeight,sh:tl.scrollHeight,ch:tl.clientHeight}:null;
    });
    assert.ok(traceScroll1&&traceScroll1.max>0,'Trace list should overflow with 14 rows');
    assert.ok(traceScroll1.max-traceScroll1.top<=2,`Live turn activity must auto-scroll to bottom on open: top=${traceScroll1.top}, max=${traceScroll1.max}`);
    await page.mouse.click(10,700);
    await page.clock.runFor(200);
  });
  await check('legacy saved session without workingSeconds never divides historical total tokens by new wait seconds',async page=>{
    const baseAt=await page.evaluate(()=>Date.now());
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:80,steps:400,requests:80,measuredRequests:80,
        tps:102.0,outputTps:102.0,latestTps:98.5,
        modelSeconds:202416,toolSeconds:65905,ttftSeconds:4.2,
        counts:{output:3549215,responseOutput:2000000,thinkingOutput:1549215},
        cache:null,context:null,restoredFromHistory:true,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(baseAt-10000).toISOString(),activeToolStartedAt:null,waitingFirstToken:true,firstTokenWaitStartedAt:new Date(baseAt-10000).toISOString(),waitingRequestKey:'req-after:399'},
        liveStream:null,
      },
    };
    await page.clock.runFor(3500);
    await chip(page,'speed').click();
    await card(page,'speed').waitFor();
    const hero=await host(page).locator('#speed-hero-tps').textContent();
    assert.equal(hero,'102.0',`Legacy session without workingSeconds must keep historical Avg 102.0 instead of dividing 3.55M tokens by wait seconds: got ${hero}`);
  });
  await check('live anchor pill detects arbitrary-text CSS shimmer wave element and anchors to exact text end',async page=>{
    const baseAt=await page.evaluate(()=>Date.now());
    await page.evaluate(()=>{
      const p=document.querySelector('.project');
      if(p){
        const d=document.createElement('div');
        d.id='host-shimmer-focus';
        d.style.cssText='width:680px;margin:8px 0;font-size:13px;background-image:linear-gradient(90deg,#888,#ddd,#888);-webkit-background-clip:text;background-clip:text;color:transparent;';
        d.textContent='Opening Lead_Ref Piano Roll and preparing batch writes';
        p.append(d);
      }
    });
    metrics={
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:2,steps:8,requests:1,measuredRequests:1,
        tps:95,outputTps:95,workingTps:40,workingSeconds:12,
        modelSeconds:8,toolSeconds:4,ttftSeconds:2,counts:{output:480},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:null,activeToolStartedAt:new Date(baseAt-3000).toISOString(),waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null},
        liveActivity:{stage:'mcp',tool:'fl_write_piano_roll_notes',startedAt:new Date(baseAt-3000).toISOString(),retryAttempts:0,activeToolCount:1,streamBytes:0},
        liveStream:null,
      },
    };
    await page.clock.runFor(4200);
    await host(page).locator('#live-anchor-pill:not([hidden])').waitFor();
    const pillText=await host(page).locator('#live-anchor-text').textContent();
    assert.match(pillText,/fl_write_piano_roll_notes/);
    assert.equal(pillText.includes('Details'),false);
    const textEnd=await page.evaluate(()=>{
      const el=document.getElementById('host-shimmer-focus');
      const r=document.createRange();r.selectNodeContents(el);
      const rect=r.getBoundingClientRect();
      return {right:rect.right,boxRight:el.getBoundingClientRect().right,y:rect.top+rect.height/2};
    });
    const pillBox=await host(page).locator('#live-anchor-pill').boundingBox();
    assert.ok(pillBox.x>=textEnd.right+4&&pillBox.x<textEnd.boxRight-40,`Pill must sit right next to text end (${textEnd.right}), not full-width box edge (${textEnd.boxRight}): got x=${pillBox.x}`);
    assert.ok(Math.abs((pillBox.y+pillBox.height/2)-textEnd.y)<14,'Pill must vertically align with shimmer text');
    assert.equal(await host(page).locator('#live-anchor-pill').getAttribute('popover'),null,'Anchor pill must not use top-layer popover over native menus');

    // Opening a native host overlay (e.g. model list / quota popup) over the pill region hides it cleanly
    await page.evaluate(({x,y})=>{
      const menu=document.createElement('div');
      menu.id='host-model-menu';
      menu.setAttribute('role','listbox');
      menu.style.cssText=`position:fixed;left:${Math.max(0,x-20)}px;top:${Math.max(0,y-20)}px;width:280px;height:220px;z-index:100;background:#222;`;
      document.body.append(menu);
    },{x:pillBox.x,y:pillBox.y});
    await page.clock.runFor(200);
    assert.equal(await host(page).locator('#live-anchor-pill').isVisible(),false,'Anchor pill must hide beneath/when covered by native host overlays');
    await page.evaluate(()=>document.getElementById('host-model-menu')?.remove());
    await page.clock.runFor(200);
    await host(page).locator('#live-anchor-pill:not([hidden])').waitFor();
  });
  await check('native 2.37.0 Usage popup still injects quota bars and estimates when plan upgrade footer menuitem is present',async page=>{
    await page.evaluate(()=>{
      const portal=document.createElement('div');
      portal.setAttribute('data-base-ui-portal','');
      portal.innerHTML=`
        <div role="menu" id="model-menu" style="position:fixed;left:40px;top:40px;width:280px;height:220px;">
          <div data-testid="model-selector-panel" class="flex flex-col min-h-0">
            <div data-testid="model-selector-header">Model</div>
            <div role="menuitem">Gemini 4 Hydrogen</div>
            <div role="menuitem" data-testid="model-selector-view-usage">View Usage</div>
            <div role="menuitem" data-testid="model-selector-plan-footer">Google AI Ultra Upgrade</div>
          </div>
        </div>
        <div role="menu" id="usage-menu" style="position:fixed;left:340px;top:40px;width:320px;height:300px;">
          <div data-testid="model-quota-panel" class="flex flex-col min-h-0 select-none">
            <div><span>Usage</span><span></span></div>
            <div class="flex flex-col gap-1 min-h-0 overflow-y-auto custom-scrollbar">
              <div role="group">
                <div role="presentation">Gemini Models</div>
                <div class="grid"><span>Weekly limit</span><span><span>63% left</span><div></div></span><span class="col-span-2">Resets in 6d 10h</span></div>
                <div class="grid"><span>5h limit</span><span><span>10% left</span><div></div></span><span class="col-span-2">Resets in 1h 8m</span></div>
              </div>
              <div role="group">
                <div role="presentation">Claude and GPT models</div>
                <div class="grid"><span>Weekly limit</span><span><span>50% left</span><div></div></span><span class="col-span-2">Resets in 1d 2h</span></div>
                <div class="grid"><span>5h limit</span><span><span>100% left</span><div></div></span></div>
              </div>
            </div>
            <div role="separator"></div>
            <div role="menuitem" data-testid="model-quota-plan-footer">Google AI Ultra Upgrade for highest rate limits Upgrade</div>
          </div>
        </div>
      `;
      document.body.append(portal);
    });
    await page.locator('#usage-menu[data-ag-pulse-usage-popup="1"]').waitFor();
    assert.equal(await page.locator('#model-menu[data-ag-pulse-usage-popup="1"]').count(),0,'Model selector menu must never be enhanced');
    assert.equal(await page.locator('#model-menu [data-ag-pulse-quota-ext]').count(),0,'Model selector menu must never receive quota extensions');
    assert.equal(await page.locator('#usage-menu [data-ag-pulse-quota-ext="bar"]').count(),4,'All 4 quota rows including low 10% left must get progress bars');
    assert.equal(await page.locator('#usage-menu [data-ag-pulse-quota-ext="est"]').count(),4,'All 4 quota rows must get estimate badges');
    // Subsequent polling cycle must keep Usage popup extensions intact despite upgrade footer menuitem
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#usage-menu [data-ag-pulse-quota-ext="bar"]').count(),4);
    assert.equal(await page.locator('#usage-menu [data-ag-pulse-quota-ext="est"]').count(),4);
  },{
    realTimers:true,
    initialMetrics:{
      connection:'live',
      groups:[],
      quotaEstimate:{
        groups:[
          {id:'gemini',name:'Gemini',windows:{'5h':{available:true,remaining:0.10,calibrated:true,remainingQuotaUsd:1.2,totalQuotaUsd:12,estimatedRemainingTokens:850000,estimatedTotalTokens:8500000},weekly:{available:true,remaining:0.63,calibrated:true,remainingQuotaUsd:18,totalQuotaUsd:28.5,estimatedRemainingTokens:12000000,estimatedTotalTokens:19000000}}},
          {id:'3p',name:'Claude / GPT',windows:{'5h':{available:true,remaining:1,calibrated:true,remainingQuotaUsd:12,totalQuotaUsd:12,estimatedRemainingTokens:4000000,estimatedTotalTokens:4000000},weekly:{available:true,remaining:0.50,calibrated:true,remainingQuotaUsd:14,totalQuotaUsd:28,estimatedRemainingTokens:5000000,estimatedTotalTokens:10000000}}},
        ],
      },
      speed:{conversationId:conversation,counts:{},cache:null,context:null},
    },
  });
  await check('native Usage popup trusts live DOM percentages on account-switch/reset mismatch and triggers forced sync',async page=>{
    let forcedCount=0;
    const staleQuota={
      groups:[
        {id:'gemini',name:'Gemini',windows:{'5h':{available:true,remaining:0,calibrated:true,remainingQuotaUsd:0,totalQuotaUsd:55.4,estimatedRemainingTokens:0,estimatedTotalTokens:50000000},weekly:{available:true,remaining:0.89,calibrated:true,remainingQuotaUsd:143,totalQuotaUsd:242,estimatedRemainingTokens:366800000,estimatedTotalTokens:412000000}}},
        {id:'3p',name:'Claude / GPT',windows:{'5h':{available:true,remaining:1,calibrated:false},weekly:{available:true,remaining:0.50,calibrated:true,remainingQuotaUsd:11.8,totalQuotaUsd:23.7,estimatedRemainingTokens:24200000,estimatedTotalTokens:48400000}}},
      ],
    };
    const freshQuota={
      groups:[
        {id:'gemini',name:'Gemini',windows:{'5h':{available:true,remaining:0.98,calibrated:true,remainingQuotaUsd:54.3,totalQuotaUsd:55.4,estimatedRemainingTokens:49000000,estimatedTotalTokens:50000000},weekly:{available:true,remaining:0.89,calibrated:true,remainingQuotaUsd:143,totalQuotaUsd:242,estimatedRemainingTokens:366800000,estimatedTotalTokens:412000000}}},
        {id:'3p',name:'Claude / GPT',windows:{'5h':{available:true,remaining:1,calibrated:false},weekly:{available:true,remaining:0,calibrated:true,remainingQuotaUsd:0,totalQuotaUsd:23.7,estimatedRemainingTokens:0,estimatedTotalTokens:48400000}}},
      ],
    };
    let useFresh=false;
    await page.route('**/api/metrics*',async route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.get('force')==='1')forcedCount++;
      await route.fulfill({
        status:200,contentType:'application/json',
        body:JSON.stringify({connection:'live',groups:[],quotaEstimate:useFresh?freshQuota:staleQuota,speed:{conversationId:conversation,counts:{},cache:null,context:null}}),
      });
    });
    await page.evaluate(()=>{
      const portal=document.createElement('div');
      portal.setAttribute('data-base-ui-portal','');
      portal.innerHTML=`
        <div role="menu" id="usage-menu" style="position:fixed;left:40px;top:40px;width:320px;height:300px;">
          <div data-testid="model-quota-panel" class="flex flex-col min-h-0 select-none">
            <div><span>Usage</span><span></span></div>
            <div class="flex flex-col gap-1 min-h-0 overflow-y-auto custom-scrollbar">
              <div role="group">
                <div role="presentation">Gemini Models</div>
                <div class="grid" id="row-gem-week"><span>Weekly limit</span><span><span>89% left</span><div></div></span><span class="col-span-2">Resets in 6d 2h</span></div>
                <div class="grid" id="row-gem-5h"><span>5h limit</span><span><span>98% left</span><div></div></span><span class="col-span-2">Resets in 3h 30m</span></div>
              </div>
              <div role="group">
                <div role="presentation">Claude and GPT models</div>
                <div class="grid" id="row-3p-week"><span>Weekly limit</span><span><span>0% left</span><div></div></span><span class="col-span-2">Resets in 1d 10h</span></div>
                <div class="grid" id="row-3p-5h"><span>5h limit</span><span><span>100% left</span><div></div></span></div>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.append(portal);
    });
    await page.locator('#usage-menu[data-ag-pulse-usage-popup="1"]').waitFor();
    // Gemini 5h shows live 98% green bar instead of stale 0% critical bar/red text/zero USD
    assert.equal(await page.locator('#row-gem-5h').getAttribute('data-ag-pulse-quota-level'),'ok');
    assert.equal(await page.locator('#row-gem-5h .ag-rem-fill').evaluate(e=>e.style.width),'98%');
    assert.equal(await page.locator('#row-gem-5h .ag-est-pending').count(),1);
    assert.equal(await page.locator('#row-gem-5h').textContent().then(s=>s.includes('0 tok')),false);
    // 3p Weekly shows live 0% critical empty bar instead of stale 50% green bar / 24.2M tok
    assert.equal(await page.locator('#row-3p-week').getAttribute('data-ag-pulse-quota-level'),'critical');
    assert.equal(await page.locator('#row-3p-week .ag-rem-fill').evaluate(e=>e.style.width),'0%');
    assert.equal(await page.locator('#row-3p-week .ag-rem-track').getAttribute('data-empty'),'1');
    assert.equal(await page.locator('#row-3p-week .ag-est-pending').count(),1);
    assert.ok(forcedCount>=1,`Expected mismatch to trigger a forced refresh: forcedCount=${forcedCount}`);
    // Once forced backend snapshot arrives with matching fresh estimates, badges calibrate
    useFresh=true;
    await page.locator('#row-gem-5h [data-ag-pulse-quota-ext="est"]').filter({hasText:/\$54\.3/}).waitFor({timeout:6000});
    assert.match(await page.locator('#row-gem-5h [data-ag-pulse-quota-ext="est"]').textContent(),/\$54\.3.*49M tok/);
    assert.match(await page.locator('#row-3p-week [data-ag-pulse-quota-ext="est"]').textContent(),/\$0.*0 tok/);
  },{
    realTimers:true,
    initialMetrics:{
      connection:'live',groups:[],
      quotaEstimate:{
        groups:[
          {id:'gemini',name:'Gemini',windows:{'5h':{available:true,remaining:0,calibrated:true,remainingQuotaUsd:0,totalQuotaUsd:55.4,estimatedRemainingTokens:0,estimatedTotalTokens:50000000},weekly:{available:true,remaining:0.89,calibrated:true,remainingQuotaUsd:143,totalQuotaUsd:242,estimatedRemainingTokens:366800000,estimatedTotalTokens:412000000}}},
          {id:'3p',name:'Claude / GPT',windows:{'5h':{available:true,remaining:1,calibrated:false},weekly:{available:true,remaining:0.50,calibrated:true,remainingQuotaUsd:11.8,totalQuotaUsd:23.7,estimatedRemainingTokens:24200000,estimatedTotalTokens:48400000}}},
        ],
      },
      speed:{conversationId:conversation,counts:{},cache:null,context:null},
    },
  });
  await check('exhausted weekly keeps disabled 5h card styled and truncated hour reset does not thrash',async page=>{
    let forcedCalls=0;
    const now=Date.now();
    const quotaEstimate={
      groups:[
        {id:'gemini',name:'Gemini',windows:{
          '5h':{available:true,remaining:0.94,calibrated:true,resetAt:new Date(now+2*3600000+45*60000).toISOString(),remainingQuotaUsd:636.6,totalQuotaUsd:678.8,estimatedRemainingTokens:1098000000,estimatedTotalTokens:1171000000},
          weekly:{available:true,remaining:0.87,calibrated:true,resetAt:new Date(now+6*86400000+1*3600000+45*60000).toISOString(),remainingQuotaUsd:1103.6,totalQuotaUsd:1268.4,estimatedRemainingTokens:2814000000,estimatedTotalTokens:3234000000},
        }},
        {id:'3p',name:'Claude / GPT',windows:{
          '5h':{available:true,disabled:true,blockedByWeekly:true,remaining:1,calibrated:false,resetAt:null},
          weekly:{available:true,remaining:0,calibrated:true,resetAt:new Date(now+34*3600000+40*60000).toISOString(),remainingQuotaUsd:0,totalQuotaUsd:null,estimatedRemainingTokens:0,estimatedTotalTokens:null},
        }},
      ],
    };
    await page.route('**/api/metrics**',route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.get('force')==='1')forcedCalls++;
      return route.fulfill({contentType:'application/json',body:JSON.stringify({connection:'live',groups:[],quotaEstimate,speed:{conversationId:conversation,counts:{},cache:null,context:null}})});
    });
    await page.evaluate(()=>{
      const portal=document.createElement('div');
      portal.setAttribute('data-base-ui-portal','');
      portal.innerHTML=`
        <div role="menu" id="usage-menu" style="position:fixed;left:40px;top:40px;width:320px;height:300px;">
          <div data-testid="model-quota-panel" class="flex flex-col min-h-0 select-none">
            <div><span>Usage</span><span></span></div>
            <div class="flex flex-col gap-1 min-h-0 overflow-y-auto custom-scrollbar">
              <div role="group">
                <div role="presentation">Gemini Models</div>
                <div class="grid" id="row-gem-week"><span>Weekly limit</span><span><span>87% left</span><div></div></span><span class="col-span-2">Resets in 6d 1h</span></div>
                <div class="grid" id="row-gem-5h"><span>5h limit</span><span><span>94% left</span><div></div></span><span class="col-span-2">Resets in 2h 45m</span></div>
              </div>
              <div role="group">
                <div role="presentation">Claude and GPT models</div>
                <div class="grid" id="row-3p-week"><span>Weekly limit</span><span><span>0% left</span><div></div></span><span class="col-span-2">Resets in 1d 10h</span></div>
                <div class="grid" id="row-3p-5h"><span>5h limit</span><span><span>100% left</span><div></div></span></div>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.append(portal);
    });
    await page.locator('#usage-menu[data-ag-pulse-usage-popup="1"]').waitFor();
    // 5h disabled by weekly stays cleanly styled as a card rather than dropping out of grid
    assert.equal(await page.locator('#row-3p-5h').getAttribute('data-ag-pulse-has-est'),'1');
    assert.equal(await page.locator('#row-3p-5h').getAttribute('data-ag-pulse-quota-level'),'disabled');
    assert.equal(await page.locator('#row-3p-5h .ag-rem-fill').getAttribute('data-level'),'disabled');
    assert.equal(await page.locator('#row-3p-5h [data-ag-pulse-quota-ext="est"]').textContent(),'Weekly limit hit');
    // Gemini Weekly truncated "6d 1h" within 45m must not flip to Pending or loop forced refreshes
    assert.match(await page.locator('#row-gem-week [data-ag-pulse-quota-ext="est"]').textContent(),/\$1104/);
    await page.waitForTimeout(3000);
    assert.ok(forcedCalls<=1,`Expected only initial open force refresh, got forcedCalls=${forcedCalls}`);
    // CharacterData updates inside popup still re-sync live percentages cleanly
    await page.evaluate(()=>{
      const span=document.querySelector('#row-gem-5h > :nth-child(2) > span:first-child');
      if(span?.firstChild)span.firstChild.nodeValue='80% left';
    });
    await page.waitForFunction(()=>document.querySelector('#row-gem-5h .ag-rem-fill')?.style.width==='80%');

    // Recalibrate button in popup footer opens inline confirmation, cancels cleanly, and confirms without closing popup
    let recalCalls=0;
    await page.route('**/api/quota**',async route=>{
      recalCalls++;
      const nowIso=new Date().toISOString();
      quotaEstimate.groups[0].windows['5h']={available:true,remaining:0.80,calibrated:false,recalibratedAt:nowIso,resetAt:quotaEstimate.groups[0].windows['5h'].resetAt};
      quotaEstimate.groups[0].windows.weekly={available:true,remaining:0.87,calibrated:false,recalibratedAt:nowIso,resetAt:quotaEstimate.groups[0].windows.weekly.resetAt};
      return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,recalibratedAt:nowIso})});
    });
    await page.locator('[data-ag-pulse-recal="trigger"]').click();
    assert.equal(await page.locator('#usage-menu').isVisible(),true,'Clicking Recalibrate must keep native Usage popup open');
    assert.equal(await page.locator('[data-ag-pulse-recal="confirm"]').isVisible(),true);
    await page.locator('[data-ag-pulse-recal="cancel"]').click();
    assert.equal(recalCalls,0,'Canceling recalibration must not invoke endpoint');
    assert.equal(await page.locator('[data-ag-pulse-recal="trigger"]').isVisible(),true);
    await page.locator('[data-ag-pulse-recal="trigger"]').click();
    await page.locator('[data-ag-pulse-recal="confirm"]').click();
    await page.waitForFunction(()=>document.querySelector('#row-gem-5h .ag-est-pending')?.textContent?.includes('Reset'));
    assert.equal(recalCalls,1,'Confirming recalibration invokes /api/quota once');
    assert.match(await page.locator('#row-gem-week .ag-est-pending').textContent(),/Reset/);
  },{realTimers:true});
  await check('Working anchor pill tracks scrolling and layout shifts via compositor translate3d without lag',async page=>{
    const nowIso=new Date().toISOString();
    await page.route('**/api/metrics**',route=>route.fulfill({
      contentType:'application/json',
      body:JSON.stringify({
        connection:'live',
        groups:[],
        speed:{
          conversationId:conversation,
          model:'Gemini 4 Carbon',
          counts:{output:120,responseOutput:100,thinkingOutput:20},
          liveTiming:{isRunning:true,activeModelStartedAt:nowIso,liveWorkingSince:nowIso},
          liveActivity:{stage:'thinking',startedAt:nowIso,turnStartedAt:nowIso,turnRequests:1,turnToolCount:0},
          cache:null,
          context:null,
        },
      }),
    }));
    await page.evaluate(()=>{
      const chat=document.createElement('div');
      chat.id='chat-scroll-pane';
      chat.style.cssText='max-width:790px;margin:0 auto 12px;height:220px;overflow-y:auto;position:relative;';
      chat.innerHTML='<div style="height:260px"></div><div id="host-working-row" style="height:24px"><span id="host-working-label" class="shimmer-text">Working...</span></div><div style="height:260px"></div>';
      const comp=document.querySelector('.rounded-composer');
      const wrap=document.createElement('div');
      wrap.setAttribute('data-testid','conversation-view');
      wrap.setAttribute('data-cascade-id','11111111-1111-1111-1111-111111111111');
      comp.parentElement.insertBefore(wrap,comp);
      wrap.append(chat,comp);
      chat.scrollTop=160;
    });
    await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
    const pill=host(page).locator('#live-anchor-pill');
    await pill.waitFor({state:'visible',timeout:4000});
    const initial=await page.evaluate(()=>{
      const p=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('live-anchor-pill');
      const w=document.getElementById('host-working-label');
      return {tx:p.style.transform,pr:p.getBoundingClientRect(),wr:w.getBoundingClientRect()};
    });
    assert.match(initial.tx,/^translate3d\(/,'Anchor pill must position via compositor translate3d');
    assert.ok(Math.abs(initial.pr.left-(initial.wr.right+8))<=2,'Anchor pill sits 8px to the right of Working text');
    // Scroll chat pane by 60px -> pill must track by -60px on the immediate scroll/rAF pass without waiting for 500ms timer
    const afterScroll=await page.evaluate(async()=>{
      const chat=document.getElementById('chat-scroll-pane');
      chat.scrollTop=220;
      chat.dispatchEvent(new Event('scroll',{bubbles:false}));
      await new Promise(r=>requestAnimationFrame(()=>r()));
      const p=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('live-anchor-pill');
      const w=document.getElementById('host-working-label');
      return {pr:p.getBoundingClientRect(),wr:w.getBoundingClientRect()};
    });
    assert.ok(Math.abs((initial.pr.top-afterScroll.pr.top)-60)<=2,`Expected ~60px delta, got ${initial.pr.top-afterScroll.pr.top}`);
    assert.ok(Math.abs(afterScroll.pr.top+(afterScroll.pr.height/2)-(afterScroll.wr.top+afterScroll.wr.height/2))<=2,'Pill stays vertically centered on Working text after scroll');
  },{realTimers:true});
  await check('TPS card displays internal model ID, switches per-model TPS breakdown, and Context window hides model name',async page=>{
    await chip(page,'context').click();
    assert.equal(await host(page).locator('#context-model').count(),0,'Context window heading must not show model name');
    await chip(page,'speed').click();
    await host(page).locator('#speed-model-id').filter({hasText:'gemini-4-neon-r'}).waitFor();
    assert.equal(await host(page).locator('#speed-model-name').textContent(),'Gemini 4 Neon (XHigh)');
    assert.equal(await host(page).locator('#speed-hero-tps').textContent(),'42.5');
    assert.equal(await host(page).locator('#ttft').textContent(),'3.20s');
    assert.equal(await host(page).locator('#speed-models').isVisible(),true);
    const rows=host(page).locator('.speed-model-row');
    assert.equal(await rows.count(),3);
    // Click second model (Claude Opus 5.5) -> hero, TTFT, Last/Avg, and internal ID update while Model/Tool time stay session totals
    await rows.nth(1).click();
    assert.equal(await host(page).locator('#speed-model-id').textContent(),'claude-opus-5-5-high');
    assert.equal(await host(page).locator('#speed-hero-tps').textContent(),'68.0');
    assert.equal(await host(page).locator('#ttft').textContent(),'1.40s');
    assert.equal(await host(page).locator('#model-time').textContent(),'24.00s');
    await page.locator('#ag-pulse-status-bar').evaluate(el=>{const c=el.shadowRoot.getElementById('speed-card');c.scrollIntoView?.();});
    await mkdir(join(repo,'.data'),{recursive:true});
    await host(page).locator('#speed-card').screenshot({path:join(repo,'.data','speed-models-preview.png')});
  },{
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:6,steps:18,requests:12,measuredRequests:12,
        model:'Gemini 4 Neon (XHigh)',modelId:'gemini-4-neon-r',activeModelKey:'Gemini 4 Neon (XHigh)|gemini-4-neon-r',
        tps:42.5,outputTps:42.5,workingTps:42.5,latestWorkingTps:45.0,workingSeconds:40,activeModelWorkingSeconds:16,activeModelOutputTokens:680,
        workingHistory:[{tps:40,duration:8},{tps:45,duration:8}],
        modelSeconds:24,toolSeconds:8,ttftSeconds:3.2,latestTtftSeconds:3.1,
        counts:{output:1800,responseOutput:1200,thinkingOutput:600},cache:null,
        context:{usedTokens:120000,maxTokens:512000,usedFraction:0.234,remainingFraction:0.766,model:'Gemini 4 Neon (XHigh)'},
        modelTps:[
          {key:'Gemini 4 Neon (XHigh)|gemini-4-neon-r',model:'Gemini 4 Neon (XHigh)',modelId:'gemini-4-neon-r',active:true,requests:5,measuredRequests:5,outputTokens:680,workingSeconds:16,workingTps:42.5,latestWorkingTps:45,workingHistory:[{tps:40,duration:8},{tps:45,duration:8}],ttftSeconds:3.2,latestTtftSeconds:3.1,latestRateStatus:'ok'},
          {key:'Claude Opus 5.5 (High)|claude-opus-5-5-high',model:'Claude Opus 5.5 (High)',modelId:'claude-opus-5-5-high',active:false,requests:4,measuredRequests:4,outputTokens:680,workingSeconds:10,workingTps:68,latestWorkingTps:71,workingHistory:[{tps:65,duration:5},{tps:71,duration:5}],ttftSeconds:1.4,latestTtftSeconds:1.3,latestRateStatus:'ok'},
          {key:'Gemini 4 Carbon (Medium)|gemini-4-carbon',model:'Gemini 4 Carbon (Medium)',modelId:'gemini-4-carbon',active:false,requests:3,measuredRequests:3,outputTokens:440,workingSeconds:14,workingTps:31.4,latestWorkingTps:33,workingHistory:[{tps:30,duration:7},{tps:33,duration:7}],ttftSeconds:2.1,latestTtftSeconds:2.0,latestRateStatus:'ok'},
        ],
        liveTiming:{isRunning:false},liveStream:null,
      },
    },
  });
  await check('first turn actively streaming thinking shows live TPS on chip instead of dash',async page=>{
    await page.clock.runFor(1500);
    const chipTxt=await host(page).locator('#tps').textContent();
    assert.ok(parseFloat(chipTxt)>20,`First-turn streaming thinking must display live TPS instead of dash: got ${chipTxt}`);
    await chip(page,'speed').click();
    await card(page,'speed').waitFor();
    const heroTxt=await host(page).locator('#speed-hero-tps').textContent();
    assert.ok(parseFloat(heroTxt)>20,`Hero TPS must display live TPS on first turn: got ${heroTxt}`);
  },{
    initialMetrics:{
      connection:'live',groups:[],
      speed:{
        conversationId:conversation,rounds:1,steps:2,requests:0,measuredRequests:0,
        tps:null,outputTps:null,latestOutputTps:null,workingTps:null,latestWorkingTps:null,
        workingSeconds:0,modelSeconds:0,toolSeconds:0,ttftSeconds:null,latestTtftSeconds:null,
        counts:{output:0,responseOutput:0,thinkingOutput:0},cache:null,context:null,
        liveTiming:{isRunning:true,activeModelStartedAt:new Date(Date.now()-12000).toISOString(),activeToolStartedAt:null,waitingFirstToken:false,firstTokenWaitStartedAt:null,waitingRequestKey:null,liveWorkingSince:new Date(Date.now()-10000).toISOString()},
        liveActivity:{stage:'thinking',startedAt:new Date(Date.now()-10000).toISOString(),waitSince:null,retryAttempts:0,activeToolCount:0,streamBytes:3700},
        liveStream:{stepIndex:1,startedAt:new Date(Date.now()-10000).toISOString(),bytes:3700,hasFirstToken:true,firstTokenSeconds:2},
      },
    },
  });
  await check('detachment with native browser timers has no popover exception',async page=>{
    // Same reproducer that failed on PR c8a26a4, without a mocked clock.
    await chip(page,'speed').hover();await page.evaluate(()=>document.querySelector('.rounded-composer').remove());
    await page.waitForTimeout(350);assert.equal(await host(page).count(),0);
  },{realTimers:true});
  console.log(JSON.stringify({cases:results,pageErrors:errors},null,2));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
