import test from 'node:test';import assert from 'node:assert/strict';import {handle} from './worker.mjs';
const base='https://example.test';
test('static and data same-origin, no unauthorized routes or incorrect games',async()=>{
 const r=await handle(new Request(base+'/upper-tv/virtual-playing-surface-review-v2.html'));assert.equal(r.status,200);assert.match(await r.text(),/upper-summary-feed\.mjs/);
 for(const p of ['virtual-playing-surface-model-v2.mjs','football-personnel.js','upper-summary-feed.mjs'])assert.equal((await handle(new Request(base+'/upper-tv/'+p))).status,200);
 for(const l of ['nba','cbb','wnba']){const f=await handle(new Request(base+'/upper-tv/summary/'+l+'/123456'),async u=>{assert.match(u,/espn\.com/);return Response.json({header:{id:'123456',competitions:[{status:{type:{state:'pre'}}}]}})});assert.equal(f.status,200);assert.equal((await f.json()).header.id,'123456')}
 assert.equal((await handle(new Request(base+'/upper-tv/summary/cbb/123456'),async()=>Response.json({header:{id:'999999',competitions:[{status:{type:{state:'pre'}}}]}}))).status,503);
 for(const p of ['/upper-tv/summary/nfl/123456','/upper-tv/summary/nba/123456?url=https://example.com','/upper-tv/constructor'])assert.equal((await handle(new Request(base+p))).status,404);
 assert.equal((await handle(new Request(base+'/health',{method:'POST'}))).status,405);
});

test('falls back to a fresh exact-event room snapshot when ESPN is unavailable',async()=>{
 const r=await handle(new Request(base+'/upper-tv/summary/cbb/123456'),async url=>{
  if(url.includes('site.api.espn.com'))return new Response('',{status:403});
  if(url.includes('workers.dev'))return Response.json({ok:true,league:'cbb',event:'123456',serverNow:20000,snapshotValidatedAt:19000,latestSeq:19000,snapshots:[{seq:19000,summary:{header:{id:'123456',competitions:[{status:{type:{state:'post'}}}]},boxscore:{players:[]}}}]});
  throw Error('unexpected source');
 });
 assert.equal(r.status,200);assert.equal((await r.json()).header.id,'123456');
});

test('public read-only script transport supports old browsers and rejects injected callbacks',async()=>{const req=new Request(base+'/upper-tv/summary/cbb/123456?callback=__upperSummary_test');const r=await handle(req,async()=>Response.json({header:{id:'123456',competitions:[{status:{type:{state:'pre'}}}]}}));assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/javascript/);assert.match(await r.text(),/^__upperSummary_test\(\{/);assert.equal((await handle(new Request(base+'/upper-tv/summary/cbb/123456?callback=alert(1)'))).status,404);assert.equal((await handle(new Request(base+'/health'))).headers.get('access-control-allow-origin'),'https://broncos5523.github.io')});
