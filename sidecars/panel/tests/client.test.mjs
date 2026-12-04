import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {AntigravityClient,serverFromDiscovery} from '../client.mjs';

async function fixture(t){
 const state={scans:0,now:100000,status:404,body:'{}',requests:0};
 const server=createServer((req,res)=>{state.requests++;req.resume();res.writeHead(state.status,{'Content-Type':'application/json'});res.end(state.body);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections?.();return new Promise(r=>server.close(r));});
 state.port=server.address().port;state.pid=42;
 const client=new AntigravityClient({now:()=>state.now,paths:()=>({log:'fixture'}),readLog:async()=>`listening on random port at ${state.port} for HTTP\n`,
  processes:async()=>{state.scans++;return [{ProcessId:state.pid,CommandLine:'language_server --standalone --csrf_token=fixture',Ports:[state.port]}];}});
 return {client,state,server};
}

test('unavailable history and malformed RPC replies never invalidate a healthy endpoint',async t=>{
 const {client,state}=await fixture(t);
 for(const status of [400,404,409,429,500,503]){
  state.status=status;
  for(let i=0;i<3;i++)await assert.rejects(client.call('GetCascadeTrajectory',{cascadeId:'missing'}));
 }
 state.status=200;state.body='{broken';await assert.rejects(client.call('GetCascadeTrajectory'));
 state.body='{}';assert.deepEqual(await client.call('GetUserStatus'),{});
 assert.equal(state.scans,1,'Conversation/protocol failures must not spawn another process scan');
 assert.equal(state.requests,20,'Application failures are not blindly retried');
 assert.ok(client.server);
});

test('ordinary RPC JSON errors never expose a private response fragment',async t=>{
 const {client,state}=await fixture(t);state.status=200;state.body='{"private":"DO_NOT_DISCLOSE" invalid}';
 await assert.rejects(client.call('GetUserStatus'),error=>error.message==='Antigravity 接口返回了无法解析的数据');
 state.body='{}';assert.deepEqual(await client.call('GetUserStatus'),{});assert.equal(state.scans,1);
});

test('cold-start discovery failures coalesce and back off while the backend starts',async()=>{
 let now=0,scans=0,ready=false;
 const client=new AntigravityClient({now:()=>now,paths:()=>({log:'fixture'}),readLog:async()=> 'listening on random port at 1234 for HTTP\n',
  processes:async()=>{scans++;return ready?[{ProcessId:42,CommandLine:'language_server --standalone --csrf_token=fixture',Ports:[1234]}]:[];}});
 await Promise.allSettled(Array.from({length:20},()=>client.discover()));assert.equal(scans,1);
 for(let i=0;i<20;i++)await assert.rejects(client.discover());assert.equal(scans,1);
 now=3000;await assert.rejects(client.discover());assert.equal(scans,2);
 now=4000;ready=true;await assert.rejects(client.discover());assert.equal(scans,2);
 now=9000;assert.equal((await client.discover()).pid,42);assert.equal(scans,3);
});

test('authorization failures have a cooldown, then rediscover without disabling the plugin',async t=>{
 const {client,state}=await fixture(t);state.status=401;
 for(let i=0;i<10;i++)await assert.rejects(client.call('GetUserStatus'));
 assert.equal(state.scans,1);assert.equal(state.requests,1);
 state.now+=3000;state.status=200;
 assert.deepEqual(await client.call('GetUserStatus'),{});assert.equal(state.scans,2);
});

test('a refused old port rediscovers a restarted backend once, without toggling the plugin',async t=>{
 const {client,state,server}=await fixture(t);state.status=200;
 await client.call('GetUserStatus');assert.equal(state.scans,1);
 server.closeAllConnections?.();
 await new Promise(r=>server.close(r));
 const replacement=createServer((req,res)=>{req.resume();res.end('{}');});
 await new Promise(r=>replacement.listen(0,'127.0.0.1',r));t.after(()=>{replacement.closeAllConnections?.();return new Promise(r=>replacement.close(r));});
 state.port=replacement.address().port;state.pid=43;state.now+=3000;
 assert.deepEqual(await client.call('GetUserStatus'),{});
 assert.equal(client.server.pid,43);assert.equal(state.scans,2);
});

