import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { MetricsStore } from './store.mjs';
import { DesktopUsage } from './usage.mjs';
import { QuotaEstimator } from './quota-estimate.mjs';
import { PricingStore } from './pricing.mjs';
import { DashboardUpdater } from './updater.mjs';
import { loadSidecarSdk } from './sdk.mjs';
import { RuntimeUi, makeRendererSource } from '../../compat/runtime-ui.mjs';
import { AsarKeepAlive } from '../../compat/asar-keepalive.mjs';
import { platformPaths } from '../../compat/platform.mjs';
import { PreferencesStore } from '../../compat/preferences.mjs';
import { SidecarOwner } from '../../compat/sidecar-owner.mjs';
import { readHostTheme } from '../../compat/host-theme.mjs';
import { panelAppSource,panelPageSource } from './panel-source.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const createTheme=createRequire(import.meta.url)('../../compat/theme.cjs');
const themeCss=()=>createTheme().css(':root');
const store = new MetricsStore();
const usage=new DesktopUsage(store);
const quotaEstimator=new QuotaEstimator();
const pricingStore=new PricingStore();
let onUpdateShutdown=null;
const updater=new DashboardUpdater({
  onUpdated:()=>{if(typeof onUpdateShutdown==='function'){const t=setTimeout(()=>{void onUpdateShutdown();},1500);t.unref?.();}},
});
store.onTrajectory=(scope,id,raw,project,modifiedAt)=>usage.ingest(scope,id,raw,project,modifiedAt);
const preferences=new PreferencesStore();
const ownership=process.env.ANTIGRAVITY_SIDECAR_WEB_PORT?new SidecarOwner(platformPaths().data):null;
const metrics = async (input, { signal = null } = {}) => {
  const base=await store.snapshot({
    conversationId:input?.conversationId||null,
    force:input?.force===true,
    preferCached:input?.preferCached===true,
    forceSession:input?.forceSession===true,
    signal,
  });
  if(input?.sessionOnly===true){
    return {
      partial:true,
      connection:base.connection,
      error:base.error,
      sessionError:base.sessionError,
      serverTime:base.serverTime,
      speed:base.speed,
      persistenceError:base.persistenceError,
    };
  }
  if(input?.force)void usage.sync();
  void pricingStore.refreshLive().catch(()=>{});
  const [pricingOptions,pricingMeta,prefs,theme]=await Promise.all([
    pricingStore.options().catch(()=>null),
    pricingStore.meta().catch(()=>null),
    preferences.snapshot(),
    readHostTheme(),
  ]);
  const pricingKey=`${pricingMeta?.liveFetchedAt||''}:${JSON.stringify(pricingOptions?.overrides||{})}`;
  const usageSnapshot=await usage.snapshot({pricingOptions,pricingKey,force:input?.force===true});
  const loaded=store.identity?await usage.ledger.records(store.identity).catch(()=>null):null;
  const quotaEstimate=await quotaEstimator.estimate({
    scope:store.identity,groups:base.groups,records:loaded?.records||[],activeModel:base.speed?.model||null,pricingOptions,pricingMeta,
  }).catch(()=>({groups:[],pricingMeta}));
  return {
    ...base,quotaEstimate,
    usage:usageSnapshot?{...usageSnapshot,quotaEstimate}:null,
    update:updater.snapshot(),
    keepAlive:keepAlive.snapshot(),
    preferences:prefs,theme,integration:integration.health,
  };
};
const usageSource=()=>{const s=readFileSync(join(HERE,'..','..','compat','usage-ui.cjs'),'utf8');return `window.__agPulseUsageFactory=(${s.slice(s.indexOf('module.exports = ')+17).trim().replace(/;$/,'')});`;};
const staticFiles = { '/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'], '/format.mjs': ['format.mjs', 'text/javascript'] };
const inlineSource=()=>{
  const file=readFileSync(join(HERE,'..','..','compat','inline-widget.cjs'),'utf8');
  const i18n=readFileSync(join(HERE,'..','..','compat','i18n.cjs'),'utf8');
  const theme=readFileSync(join(HERE,'..','..','compat','theme.cjs'),'utf8');
  const extract=s=>s.slice(s.indexOf('module.exports = ')+'module.exports = '.length).trim().replace(/;$/,'');
  return usageSource()+`window.__agPulseI18nFactory=(${extract(i18n)});window.__agPulseThemeFactory=(${extract(theme)});(${extract(file)})();`;
};
const i18nModule=()=>{const s=readFileSync(join(HERE,'..','..','compat','i18n.cjs'),'utf8');return 'export const createI18n='+s.slice(s.indexOf('module.exports = ')+'module.exports = '.length);};
const themeModule=()=>{const s=readFileSync(join(HERE,'..','..','compat','theme.cjs'),'utf8');return 'export const createTheme='+s.slice(s.indexOf('module.exports = ')+'module.exports = '.length);};
const runtimeSettings = () => {
  let settings = {};
  try { settings = JSON.parse(readFileSync(platformPaths().settings,'utf8').replace(/^\uFEFF/,'')); } catch {}
  try { if (JSON.parse(readFileSync(join(homedir(),'.gemini','config','config.json'),'utf8').replace(/^\uFEFF/,'')).plugins?.['antigravity-pulse']?.enabled === false) settings.enabled = false; } catch {}
  return settings;
};
const handleQuotaAction = async (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.action !== 'recalibrate') {
    throw new Error('Unsupported quota action');
  }
  await store.refreshQuota(true);
  if (!store.identity) throw new Error('Account identity unavailable');
  return quotaEstimator.recalibrate({ scope: store.identity, groups: store.quota || [] });
};
const integration = new RuntimeUi({
  snapshot: (input, options) => metrics(input, options),
  preferences,
  pricing: pricingStore,
  quota: { handleAction: handleQuotaAction },
  updater,
  owner:ownership?.token,owns:()=>ownership?ownership.isOwner():true,
  source: makeRendererSource(readFileSync(join(HERE,'..','..','compat','i18n.cjs'),'utf8'),readFileSync(join(HERE,'..','..','compat','inline-widget.cjs'),'utf8'),readFileSync(join(HERE,'..','..','compat','theme.cjs'),'utf8'),ownership?.token,ownership?.startedAt,usageSource()),
  dataDir: platformPaths().data,
  enabled: () => { const s = runtimeSettings(); return s.enabled !== false && s.inline !== false && s.mode !== 'legacy'; },
});
const keepAlive = new AsarKeepAlive({
  owns: () => ownership ? ownership.isOwner() : true,
  enabled: () => { const s = runtimeSettings(); return s.enabled !== false && s.inline !== false && s.mode !== 'legacy'; },
  getLanguage: async () => (await preferences.snapshot().catch(() => null))?.language || 'zh-CN',
});

