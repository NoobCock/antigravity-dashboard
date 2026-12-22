// Synthetic fixtures only: no test values are written to the user's ledger.
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const repo=join(dirname(fileURLToPath(import.meta.url)),'..'),files=['compat/i18n.cjs','compat/theme.cjs','compat/inline-widget.cjs','compat/usage-ui.cjs'];
const ide=process.argv.includes('--ide');
const sources=await Promise.all(files.map(f=>readFile(join(repo,f),'utf8')));
const extract=s=>s.slice(s.indexOf('module.exports = ')+17).trim().replace(/;$/,'');
const surface=ide?await readFile(join(repo,'ide/surface.cjs'),'utf8'):null;
const models=['Gemini 3.8 Flash','Gemini 3.8 Pro','Claude Sonnet','Claude Opus','GPT 5.4'];
const rawModels=[...models,'Gemini 3.8 Flash High','Gemini 3.8 Flash Low'];
const projKeys=['a1b2c3d4e5f60001','a1b2c3d4e5f60002','__unassigned__'];
const days=Array.from({length:120},(_,i)=>{const d=new Date('2026-06-14T00:00:00Z');d.setUTCDate(d.getUTCDate()+i);const date=d.toISOString().slice(0,10);const ms=Object.fromEntries(rawModels.map((m,j)=>{const n=(i*17+j*3)%11*1200;return [m,{uncached:n,cacheRead:n*2,cacheWrite:0,output:n,total:n*4,requests:n?1:0,costUsd:Number((n*0.00001).toFixed(4))}];}));const pKey=projKeys[i%2];const pSum=Object.values(ms).reduce((a,r)=>({uncached:a.uncached+r.uncached,cacheRead:a.cacheRead+r.cacheRead,cacheWrite:0,output:a.output+r.output,total:a.total+r.total,requests:a.requests+r.requests,costUsd:Number((a.costUsd+r.costUsd).toFixed(4))}),{uncached:0,cacheRead:0,cacheWrite:0,output:0,total:0,requests:0,costUsd:0});return {date,models:ms,projects:{[pKey]:{...pSum,models:ms}}};});
days.unshift({date:'2024-11-01',models:{[models[0]]:{uncached:100,cacheRead:0,cacheWrite:0,output:20,total:120,requests:1,costUsd:0.001}},projects:{[projKeys[2]]:{uncached:100,cacheRead:0,cacheWrite:0,output:20,total:120,requests:1,costUsd:0.001,models:{[models[0]]:{uncached:100,cacheRead:0,cacheWrite:0,output:20,total:120,requests:1,costUsd:0.001}}}}});
const projects=[
 {key:projKeys[0],name:'antigravity-dashboard',conversations:14,requests:260,total:3400000,uncached:850000,cacheRead:1700000,cacheWrite:0,output:850000,costUsd:42.5,todayTokens:25000,todayCostUsd:0.4,weekTokens:220000,weekCostUsd:3.1,monthTokens:400000,monthCostUsd:5.8,firstDate:'2026-06-14',lastDate:'2026-10-11',models:{[models[0]]:{total:2000000,requests:150,uncached:500000,cacheRead:1000000,cacheWrite:0,output:500000,costUsd:24.0},[models[2]]:{total:1400000,requests:110,uncached:350000,cacheRead:700000,cacheWrite:0,output:350000,costUsd:18.5}}},
 {key:projKeys[1],name:'compiler-lab',conversations:7,requests:239,total:2599880,uncached:649970,cacheRead:1299940,cacheWrite:0,output:649970,costUsd:31.2,todayTokens:20000,todayCostUsd:0.3,weekTokens:180000,weekCostUsd:2.2,monthTokens:300000,monthCostUsd:4.1,firstDate:'2026-06-15',lastDate:'2026-10-10',models:{[models[1]]:{total:1600000,requests:140,uncached:400000,cacheRead:800000,cacheWrite:0,output:400000,costUsd:20.0},[models[4]]:{total:999880,requests:99,uncached:249970,cacheRead:499940,cacheWrite:0,output:249970,costUsd:11.2}}},
 {key:projKeys[2],name:null,unassigned:true,conversations:1,requests:1,total:120,uncached:100,cacheRead:0,cacheWrite:0,output:20,costUsd:0.001,todayTokens:0,todayCostUsd:0,weekTokens:0,weekCostUsd:0,monthTokens:0,monthCostUsd:0,firstDate:'2024-11-01',lastDate:'2024-11-01',models:{[models[0]]:{total:120,requests:1,uncached:100,cacheRead:0,cacheWrite:0,output:20,costUsd:0.001}}},
];
const fixture={accountKey:'fixture',today:'2026-10-11',timeZone:'Asia/Shanghai',models:rawModels,days,projects,todayTokens:45000,weekTokens:400000,monthTokens:700000,totalTokens:6000000,todayCostUsd:0.7,weekCostUsd:5.3,monthCostUsd:9.9,totalCostUsd:73.701,requests:500,firstDate:days[0].date,syncing:false,unknownRequests:0,partialRequests:0,unreadableFiles:0,quotaEstimate:{groups:[{id:'gemini',name:'Gemini Models',activeModel:'Gemini 3.8 Flash',recentBasis:'weekly-reset',recentSinceAt:'2026-10-08T00:00:00Z',recentRequests:42,recentTokens:3400000,recentCostUsd:12.5,recentQuotaUsd:12.5,recentCacheHitRate:0.9,recentShares:{uncached:0.08,cacheRead:0.9,cacheWrite:0,output:0.02},recentBlendedCostPer1M:0.21,recentQuotaBlendedCostPer1M:0.21,windows:{'5h':{available:true,calibrated:true,calibrationSource:'current-window',confidence:'high',remaining:0.8,usedFraction:0.2,windowStartAt:'2026-10-11T03:00:00Z',resetAt:'2026-10-11T08:00:00Z',usedCostUsd:10,usedQuotaUsd:10,usedTokens:500000,windowRequests:12,totalQuotaUsd:50,remainingQuotaUsd:40,blendedCostPer1M:0.2,quotaBlendedCostPer1M:0.2,cacheHitRate:0.9,shares:{uncached:0.08,cacheRead:0.9,cacheWrite:0,output:0.02},estimatedRemainingTokens:200000000,estimatedTotalTokens:250000000,breakdown:{uncached:16000000,cacheRead:180000000,cacheWrite:0,output:4000000},delta:{available:true,confidence:'high',sinceAt:'2026-10-11T04:00:00Z',deltaFraction:0.1,deltaCostUsd:4.5,deltaQuotaUsd:4.5,deltaTokens:220000,deltaRequests:6,totalQuotaUsd:45,remainingQuotaUsd:36,blendedCostPer1M:0.2,quotaBlendedCostPer1M:0.2,cacheHitRate:0.9,estimatedRemainingTokens:180000000,estimatedTotalTokens:225000000,breakdown:{uncached:14400000,cacheRead:162000000,cacheWrite:0,output:3600000}}},weekly:{available:true,calibrated:true,calibrationSource:'current-window',confidence:'high',remaining:0.75,usedFraction:0.25,windowStartAt:'2026-10-08T00:00:00Z',resetAt:'2026-10-15T00:00:00Z',usedCostUsd:50,usedQuotaUsd:50,usedTokens:2500000,windowRequests:42,totalQuotaUsd:200,remainingQuotaUsd:150,blendedCostPer1M:0.2,quotaBlendedCostPer1M:0.2,cacheHitRate:0.9,shares:{uncached:0.08,cacheRead:0.9,cacheWrite:0,output:0.02},estimatedRemainingTokens:750000000,estimatedTotalTokens:1000000000,breakdown:{uncached:60000000,cacheRead:675000000,cacheWrite:0,output:15000000},delta:{available:true,confidence:'high',sinceAt:'2026-10-09T00:00:00Z',deltaFraction:0.15,deltaCostUsd:27,deltaQuotaUsd:27,deltaTokens:1350000,deltaRequests:24,totalQuotaUsd:180,remainingQuotaUsd:135,blendedCostPer1M:0.2,quotaBlendedCostPer1M:0.2,cacheHitRate:0.9,estimatedRemainingTokens:675000000,estimatedTotalTokens:900000000,breakdown:{uncached:54000000,cacheRead:607500000,cacheWrite:0,output:13500000}}}},models:[{model:'Gemini 3.8 Flash',active:true,quotaWeight:1,pricing:{input:0.75,output:3.75,cacheRead:0.075,cacheWrite:0,quotaWeight:1,exact:true,source:'builtin',hasOverride:false},recentTokens:2000000,recentRequests:30,recentCostUsd:8,cacheHitRate:0.9,shares:{uncached:0.08,cacheRead:0.9,cacheWrite:0,output:0.02},blendedCostPer1M:0.2025,quotaBlendedCostPer1M:0.2025,remaining5hTokens:197530864,remainingWeeklyTokens:740740741},{model:'Gemini 4 Neon',active:false,quotaWeight:0.5,pricing:{input:3.0,output:15.0,cacheRead:0.15,cacheWrite:0,quotaWeight:0.5,exact:true,source:'builtin',hasOverride:false},recentTokens:1400000,recentRequests:12,recentCostUsd:4.5,cacheHitRate:0.9,shares:{uncached:0.08,cacheRead:0.9,cacheWrite:0,output:0.02},blendedCostPer1M:0.675,quotaBlendedCostPer1M:0.3375,remaining5hTokens:118518519,remainingWeeklyTokens:444444444}]}],pricingMeta:{liveFetchedAt:null,liveModelCount:0,overrideCount:0}}};
const html=`<!doctype html><html><head><meta charset="utf-8">${ide?`<meta http-equiv="Content-Security-Policy" content="script-src 'unsafe-inline'; style-src 'unsafe-inline'; require-trusted-types-for 'script'; trusted-types 'none'">`:''}<style>body{margin:0;background:#17181a;color:#ddd;font:13px 'Segoe UI';padding:50px}.rounded-composer{max-width:900px;margin:300px auto 0;background:#27282a;padding:12px;border-radius:18px}.editor{height:45px}.actions{display:flex;align-items:center;gap:5px}.left{display:flex;flex:1;min-width:0}.right{display:flex;gap:5px}button{background:transparent;border:0;color:inherit;height:28px}</style></head><body>${ide?'<div class="antigravity-agent-side-panel"><div id="conversation" role="region"><div data-testid="conversation-view" data-cascade-id="11111111-1111-1111-1111-111111111111"></div>':''}<div class="rounded-composer" ${ide?'id="antigravity.agentSidePanelInputBox"':''}><div class="editor" contenteditable="true" role="combobox" aria-label="Message input"></div><div class="actions"><div class="left"><button aria-label="Add context">＋</button><button data-testid="model-selector-trigger">Gemini 3.8 Flash</button></div><div class="right"><button aria-label="Record voice memo">♩</button><button aria-label="Send message">➜</button></div></div></div>${ide?'</div></div>':''}<script>
history.replaceState({},'', '/c/11111111-1111-1111-1111-111111111111');window.testData=${JSON.stringify(fixture)};window.testPrefs={language:'zh-CN',languageGuideDismissed:true,revision:1};window.recalCalls=0;
window.agPulseHost={getMetrics:async()=>({connection:'live',usage:testData,quotaEstimate:testData.quotaEstimate,preferences:testPrefs,groups:[],speed:null}),getPreferences:async()=>testPrefs,setPreferences:async x=>{if(window.failGuideSave&&x.usageGuideDismissed)throw Error('Fixture save failure');return testPrefs={...testPrefs,...x,revision:testPrefs.revision+1};},recalibrateQuota:async()=>{window.recalCalls++;const ts='2026-10-11T06:30:00Z';const g=testData.quotaEstimate.groups[0];g.windows['5h']={...g.windows['5h'],calibrated:false,recalibratedAt:ts,baselineUsedFraction:0.2,totalQuotaUsd:null,remainingQuotaUsd:null,estimatedRemainingTokens:null};g.windows.weekly={...g.windows.weekly,calibrated:false,recalibratedAt:ts,baselineUsedFraction:0.25,totalQuotaUsd:null,remainingQuotaUsd:null,estimatedRemainingTokens:null};return {ok:true,recalibratedAt:ts};}};
${ide?`window.__agPulseSurface=(${extract(surface)})();`:''}window.__agPulseI18nFactory=(${extract(sources[0])});window.__agPulseThemeFactory=(${extract(sources[1])});window.__agPulseUsageFactory=(${extract(sources[3])});(${extract(sources[2])})();
</script></body></html>`;
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html;charset=utf-8');res.end(html);});server.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright'),browser=await chromium.launch(process.platform==='win32'&&!process.env.CI?{channel:'msedge',headless:true}:{headless:true});
const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
const screenshot=page.screenshot.bind(page);page.screenshot=options=>screenshot({...options,path:ide?options.path.replace('fixture-','ide-fixture-'):options.path});
await mkdir(join(repo,'.data/usage'),{recursive:true});
try{
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 // Navigation can briefly leave no discoverable composer while usage is
 // closed. Its restored entry must still own a functional, localized dialog.
 await page.locator('#usage-dashboard').waitFor({state:'attached'});
 await page.evaluate(()=>document.querySelector('.rounded-composer').style.display='none');
 await page.locator('#ag-pulse-status-bar').waitFor({state:'detached'});
 await page.evaluate(()=>document.querySelector('.rounded-composer').style.display='');
 await page.locator('[data-card=cache]').waitFor({state:'visible'});
 assert.equal(await page.locator('#usage-dashboard').count(),1,'Restored composer must recreate the usage controller');
 for(const [choice,label,title] of [['en','View token usage','Token usage'],['zh','查看用量统计','用量统计']]){
  await page.locator('[data-card=context]').click();await page.locator(`#card-language-${choice}`).click();
  await page.waitForFunction(label=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-open-label').textContent===label,label);
  await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();
  assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);
  assert.equal(await page.locator('#title').textContent(),title);
  await page.locator('#usage-dashboard #close').click();
 }
 await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);
 assert.equal(await page.locator('.usage-summary>div').count(),2,'Desktop and IDE share the two-column usage entry');
 assert.deepEqual(await page.locator('.usage-unit').allTextContents(),['Token','Token']);
 assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),true);assert.equal(await page.locator('#title').textContent(),'用量统计');
 assert.ok((await page.locator('#subtitle').textContent()).includes(ide?'Antigravity IDE':'Antigravity'));
 assert.equal(await page.locator('#usage-intro').isVisible(),true,'First use explains local data before acknowledgment');
 assert.ok((await page.locator('#usage-intro-history').textContent()).includes('本地历史对话'));
 await page.locator('#locale').click();await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('usage-intro-title').textContent==='About your token usage');
 await page.screenshot({path:join(repo,'.data/usage/fixture-intro-en.png')});
 await page.locator('#locale').click();await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('usage-intro-title').textContent==='先了解你的用量统计');
 await page.screenshot({path:join(repo,'.data/usage/fixture-intro-zh.png')});
 await page.locator('#usage-dashboard #close').click();await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();assert.equal(await page.locator('#usage-intro').isVisible(),true,'Closing without acknowledgment keeps the introduction');
 await page.evaluate(()=>window.failGuideSave=true);await page.locator('#usage-intro-done').click();await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('usage-intro-error').textContent.length>0);
 assert.equal(await page.locator('#usage-intro').isVisible(),true);assert.notEqual(await page.evaluate(()=>testPrefs.usageGuideDismissed),true);
 await page.evaluate(()=>window.failGuideSave=false);await page.locator('#usage-intro-done').click();await page.waitForFunction(()=>testPrefs.usageGuideDismissed===true);assert.equal(await page.locator('#usage-intro').isVisible(),false);
 await page.evaluate(`window.__agPulseDispose();(${extract(sources[2])})();`);await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();assert.equal(await page.locator('#usage-intro').isVisible(),false,'A fresh renderer restores onboarding completion');
 // Pointer dismissal restores the chip's focus without pinning its hover
 // card. Keyboard dismissal must still return an operable keyboard focus.
 await page.locator('#usage-dashboard #close').click();await page.mouse.move(80,80);await page.waitForTimeout(450);
 assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),true,'Pointer modal close must not reopen/pin the card');
 await page.locator('[data-card=cache]').hover();await page.waitForTimeout(350);assert.equal(await page.locator('#cache-mini').evaluate(n=>n.hidden),false);assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),true);
 await page.mouse.move(80,80);await page.waitForTimeout(450);assert.equal(await page.locator('#cache-mini').evaluate(n=>n.hidden),true,'Hover mini preview must auto-dismiss after returning from usage');
 const cacheCardOv=await page.evaluate(()=>{const sr=document.getElementById('ag-pulse-status-bar').shadowRoot;sr.querySelector('[data-card=cache]').click();const n=sr.getElementById('cache-card');return {hidden:n.hidden,animating:n.dataset.animating,ovY:getComputedStyle(n).overflowY,ovX:getComputedStyle(n).overflowX};});
 assert.equal(cacheCardOv.ovY,'hidden','Token usage popup must not flash a vertical scrollbar during expand');
 assert.equal(cacheCardOv.ovX,'hidden','Token usage popup must not flash a horizontal scrollbar during expand');
 assert.equal(cacheCardOv.hidden,false);await page.mouse.click(80,80);await page.waitForTimeout(150);assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),true,'Outside click dismisses the pinned card');
 await page.keyboard.press('Tab');await page.locator('[data-card=cache]').focus();
 assert.equal(await page.locator('[data-card=cache]').evaluate(n=>n.matches(':focus-visible')),true);
 assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),false,'Keyboard focus opens the card');
 await page.locator('#open-usage').focus();await page.keyboard.press('Enter');await page.keyboard.press('Escape');await page.waitForTimeout(450);
 assert.equal(await page.locator('[data-card=cache]').evaluate(n=>n.getRootNode().activeElement===n&&n.matches(':focus-visible')),true,'Escape restores keyboard focus');
 assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),false,'Keyboard-returned card remains operable');
 await page.locator('.editor').click();await page.waitForTimeout(450);assert.equal(await page.locator('#cache-card').evaluate(n=>n.hidden),true,'Leaving keyboard focus dismisses the card');
 await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();
 // The dashboard is account-level: underlying composer visibility or a
 // temporary missing snapshot must not close it or retain stale account data.
 await page.evaluate(()=>{document.getElementById('ag-pulse-status-bar').dataset.layout='blocked';document.querySelector('.editor').style.visibility='hidden';});await page.waitForTimeout(1200);
 assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open&&getComputedStyle(n).visibility==='visible'),true);
 await page.evaluate(()=>document.querySelector('.rounded-composer').style.display='none');await page.waitForTimeout(1200);
 assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open&&n.matches(':modal')&&n.getBoundingClientRect().height>100),true,'Hidden composer ancestors must not hide account usage');
 await page.evaluate(()=>document.querySelector('.rounded-composer').style.display='');
 await page.evaluate(()=>{document.querySelector('.editor').style.visibility='';document.getElementById('ag-pulse-status-bar').dataset.layout='ready';const original=agPulseHost.getMetrics;window.restoreUsageMetrics=original;agPulseHost.getMetrics=async input=>({...await original(input),usage:null});});
 await page.waitForFunction(()=>!document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('usage-waiting').hidden);
 assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);assert.equal(await page.locator('#overview').isVisible(),false);assert.equal(await page.locator('#totals .value').first().textContent(),'—');
 await page.evaluate(()=>{agPulseHost.getMetrics=restoreUsageMetrics;});await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('usage-waiting').hidden);
 assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);
 // A replaced composer must preserve the same account usage dialog and its
 // top-layer membership; closing it must restore the strip to the new input.
 await page.evaluate(()=>{const old=document.querySelector('.rounded-composer'),replacement=old.cloneNode(true);replacement.querySelector('#ag-pulse-status-bar')?.remove();window.savedUsageDialog=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard');old.replaceWith(replacement);});
 await page.waitForFunction(()=>savedUsageDialog.isConnected&&savedUsageDialog.matches(':modal'));
 assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n===savedUsageDialog&&n.open&&getComputedStyle(n).visibility==='visible'),true);
 const actionGeometry=await page.locator('#usage-dashboard .actions button').evaluateAll(buttons=>buttons.map(b=>{const r=b.getBoundingClientRect(),i=b.firstElementChild.getBoundingClientRect();return {width:r.width,height:r.height,y:r.y,iconWidth:i.width,iconHeight:i.height,offsetX:(i.left+i.width/2)-(r.left+r.width/2),offsetY:(i.top+i.height/2)-(r.top+r.height/2)};}));
 assert.equal(new Set(actionGeometry.map(b=>b.y)).size,1);for(const b of actionGeometry){assert.equal(b.width,32);assert.equal(b.height,32);assert.equal(b.iconHeight,16);assert.equal(b.offsetX,0);assert.equal(b.offsetY,0);}
 // Manual refresh must queue behind an automatic poll, then force a fresh
 // request. An instant success must still leave a visible rotation.
 await page.evaluate(()=>{const original=agPulseHost.getMetrics;window.refreshCalls=[];window.holdAuto=true;agPulseHost.getMetrics=async input=>{refreshCalls.push({force:input.force});if(holdAuto&&!input.force){holdAuto=false;await new Promise(resolve=>window.releaseAuto=resolve);}return original(input);};});
 await page.waitForFunction(()=>typeof window.releaseAuto==='function');await page.locator('#usage-dashboard #refresh').click();
 assert.equal(await page.locator('#usage-dashboard #refresh').getAttribute('aria-busy'),'true');assert.equal(await page.evaluate(()=>refreshCalls.filter(c=>c.force).length),0);
 await page.evaluate(()=>releaseAuto());await page.waitForFunction(()=>refreshCalls.some(c=>c.force));await page.waitForFunction(()=>!document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('refresh').disabled);
 assert.equal(await page.evaluate(()=>refreshCalls.filter(c=>c.force).length),1);
 await page.locator('#usage-dashboard #refresh').click();await page.waitForTimeout(100);assert.equal(await page.locator('#usage-dashboard #refresh').evaluate(n=>n.disabled&&n.querySelector('svg').getAnimations().length===1),true);
 await page.waitForFunction(()=>!document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('refresh').disabled);
 const frame=()=>page.locator('#usage-dashboard').evaluate(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});const initialFrame=await frame();
 await page.locator('#year').click();assert.equal(await page.locator('#year').getAttribute('aria-expanded'),'true');assert.equal(await page.locator('#year-menu [role=option]').count(),3);
 await page.waitForTimeout(180);await page.screenshot({path:join(repo,'.data/usage/fixture-year-dark.png')});
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');assert.equal(await page.locator('#year-label').textContent(),'2025');assert.ok((await page.locator('#heat-summary').textContent()).includes('2025'));assert.equal(await page.locator('#year').getAttribute('aria-expanded'),'false');
 await page.locator('#year').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Home');await page.keyboard.press('Enter');assert.equal(await page.locator('#year-label').textContent(),'2026');
 await page.locator('#year').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#year').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);
 await page.locator('#year').click();await page.locator('#activity-title').click();assert.equal(await page.locator('#year').getAttribute('aria-expanded'),'false');
 await page.locator('#year').click();await page.keyboard.press('Tab');assert.equal(await page.locator('#year').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true);
 assert.ok(await page.locator('#heat button').count()>360);assert.equal(await page.locator('#heat button[tabindex="0"]').count(),1);
 await page.waitForFunction(()=>!document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('heat').classList.contains('is-morphing'));
 // Hovering a heatmap cell animates tooltip (with delayed CSS afterglow on the hovered cell only, no neighbor ripple); leaving and re-hovering keeps tooltip visible and gliding morphs tooltip volume.
 const heatHover=await page.evaluate(()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;const tip=v.getElementById('tip'),heat=v.getElementById('heat'),target=heat.querySelector('button[data-from="2026-10-10"]');target.dispatchEvent(new PointerEvent('pointerenter',{bubbles:false}));return {tipVisible:!tip.hidden,tipAnims:tip.getAnimations().length,neighborRippling:[...heat.children].filter(b=>b!==target&&b.getAnimations().length>0).length};});
 assert.equal(heatHover.tipVisible,true,'Hovering heatmap cell shows tooltip');
 assert.ok(heatHover.tipAnims>=1,'Heatmap tooltip animates on hover');
 assert.equal(heatHover.neighborRippling,0,'Hovering heatmap cell must not trigger neighbor ripple animations');
 await page.evaluate(async()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;const heat=v.getElementById('heat'),tip=v.getElementById('tip');heat.dispatchEvent(new PointerEvent('pointerleave',{bubbles:false}));await new Promise(r=>setTimeout(r,80));await Promise.all(tip.getAnimations().map(a=>a.finished.catch(()=>{})));});
 await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('tip').hidden);
 await page.locator('#heat button[data-from="2026-06-01"]').hover();
 await page.waitForFunction(()=>{const tip=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('tip');return !tip.hidden&&tip.getAnimations().length===0;});
 const tipAfterReenter=await page.locator('#tip').evaluate(n=>({hidden:n.hidden,op:Number(getComputedStyle(n).opacity),w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height}));
 assert.equal(tipAfterReenter.hidden,false,'Re-hovered tooltip must stay visible after enter animation ends');
 assert.equal(tipAfterReenter.op,1,'Re-hovered tooltip must keep opacity 1 after enter animation ends');
 const morphHeights=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const tip=v.getElementById('tip'),c=v.querySelector('#heat button[data-from="2026-10-10"]');
  const h0=tip.getBoundingClientRect().height;
  c.dispatchEvent(new PointerEvent('pointerenter',{bubbles:false}));
  const anim=tip.getAnimations()[0];
  let hMid=h0;
  if(anim){anim.pause();anim.currentTime=55;hMid=tip.getBoundingClientRect().height;anim.play();await anim.finished.catch(()=>{});}
  await new Promise(r=>setTimeout(r,20));
  const hEnd=tip.getBoundingClientRect().height;
  return {hasAnim:Boolean(anim),h0,hMid,hEnd,opEnd:Number(getComputedStyle(tip).opacity)};
 });
 assert.equal(morphHeights.hasAnim,true,'Tooltip starts volume morph animation between cells');
 assert.ok(morphHeights.hMid>morphHeights.h0+5&&morphHeights.hMid<morphHeights.hEnd-3,'Tooltip smoothly morphs height between different model counts');
 assert.equal(morphHeights.opEnd,1,'Tooltip stays visible after volume morph completes');
 const heatClick=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const wrap=v.getElementById('selection-projects-wrap'),heat=v.getElementById('heat');
  heat.querySelector('button[data-from="2026-10-10"]').click();
  const rings=v.querySelectorAll('.heat-ripple-ring').length;
  const rippling=[...heat.children].filter(b=>b.getAnimations().length>0).length;
  const selected=v.querySelector('#heat button[data-selected="true"]')?.dataset.from;
  await Promise.all(wrap.getAnimations().map(a=>a.finished.catch(()=>{})));
  await new Promise(r=>setTimeout(r,20));
  const rows=[...v.querySelectorAll('#selection-projects .sel-proj-row')],last=rows.at(-1);
  return {rings,rippling,selected,projRows:rows.length,clipped:Boolean(last&&last.getBoundingClientRect().bottom>wrap.getBoundingClientRect().bottom+0.5)};
 });
 assert.ok(heatClick.rings>=1,'Clicking heatmap cell spawns ripple ring');
 assert.ok(heatClick.rippling>=20,'Clicking heatmap cell still triggers concentric ripple wave');
 assert.equal(heatClick.selected,'2026-10-10','Clicking heatmap cell marks it selected');
 assert.ok(heatClick.projRows>=1,'Clicking heatmap cell displays that day project breakdown below');
 assert.equal(heatClick.clipped,false,'Selected day project breakdown must not clip its last row');
 // Rapid consecutive clicks must stack multiple concurrent rings and additive cell ripple waves without cancelling prior waves.
 const stackedRipples=await page.evaluate(async()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;const heat=v.getElementById('heat');v.querySelector('#heat button[data-from="2026-10-03"]').click();await new Promise(r=>requestAnimationFrame(r));v.querySelector('#heat button[data-from="2026-10-10"]').click();const rings=v.querySelectorAll('.heat-ripple-ring').length;const stackedCells=[...heat.children].filter(b=>b.getAnimations().filter(a=>a.effect?.composite==='add').length>=2).length;return {rings,stackedCells};});
 assert.ok(stackedRipples.rings>=2,'Rapid heatmap clicks stack multiple simultaneous ripple rings');
 assert.ok(stackedRipples.stackedCells>=20,'Rapid heatmap clicks stack additive ripple waves on overlapping cells');
 // Clicking the rightmost heatmap cell must not widen #heat-wrap or spawn a horizontal scrollbar.
 const edgeRippleOverflow=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const wrap=v.getElementById('heat-wrap'),heat=v.getElementById('heat');
  const btns=[...heat.querySelectorAll('button:not(:disabled)')];
  const rightmost=btns.reduce((a,b)=>b.getBoundingClientRect().right>a.getBoundingClientRect().right?b:a,btns[0]);
  rightmost.click();
  let maxOverflow=wrap.scrollWidth-wrap.clientWidth;
  for(const t of [60,160,300]){
   await new Promise(r=>setTimeout(r,t===60?60:t===160?100:140));
   maxOverflow=Math.max(maxOverflow,wrap.scrollWidth-wrap.clientWidth);
  }
  return {maxOverflow,clientW:wrap.clientWidth,scrollW:wrap.scrollWidth};
 });
 assert.equal(edgeRippleOverflow.maxOverflow,0,`Rightmost heatmap ripple must not trigger horizontal overflow: ${JSON.stringify(edgeRippleOverflow)}`);
 // Hovering a project stacked share bar under the heatmap shows proportional per-model colored segments and highlights the hovered model in the floating tooltip.
 const segCount=await page.locator('#selection-projects .sel-proj-bar-fill .proj-seg').count();
 assert.ok(segCount>=2,'Day project bar renders proportional multi-model segments');
 await page.locator('#selection-projects .sel-proj-bar-fill .proj-seg').first().hover();
 await page.waitForFunction(()=>{const tip=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('tip');return !tip.hidden&&tip.getAnimations().length===0;});
 const projBarTip=await page.locator('#tip').evaluate(n=>({hidden:n.hidden,op:Number(getComputedStyle(n).opacity),title:n.querySelector('.tip-title')?.textContent||'',models:n.querySelectorAll('.tip-model').length,activeModel:Boolean(n.querySelector('.tip-model.active')),hasPct:[...n.querySelectorAll('.model-share')].every(e=>e.textContent.includes('%'))}));
 assert.equal(projBarTip.hidden,false,'Hovering a day project share bar opens the floating tooltip');
 assert.equal(projBarTip.op,1,'Project share bar tooltip stays visible after enter animation');
 assert.ok(projBarTip.models>=1&&projBarTip.activeModel&&projBarTip.hasPct,'Project share bar tooltip lists per-model share percentages and highlights hovered segment');
 await page.locator('#heat button[tabindex="0"]').focus();await page.keyboard.press('ArrowUp');
 await page.screenshot({path:join(repo,'.data/usage/fixture-overview.png')});
 // Rapid reversal mid-height-transition must smoothly retarget from the live animated height instead of snapping.
 const heatMorphCheck=await page.evaluate(()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const heat=v.getElementById('heat'),wrap=v.getElementById('heat-wrap');
  v.querySelector('[data-heat=week]').click();
  const weekCount=heat.children.length;
  const rows=new Set([...heat.children].map(c=>Math.round(c.getBoundingClientRect().top))).size;
  const morphing=heat.classList.contains('is-morphing')&&Boolean(heat.closest('.calendar')?.querySelector('.heat-motion-stage'));
  const overflowX=wrap.scrollWidth-wrap.clientWidth;
  const a1=wrap.getAnimations()[0];
  let midHeatH=wrap.getBoundingClientRect().height;
  if(a1){a1.pause();a1.currentTime=140;midHeatH=wrap.getBoundingClientRect().height;}
  v.querySelector('[data-heat=day]').click();
  const afterReverseH=wrap.getBoundingClientRect().height;
  const overflowXRev=wrap.scrollWidth-wrap.clientWidth;
  const a2=wrap.getAnimations()[0];
  let risingHeatH=afterReverseH;
  if(a2){a2.pause();a2.currentTime=140;risingHeatH=wrap.getBoundingClientRect().height;a2.play();}
  return {weekCount,rows,morphing,overflowX,overflowXRev,hasA1:Boolean(a1),hasA2:Boolean(a2),midHeatH,afterReverseH,risingHeatH};
 });
 assert.ok(heatMorphCheck.weekCount>=52);assert.equal(heatMorphCheck.rows,2);
 assert.equal(heatMorphCheck.morphing,true,'Heatmap time-span switch triggers spatial FLIP morph');
 assert.equal(heatMorphCheck.overflowX,0,'Heatmap morph must not trigger horizontal scrollbar');
 assert.equal(heatMorphCheck.overflowXRev,0,'Reversed heatmap morph must not trigger horizontal scrollbar');
 assert.equal(heatMorphCheck.hasA1&&heatMorphCheck.hasA2,true,'Heatmap height transitions use retargetable animations');
 assert.ok(Math.abs(heatMorphCheck.afterReverseH-heatMorphCheck.midHeatH)<4,'Rapid heatmap reversal preserves live height without snapping');
 assert.ok(heatMorphCheck.risingHeatH>heatMorphCheck.afterReverseH+4,'Reversed heatmap height continues rising smoothly toward Daily');
 await page.locator('[data-heat=week]').click();
 const detailsEntry=await page.evaluate(()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;v.getElementById('details-tab').click();const p=v.getElementById('plot');return {bars:v.querySelectorAll('.bar-column').length,legend:v.querySelectorAll('#legend button').length,animating:p.classList.contains('is-animating')||p.classList.contains('is-morphing')};});
 assert.equal(detailsEntry.bars,31);assert.equal(detailsEntry.legend,5);assert.equal(detailsEntry.animating,true,'Details tab entry animates chart');
 assert.deepEqual(await frame(),initialFrame,'Overview and details share a stable modal frame');
 const chartFrame=()=>page.locator('.chart').evaluate(n=>{const r=n.getBoundingClientRect();return {x:r.x,width:r.width};}),initialChart=await chartFrame();
 for(let i=0;i<5;i++)await page.locator('#previous').click();assert.equal(await page.locator('#table-body tr').count(),0);assert.deepEqual(await frame(),initialFrame,'Empty months must not shrink/recenter the window');assert.deepEqual(await chartFrame(),initialChart,'Scrollbar changes must not move the chart');
 for(let i=0;i<5;i++)await page.locator('#next').click();assert.deepEqual(await frame(),initialFrame);
 const colors=await page.locator('#legend .dot').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).backgroundColor));assert.equal(new Set(colors).size,5);
 const detailsPeriodCheck=await page.evaluate(()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const plot=v.getElementById('plot'),cb=v.getElementById('custom-bar');
  v.querySelector('[data-period=week]').click();
  const weekBars=v.querySelectorAll('.bar-column').length;
  const weekMorph=plot.classList.contains('is-morphing')&&plot.querySelectorAll('.chart-motion-stage .motion-stack').length>=12;
  v.querySelector('[data-period=custom]').click();
  const openAnim=cb.getAnimations()[0];
  if(openAnim){openAnim.pause();openAnim.currentTime=110;}
  v.querySelector('[data-period=week]').click();
  const closeAnim=cb.getAnimations()[0];
  const closeH=cb.getBoundingClientRect().height;
  v.querySelector('[data-period=month]').click();
  const sameCollapseAnim=Boolean(closeAnim&&cb.getAnimations()[0]===closeAnim);
  const monthBars=v.querySelectorAll('.bar-column').length;
  return {weekBars,weekMorph,closeH,hasCloseAnim:Boolean(closeAnim),sameCollapseAnim,monthBars};
 });
 assert.equal(detailsPeriodCheck.weekBars,12);
 assert.equal(detailsPeriodCheck.weekMorph,true,'Details period switch triggers spatial FLIP morph with moving and exiting bars');
 assert.ok(detailsPeriodCheck.closeH>5&&detailsPeriodCheck.hasCloseAnim,'Leaving Custom smoothly collapses custom bar instead of snapping');
 assert.equal(detailsPeriodCheck.sameCollapseAnim,true,'Consecutive non-custom period switch must not cancel an in-flight custom bar collapse');
 assert.equal(detailsPeriodCheck.monthBars,12);
 assert.deepEqual(await frame(),initialFrame,'Day/week/month changes must preserve the window frame');
 await page.waitForFunction(()=>!document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('plot').classList.contains('is-morphing'));
 const multistack=page.locator('.stack').filter({has:page.locator('.bar-segment')}).last();
 const stackGeometry=await multistack.evaluate(n=>({gap:parseFloat(getComputedStyle(n).gap),height:n.getBoundingClientRect().height,segments:[...n.children].map(s=>({radius:parseFloat(getComputedStyle(s).borderTopLeftRadius),height:s.getBoundingClientRect().height}))}));
 assert.equal(stackGeometry.gap,0);assert.ok(stackGeometry.height<=227.1);assert.ok(stackGeometry.segments.every(s=>s.radius===0));
 const barProportions=await multistack.evaluate(n=>{const h=n.getBoundingClientRect().height;return {h,sum:[...n.children].reduce((s,b)=>s+parseFloat(b.style.height),0),radius:getComputedStyle(n).borderTopLeftRadius};});assert.ok(Math.abs(barProportions.h-barProportions.sum)<.2);assert.equal(barProportions.radius,'4px');
 await multistack.locator('.bar-segment').first().hover();assert.ok(await page.locator('#tip .tip-model.active').isVisible());assert.ok((await page.locator('#tip .model-share').first().textContent()).includes('%'));
 await page.locator('#legend button').first().click();assert.equal(await page.locator('#legend button').first().getAttribute('aria-pressed'),'false');assert.equal(await page.locator('#table-body tr').count(),4);
 await page.screenshot({path:join(repo,'.data/usage/fixture-details.png')});
 await page.locator('#legend button').first().click();await page.mouse.move(80,80);await page.waitForTimeout(180);await page.screenshot({path:join(repo,'.data/usage/fixture-details-all-models.png')});
 await page.locator('[data-period=day]').click();await page.screenshot({path:join(repo,'.data/usage/fixture-details-day.png')});
 // Effort-tier rows and bulk toggle animate smoothly and reverse mid-flight from exact live height with zero zombie animations.
 const tierFold=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const tbody=v.getElementById('table-body'),btn=v.getElementById('toggle-expand-all'),parent=tbody.querySelector('tr.model-parent');
  const getAnims=()=>[...tbody.querySelectorAll('tr.model-tier-row .fold-cell,tr.model-tier-row .fold-content')].flatMap(el=>el.getAnimations());
  const scrub=ms=>{for(const a of getAnims()){a.pause();a.currentTime=ms;}};
  const settle=async()=>{const as=getAnims();for(const a of as)a.play();await Promise.all(as.map(a=>a.finished.catch(()=>{})));await new Promise(r=>setTimeout(r,25));};
  const read=()=>{const rs=[...tbody.querySelectorAll('tr.model-tier-row')];return {count:rs.length,sumH:rs.reduce((s,r)=>s+r.getBoundingClientRect().height,0),anims:getAnims().length};};
  parent.click();const start=read();
  scrub(95);const midOpen=read();
  parent.click();const afterRev1=read();
  scrub(75);const midClose=read();
  btn.click();const afterBulkRev=read();
  await settle();const settledOpen=read();
  btn.click();await settle();const settledClosed=read();
  return {start,midOpen,afterRev1,midClose,afterBulkRev,settledOpen,settledClosed};
 });
 assert.equal(tierFold.start.count,3,'Expanding effort-tier model immediately inserts tier rows');
 assert.ok(tierFold.start.anims>0,'Expanding effort tiers starts fold animations');
 assert.ok(tierFold.midOpen.sumH>8&&tierFold.midOpen.sumH<tierFold.settledOpen.sumH-5,'Effort tiers animate smoothly toward natural height');
 assert.ok(Math.abs(tierFold.afterRev1.sumH-tierFold.midOpen.sumH)<2,'Interrupting effort-tier expand preserves live height without snapping');
 assert.ok(tierFold.midClose.sumH<tierFold.afterRev1.sumH-3,'Reversed effort-tier collapse shrinks smoothly');
 assert.ok(Math.abs(tierFold.afterBulkRev.sumH-tierFold.midClose.sumH)<2,'Interrupting effort-tier collapse via bulk toggle preserves live height');
 assert.equal(tierFold.settledOpen.anims,0,'Expanded effort-tier rows leave zero zombie animations');
 assert.equal(tierFold.settledClosed.count,0,'Collapsing effort tiers via bulk toggle removes child rows on finish');
 const projEntry=await page.evaluate(()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;v.getElementById('projects-tab').click();return {parents:v.querySelectorAll('#proj-table-body tr.model-parent').length,animating:v.getElementById('proj-table').classList.contains('is-animating')};});
 assert.deepEqual(await frame(),initialFrame,'Projects tab preserves the modal frame');
 assert.equal(projEntry.parents,3,'Projects tab renders per-project rows');
 assert.equal(projEntry.animating,true,'Projects tab animates rows and share bars');
 const projFold=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const tbody=v.getElementById('proj-table-body'),parent=tbody.querySelector('tr.model-parent');
  const getAnims=()=>[...tbody.querySelectorAll('tr.proj-model-row .fold-cell,tr.proj-model-row .fold-content')].flatMap(el=>el.getAnimations());
  const scrub=ms=>{for(const a of getAnims()){a.pause();a.currentTime=ms;}};
  const settle=async()=>{const as=getAnims();for(const a of as)a.play();await Promise.all(as.map(a=>a.finished.catch(()=>{})));await new Promise(r=>setTimeout(r,25));};
  const read=()=>{const rs=[...tbody.querySelectorAll('tr.proj-model-row')];return {count:rs.length,sumH:rs.reduce((s,r)=>s+r.getBoundingClientRect().height,0),anims:getAnims().length};};
  parent.click();const start=read();
  scrub(95);const midOpen=read();
  parent.click();const afterRev1=read();
  scrub(75);const midClose=read();
  parent.click();const afterRev2=read();
  await settle();const settledOpen=read();
  return {start,midOpen,afterRev1,midClose,afterRev2,settledOpen};
 });
 assert.equal(projFold.start.count,2,'Clicking a project expands its per-model breakdown');
 assert.ok(projFold.midOpen.sumH>8&&projFold.midOpen.sumH<projFold.settledOpen.sumH-4,'Project model rows expand smoothly');
 assert.ok(Math.abs(projFold.afterRev1.sumH-projFold.midOpen.sumH)<2,'Interrupting project expand preserves live height without snapping');
 assert.ok(projFold.midClose.sumH<projFold.afterRev1.sumH-3,'Reversed project collapse shrinks smoothly');
 assert.ok(Math.abs(projFold.afterRev2.sumH-projFold.midClose.sumH)<2,'Interrupting project collapse preserves live height without snapping');
 assert.equal(projFold.settledOpen.anims,0,'Expanded project model rows leave zero zombie animations');
 await page.screenshot({path:join(repo,'.data/usage/fixture-projects.png')});
 await page.locator('[data-proj-period=today]').click();
 assert.ok((await page.locator('#proj-table-body tr.model-parent').count())>=1,'Projects range filter scopes by day');
 await page.locator('[data-proj-period=all]').click();
 // Estimate tab: Basis/Mode whole-number directional reel + smooth Since-row collapse + quotaWeight math + Recalibrate flow
 const estRecal=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  v.getElementById('estimate-tab').click();
  const cardBefore=v.querySelector('.est-card');
  // Flash (active, ~740.7M) -> Neon (~444.4M): value decreased => must roll DOWNWARD (live starts at negative Y, ghost exits to positive Y)
  const neonRow=[...v.querySelectorAll('#est-table-body tr.est-model-row')].find(r=>r.textContent.includes('Gemini 4 Neon'));
  neonRow.click();
  const cardPersisted=v.querySelector('.est-card')===cardBefore;
  const basisLiveEl=v.querySelectorAll('.est-card .est-primary .est-odo-live')[2]; // Weekly mainVal (750M -> 444.4M decreased)
  const basisGhostEl=v.querySelectorAll('.est-card .est-primary .est-odo-ghost')[1];
  const downKf=basisLiveEl?.getAnimations()[0]?.effect?.getKeyframes?.()||[];
  const downStartFromAbove=downKf.length>0&&String(downKf[0].transform||'').includes('-');
  const basisOdoRolls=[...v.querySelectorAll('.est-card .est-odo-live')].filter(s=>s.getAnimations().length>0).length;
  const basisTextAnims=[...v.querySelectorAll('.est-card *')].filter(e=>!e.classList.contains('est-odo-live')&&!e.classList.contains('est-odo-ghost')&&e.getAnimations().length>0).length;
  const weeklyPrimaryBefore=v.querySelectorAll('.est-card .est-primary')[1]?.textContent||'';
  await new Promise(r=>setTimeout(r,280));
  // Neon (444.4M) -> Mix (750M): value increased => must roll UPWARD (live starts at positive Y)
  v.querySelector('[data-est-basis="mix"]').click();
  const upLiveEl=v.querySelectorAll('.est-card .est-primary .est-odo-live')[2];
  const upKf=upLiveEl?.getAnimations()[0]?.effect?.getKeyframes?.()||[];
  const upStartFromBelow=upKf.length>0&&!String(upKf[0].transform||'').includes('-')&&/[1-9]/.test(String(upKf[0].transform||''));
  await new Promise(r=>setTimeout(r,280));
  neonRow.click();
  await new Promise(r=>setTimeout(r,280));
  // Switch Mode: Window -> Delta, then sample card height every frame during Delta -> Window close to prove 0px gap hitch!
  const card0=v.querySelector('.est-card');
  const hWindowBefore=card0.getBoundingClientRect().height;
  v.querySelector('[data-est-cal="delta"]').click();
  const hDeltaFrame0=card0.getBoundingClientRect().height;
  const modeCardRolls=[...v.querySelectorAll('.est-card .est-odo-live')].filter(s=>s.getAnimations().length>0).length;
  const modeTableRolls=[...v.querySelectorAll('#est-table-body .est-odo-live')].filter(s=>s.getAnimations().length>0).length;
  const modeSlideGhosts=v.querySelectorAll('.est-card .est-slide-ghost').length;
  await new Promise(r=>setTimeout(r,260));
  const hDeltaOpen=card0.getBoundingClientRect().height;
  const closeHeights=[];
  v.querySelector('[data-est-cal="window"]').click();
  closeHeights.push(card0.getBoundingClientRect().height);
  const sampleTimer=setInterval(()=>closeHeights.push(card0.getBoundingClientRect().height),16);
  await new Promise(r=>setTimeout(r,280));
  clearInterval(sampleTimer);
  closeHeights.push(card0.getBoundingClientRect().height);
  let monotonicClose=true,maxStepAfterSettle=0;
  for(let i=1;i<closeHeights.length;i++){
   if(closeHeights[i]>closeHeights[i-1]+0.5)monotonicClose=false;
  }
  maxStepAfterSettle=Math.abs(closeHeights.at(-1)-hWindowBefore);
  const openStartJump=Math.abs(hDeltaFrame0-hWindowBefore);
  return {cardPersisted,basisOdoRolls,basisTextAnims,downStartFromAbove,upStartFromBelow,hasGhost:Boolean(basisGhostEl),modeCardRolls,modeTableRolls,modeSlideGhosts,openStartJump,hDeltaOpen,hWindowBefore,monotonicClose,maxStepAfterSettle,weeklyPrimaryBefore};
 });
 await page.screenshot({path:join(repo,'.data/usage/fixture-estimate.png')});
 const estRecalAfter=await page.evaluate(async()=>{
  const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;
  const recalBtn=v.getElementById('est-recalibrate-btn');
  const confirmBox=v.getElementById('est-recal-confirm');
  recalBtn.click();
  const opened=!confirmBox.hidden;
  v.getElementById('est-recal-cancel').click();
  const canceledClean=confirmBox.hidden&&window.recalCalls===0;
  recalBtn.click();
  v.getElementById('est-recal-confirm-btn').click();
  await new Promise(r=>setTimeout(r,650));
  const badgesAfter=[...v.querySelectorAll('.est-card .est-badge')].map(b=>b.textContent);
  return {opened,canceledClean,recalCalls:window.recalCalls,closedAfter:confirmBox.hidden,badgesAfter};
 });
 Object.assign(estRecal,estRecalAfter);
 assert.equal(estRecal.cardPersisted,true,'Estimate cards stay persistent across Basis/Mode switches');
 assert.ok(estRecal.basisOdoRolls>0,'Switching Basis triggers whole-number reel transitions on Estimate cards');
 assert.equal(estRecal.downStartFromAbove,true,'Decreasing number rolls downward from above');
 assert.equal(estRecal.upStartFromBelow,true,'Increasing number rolls upward from below');
 assert.ok(estRecal.basisTextAnims>0,'Switching Basis triggers text displacement transitions on Estimate subtitles');
 assert.ok(estRecal.modeCardRolls>0,'Switching Mode triggers whole-number reel transitions on Estimate cards');
 assert.ok(estRecal.modeTableRolls>0,'Switching Mode triggers whole-number reel transitions on Estimate model table');
 assert.ok(estRecal.modeSlideGhosts>0,'Switching Mode triggers directional slide transitions on Estimate detail labels/badges');
 assert.ok(estRecal.openStartJump<=2.5,`Opening Since row must not snap grid gap on frame 0 (delta=${estRecal.openStartJump})`);
 assert.ok(estRecal.hDeltaOpen>=estRecal.hWindowBefore+18,'Since row expands card height smoothly');
 assert.equal(estRecal.monotonicClose,true,'Closing Since row shrinks height monotonically with zero end-of-animation gap snap');
 assert.ok(estRecal.maxStepAfterSettle<1,'Settled Window card height matches pre-open height');
 assert.ok(estRecal.weeklyPrimaryBefore.includes('444.4M'),`Expected Neon 0.5x weight to project ~444.4M tokens on $150 pool, got ${estRecal.weeklyPrimaryBefore}`);
 assert.equal(estRecal.opened,true,'Clicking Recalibrate opens confirmation prompt');
 assert.equal(estRecal.canceledClean,true,'Canceling confirmation closes prompt without calling recalibrateQuota');
 assert.equal(estRecal.recalCalls,1,'Confirming recalibration invokes recalibrateQuota once');
 assert.equal(estRecal.closedAfter,true,'Confirmation box closes after recalibration completes');
 assert.ok(estRecal.badgesAfter.some(t=>t.includes('已重设起点')||t.includes('Reset')),'Cards display Reset badge after recalibration');
 await page.locator('#details-tab').click();
 const stable=await page.evaluate(async()=>{const v=document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot;const bar=v.querySelector('.bar-column');testData.updatedAt=new Date().toISOString();await new Promise(r=>setTimeout(r,3500));return bar===v.querySelector('.bar-column');});assert.equal(stable,true,'Identical poll must preserve chart/focus DOM');
 await page.locator('#locale').click();await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar').shadowRoot.getElementById('usage-dashboard').firstElementChild.shadowRoot.getElementById('title').textContent==='Token usage');
 await page.evaluate(()=>{document.body.style.background='#f5f5f5';document.body.style.color='#222';document.documentElement.dataset.theme='light';});await page.waitForTimeout(700);
 const lightColors=await page.locator('#legend .dot').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).backgroundColor));assert.notDeepEqual(lightColors,colors,'Theme changes regenerate model colors');assert.equal(new Set(lightColors).size,5);
 await page.screenshot({path:join(repo,'.data/usage/fixture-light.png')});
 await page.evaluate(()=>document.documentElement.style.setProperty('--primary','#b85c36'));await page.waitForTimeout(300);
 const warmColors=await page.locator('#legend .dot').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).backgroundColor));assert.notDeepEqual(warmColors,lightColors,'Changing a custom accent regenerates the palette');assert.equal(new Set(warmColors).size,5);
 await page.screenshot({path:join(repo,'.data/usage/fixture-warm-light.png')});
 await page.evaluate(()=>document.documentElement.style.setProperty('--background','#30231b'));await page.waitForTimeout(300);
 const customColors=await page.locator('#legend .dot').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).backgroundColor));assert.notDeepEqual(customColors,warmColors,'Actual background controls chart contrast even with a light theme label');
 const minContrast=await page.locator('#legend .dot').evaluateAll(ns=>{const lum=a=>a.reduce((s,v,i)=>{v/=255;return s+(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];},0),bg=lum([48,35,27]);return Math.min(...ns.map(n=>{const fg=lum(getComputedStyle(n).backgroundColor.match(/[\d.]+/g).map(Number));return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);}));});assert.ok(minContrast>=3);
 await page.screenshot({path:join(repo,'.data/usage/fixture-warm-dark.png')});
 await page.evaluate(()=>{document.documentElement.style.removeProperty('--primary');document.documentElement.style.removeProperty('--background');});await page.waitForTimeout(300);
 await page.locator('#overview-tab').click();await page.locator('#year').click();assert.ok(await page.locator('#year-menu').evaluate(n=>n.getBoundingClientRect().right<=innerWidth));await page.waitForTimeout(180);await page.screenshot({path:join(repo,'.data/usage/fixture-year-light.png')});await page.keyboard.press('Escape');
 await page.setViewportSize({width:430,height:800});await page.waitForTimeout(500);assert.ok(await page.locator('#usage-dashboard').evaluate(n=>n.getBoundingClientRect().right<=innerWidth));await page.screenshot({path:join(repo,'.data/usage/fixture-narrow.png')});
 assert.equal(await page.locator('#usage-intro').isVisible(),false,'Normal language/theme changes do not reset acknowledgment');
 await page.keyboard.press('Escape');assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),false);
 await page.waitForFunction(()=>document.getElementById('ag-pulse-status-bar')?.parentElement===document.querySelector('.rounded-composer .actions'));
 await page.setViewportSize({width:1280,height:900});await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();
 await page.evaluate(()=>{testData={...testData,accountKey:'new-account',days:[],models:[],requests:0,totalTokens:0,todayTokens:0,weekTokens:0,monthTokens:0};});await page.waitForTimeout(3500);assert.equal(await page.locator('#usage-dashboard').evaluate(n=>n.open),true,'Account changes retain the frame with fresh, isolated data');assert.equal(await page.locator('#totals .value').first().textContent(),'0Token');
 await page.evaluate(`window.__agPulseDispose();window.__agPulseUsageGuidePreview=true;(${extract(sources[2])})();`);await page.locator('[data-card=cache]').click();await page.locator('#open-usage').click();assert.equal(await page.locator('#usage-intro').isVisible(),true,'Local acceptance mode replays the introduction without clearing user data');
 await page.locator('#usage-intro-done').click();await page.waitForTimeout(100);assert.equal(await page.locator('#usage-intro').isVisible(),false);
 await page.locator('#locale').click();await page.waitForTimeout(150);assert.equal(await page.locator('#usage-intro').isVisible(),true,'Local replay: changing language resets the introduction');
 await page.locator('#usage-intro-done').click();await page.evaluate(()=>document.documentElement.style.setProperty('--primary','#46895e'));await page.waitForTimeout(400);assert.equal(await page.locator('#usage-intro').isVisible(),true,'Local replay: changing theme resets the introduction');
 await page.waitForTimeout(3500);assert.equal(await page.locator('#usage-intro').isVisible(),true,'Polling must not dismiss a replayed introduction');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({host:ide?'ide':'desktop',trustedTypes:ide,checks:'Usage entry and onboarding persistence/retry/local replay; hover dismissal and keyboard return; themed year menu; stable frame; heatmap and model chart/filter; polling; language/theme; narrow layout; account isolation; missing snapshots and composer replacement',passed:true}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