test('sidecar env credentials authenticate 2.34+ standalone processes without CLI --csrf_token when port matches live PID',async t=>{
 const log='listening on random port at 51290 for HTTPS (gRPC)\nlistening on random port at 51291 for HTTP\n';
 const proc=[{ProcessId:41052,CommandLine:'language_server.exe --standalone --override_ide_version 2.34.0 --read_host_bridge_token_from_stdin',Ports:[51290,51291]}];
 // Matches when ANTIGRAVITY_LS_ADDRESS points to the HTTPS port of the same live process
 assert.deepEqual(serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'https://127.0.0.1:51290',ANTIGRAVITY_CSRF_TOKEN:'sidecar-tok'}),{port:51291,csrf:'sidecar-tok',pid:41052});
 assert.deepEqual(serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'127.0.0.1:51291',ANTIGRAVITY_CSRF_TOKEN:'sidecar-tok'}),{port:51291,csrf:'sidecar-tok',pid:41052});
 // Rejects stale sidecar env token whose port does not belong to the live language_server PID
 assert.throws(()=>serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'127.0.0.1:49999',ANTIGRAVITY_CSRF_TOKEN:'stale-tok'}),/本地检测凭据/);
 // Rejects non-loopback address
 assert.throws(()=>serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'http://example.com:51291',ANTIGRAVITY_CSRF_TOKEN:'sidecar-tok'}),/本地检测凭据/);
 // Falls back to verified loopback HTTP env port when log is unavailable
 const server=createServer((req,res)=>{assert.equal(req.headers['x-codeium-csrf-token'],'env-tok');req.resume();res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections?.();return new Promise(r=>server.close(r));});
 const port=server.address().port;
 const client=new AntigravityClient({
  paths:()=>({logCandidates:['missing-log']}),
  readLog:async()=>{throw Object.assign(new Error('ENOENT'),{code:'ENOENT'});},
  processes:async()=>[{ProcessId:99,CommandLine:'language_server.exe --standalone',Ports:[port]}],
  env:{ANTIGRAVITY_LS_ADDRESS:`127.0.0.1:${port}`,ANTIGRAVITY_CSRF_TOKEN:'env-tok'},
 });
 assert.deepEqual(await client.call('GetUserStatus'),{ok:true});
});

test('elevated language_server with hidden CommandLine authenticates via verified sidecar env and reports permission error without token',()=>{
 const log='listening on random port at 57342 for HTTPS (gRPC)\nlistening on random port at 57343 for HTTP\n';
 const rows=[
  {ProcessId:56984,CommandLine:null,Ports:[57342,57343]},
  {ProcessId:10001,CommandLine:null,Ports:[41111]},
 ];
 assert.deepEqual(
  serverFromDiscovery(log,rows,{ANTIGRAVITY_LS_ADDRESS:'https://127.0.0.1:57342',ANTIGRAVITY_CSRF_TOKEN:'elevated-tok'}),
  {port:57343,csrf:'elevated-tok',pid:56984},
 );
 assert.throws(
  ()=>serverFromDiscovery(log,[{ProcessId:56984,CommandLine:null,Ports:[57342,57343]}],{}),
  /管理员权限/,
 );
});

test('Winsock LSP / Proxifier empty socket ownership falls back via cross-verified sidecar env and active log',()=>{
 const log=[
  'I1204 12:22:14.100000 1 server.go:1407] Language server listening on random port at 62699 for HTTPS (gRPC)',
  'I1204 12:22:14.100500 1 server.go:1415] Language server listening on random port at 62700 for HTTP',
  'I1204 12:22:16.309255 594 gateway.go:191] Sidecar antigravity-pulse/panel gateway listening on 127.0.0.1:62703, proxying to loopback port 62701',
 ].join('\n');
 const proc=[{
  ProcessId:24920,
  CommandLine:'language_server.exe --standalone --override_ide_version 2.38.0 --enable_sidecars --host_bridge_url=http://127.0.0.1:61115 --read_host_bridge_token_from_stdin',
  Ports:[],
 }];
 assert.deepEqual(
  serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'https://127.0.0.1:62699',ANTIGRAVITY_CSRF_TOKEN:'lsp-tok',ANTIGRAVITY_SIDECAR_WEB_PORT:'62701'}),
  {port:62700,csrf:'lsp-tok',pid:24920},
 );
 assert.deepEqual(
  serverFromDiscovery(log,proc,{ANTIGRAVITY_CSRF_TOKEN:'lsp-tok',ANTIGRAVITY_SIDECAR_WEB_PORT:'62701'}),
  {port:62700,csrf:'lsp-tok',pid:24920},
 );
 assert.throws(
  ()=>serverFromDiscovery(log,proc,{ANTIGRAVITY_LS_ADDRESS:'https://127.0.0.1:49999',ANTIGRAVITY_CSRF_TOKEN:'stale-tok',ANTIGRAVITY_SIDECAR_WEB_PORT:'59999'}),
  /接口启动/,
 );
});