if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
  const { SidecarApp, Response } = await loadSidecarSdk();
  if(!await ownership.claim())process.exit(0);
  const app = new SidecarApp();
  for (const [path, [file, type]] of Object.entries(staticFiles)) app.api(path, () => new Response(path==='/'?panelPageSource():readFileSync(join(HERE, file), 'utf8'), { contentType: type,headers:{'Cache-Control':'no-store'} }), 'GET');
  app.page('/app.js',()=>new Response(panelAppSource(),{contentType:'application/javascript',headers:{'Cache-Control':'no-store'}}));
  app.page('/i18n.js',i18nModule);
  app.page('/theme.js',themeModule);
  app.api('/theme.css',()=>new Response(themeCss(),{contentType:'text/css'}),'GET');
  app.api('/api/metrics', data => metrics({ conversationId: data.conversationId || null, force: data.force === true || data.force === '1', preferCached: data.preferCached === true || data.preferCached === '1', sessionOnly: data.sessionOnly === true || data.sessionOnly === '1', forceSession: data.forceSession === true || data.forceSession === '1' }), 'GET');
  app.api('/api/integration', () => ({ ...integration.health, keepAlive: keepAlive.snapshot() }), 'GET');
  app.api('/api/preferences',()=>preferences.snapshot(),'GET');
  app.api('/api/preferences',async data=>{try{return await preferences.set(data);}catch{return new Response(JSON.stringify({error:'Language preference could not be saved'}),{status:400,contentType:'application/json'});}},'POST');
  app.api('/api/pricing',()=>pricingStore.snapshot(),'GET');
  app.api('/api/pricing',async data=>{try{return await pricingStore.handleAction(data);}catch(e){return new Response(JSON.stringify({ok:false,error:e?.message||'Pricing update failed'}),{status:400,contentType:'application/json'});}},'POST');
  app.api('/api/quota',async data=>{try{return await handleQuotaAction(data);}catch(e){return new Response(JSON.stringify({ok:false,error:e?.message||'Quota recalibration failed'}),{status:400,contentType:'application/json'});}},'POST');
  app.api('/api/update',async()=>{await updater.load();return updater.snapshot();},'GET');
  app.api('/api/update',async data=>{try{return await updater.handleAction(data);}catch(e){return new Response(JSON.stringify({ok:false,error:e?.message||'Update action failed'}),{status:400,contentType:'application/json'});}},'POST');
  app.run();
  integration.start();
  keepAlive.start();
  void pricingStore.refreshLive().catch(()=>{});
  void store.snapshot().then(()=>usage.sync()).catch(()=>{});
  let updateInitTimer=null,updateLoopTimer=null;
  const shutdown=async()=>{
    clearTimeout(updateInitTimer);clearInterval(updateLoopTimer);
    keepAlive.stop();
    const exitTimer=setTimeout(()=>process.exit(0),2000);exitTimer.unref();
    await integration.stop();ownership.stop();process.exit(0);
  };
  onUpdateShutdown=shutdown;
  updateInitTimer=setTimeout(()=>{void updater.check({autoApply:true}).catch(()=>{});},10000);
  updateInitTimer.unref?.();
  updateLoopTimer=setInterval(()=>{void updater.check({autoApply:true}).catch(()=>{});},6*3600*1000);
  updateLoopTimer.unref?.();
  ownership.watch(shutdown);
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => {
    void shutdown();
  });
} else {
  // A dependency-free local preview uses the same collector and frontend.
  const port = Number(process.env.AG_PULSE_PORT || 17891);
  const server = createServer(async (req, res) => {
    const host = req.headers.host || '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { res.writeHead(403); res.end(); return; }
    const url = new URL(req.url, `http://${host}`);
    if (url.pathname === '/api/preferences') {
      const sameOrigin=req.headers.origin===`http://${host}`;
      if(req.headers.origin&&!sameOrigin){res.writeHead(403);res.end();return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
      if(req.method==='GET'){res.end(JSON.stringify(await preferences.snapshot()));return;}
      if(req.method==='POST'&&sameOrigin&&String(req.headers['content-type']).startsWith('application/json')){
        let body='';
        try {for await(const chunk of req){body+=chunk;if(body.length>1024)throw new Error('Preference payload too large');}
          res.end(JSON.stringify(await preferences.set(JSON.parse(body))));
        }catch{res.writeHead(400);res.end(JSON.stringify({error:'Language preference could not be saved'}));}
        return;
      }
      res.writeHead(405);res.end();return;
    }
    if (url.pathname === '/api/pricing') {
      const sameOrigin=req.headers.origin===`http://${host}`;
      if(req.headers.origin&&!sameOrigin){res.writeHead(403);res.end();return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
      if(req.method==='GET'){res.end(JSON.stringify(await pricingStore.snapshot()));return;}
      if(req.method==='POST'&&sameOrigin&&String(req.headers['content-type']).startsWith('application/json')){
        let body='';
        try {for await(const chunk of req){body+=chunk;if(body.length>4096)throw new Error('Pricing payload too large');}
          res.end(JSON.stringify(await pricingStore.handleAction(JSON.parse(body))));
        }catch(e){res.writeHead(400);res.end(JSON.stringify({ok:false,error:e?.message||'Pricing update failed'}));}
        return;
      }
      res.writeHead(405);res.end();return;
    }
    if (url.pathname === '/api/quota') {
      const sameOrigin=req.headers.origin===`http://${host}`;
      if(req.headers.origin&&!sameOrigin){res.writeHead(403);res.end();return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
      if(req.method==='POST'&&sameOrigin&&String(req.headers['content-type']).startsWith('application/json')){
        let body='';
        try {for await(const chunk of req){body+=chunk;if(body.length>1024)throw new Error('Quota payload too large');}
          res.end(JSON.stringify(await handleQuotaAction(JSON.parse(body))));
        }catch(e){res.writeHead(400);res.end(JSON.stringify({ok:false,error:e?.message||'Quota recalibration failed'}));}
        return;
      }
      res.writeHead(405);res.end();return;
    }
    if (url.pathname === '/api/update') {
      const sameOrigin=req.headers.origin===`http://${host}`;
      if(req.headers.origin&&!sameOrigin){res.writeHead(403);res.end();return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
      if(req.method==='GET'){await updater.load();res.end(JSON.stringify(updater.snapshot()));return;}
      if(req.method==='POST'&&sameOrigin&&String(req.headers['content-type']).startsWith('application/json')){
        let body='';
        try {for await(const chunk of req){body+=chunk;if(body.length>1024)throw new Error('Update payload too large');}
          res.end(JSON.stringify(await updater.handleAction(JSON.parse(body))));
        }catch(e){res.writeHead(400);res.end(JSON.stringify({ok:false,error:e?.message||'Update action failed'}));}
        return;
      }
      res.writeHead(405);res.end();return;
    }
    if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (url.pathname === '/api/metrics') {
      if (req.headers.origin && req.headers.origin !== `http://${host}`) { res.writeHead(403); res.end(); return; }
      try { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(await metrics({ conversationId: url.searchParams.get('conversationId'), force: url.searchParams.get('force') === '1', preferCached: url.searchParams.get('preferCached') === '1', sessionOnly: url.searchParams.get('sessionOnly') === '1', forceSession: url.searchParams.get('forceSession') === '1' }))); }
      catch { res.writeHead(500); res.end('{"error":"数据暂时不可用"}'); }
      return;
    }
    if (url.pathname === '/api/integration') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ...integration.health, keepAlive: keepAlive.snapshot() })); return; }
    if (url.pathname === '/preload.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('// Standalone preview: no host bridge.'); return; }
    if(url.pathname==='/i18n.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(i18nModule());return;}
    if(url.pathname==='/theme.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(themeModule());return;}
    if(url.pathname==='/theme.css'){res.writeHead(200,{'Content-Type':'text/css; charset=utf-8'});res.end(themeCss());return;}
    if(url.pathname==='/inline-widget.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(inlineSource());return;}
    if(url.pathname==='/app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(panelAppSource());return;}
    if(url.pathname.startsWith('/toolbar-preview')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(readFileSync(join(HERE,'toolbar-preview.html')));return;}
    const file = staticFiles[url.pathname];
    if (!file) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8` }); res.end(url.pathname==='/'?panelPageSource():readFileSync(join(HERE, file[0])));
  });
  server.listen(port, '127.0.0.1', () => console.log(`Antigravity Dashboard: http://127.0.0.1:${port}`));
}
