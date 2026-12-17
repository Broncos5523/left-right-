import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {route,approvedAsset,scenes,sides} from '../upper-board-route-review.mjs';
const require=createRequire(import.meta.url);
const {createServer,normalizeAssignment,localScene,fxPage,followPage}=require('../upper-tv-gateway-consolidated-preview.cjs');
const catalog=JSON.parse(await readFile(new URL('../review-data/upper-scene-artwork-v1.json',import.meta.url),'utf8'));
const id='401921737',sports=['NFL','CFB','NBA','CBB','WNBA','NHL','MLB'];
for(const league of sports)for(const side of sides)test('route '+league+' '+side,()=>{const r=route({type:'analytics',league,eventId:id},null,null,side);assert.equal(r.mode,'sports');assert.equal(r.event,id);assert.equal(r.league,league)});
for(const scene of scenes)for(const side of sides)test('approved artwork bytes '+scene+' '+side,async()=>{const a=approvedAsset(catalog,scene,side);assert.ok(a);const bytes=await readFile(new URL('../'+a.path,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.sha256);if(a.bytes)assert.equal(bytes.length,a.bytes)});
test('local seven-sport routing is opt-in and exact-game validated',async()=>{
 let selected={type:'analytics',league:'NFL',eventId:id},upstream=[];
 const request=async(url)=>{upstream.push(url);return {body:Buffer.from(JSON.stringify({header:{id}})),type:'application/json'}};
 for(const enabled of [false,true]){
 const server=createServer({readAssignment:async()=>normalizeAssignment(selected),request,allowIntegrated:true,allowFootballPreview:enabled,accept:()=>true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;
 for(const league of sports){selected={type:'analytics',league,eventId:id};const a=await (await fetch(base+'/assignment')).json();const local=['NBA','CBB','WNBA'].includes(league)||enabled&&['NFL','CFB','MLB','NHL'].includes(league);assert.equal(a.mode,local?'sports':'integrated');const res=await fetch(base+'/summary?league='+league+'&event='+id);assert.equal(res.status,local?200:400);if(local)assert.equal((await res.json()).header.id,id);}
 assert.equal((await fetch(base+'/summary?league=NBA&event=99999999')).status,502);
 assert.equal((await fetch(base+'/assignment',{method:'POST'})).status,403);
 }finally{await new Promise(r=>server.close(r))}
 }
});

test('local scene routes match approved integrated scene rules',()=>{
 for(const scene of scenes){const a=scene==='gta6'?{type:'gta-map',map:'leonida',updatedAt:100}:{type:'scene-artwork',scene,screen:'landscape-32',transitionId:'scene-abcdefgh',transitionAt:100};const wing={type:'gta-gallery',view:'random',updatedAt:100};const expected=route(a,wing,wing,'top-right');assert.deepEqual(localScene(a,wing,wing),expected);}
 assert.equal(localScene({type:'gta-map',map:'leonida',updatedAt:100},{type:'gta6',updatedAt:100},{type:'gta6',updatedAt:101}),null);
 assert.equal(localScene({type:'scene-artwork',scene:'watch-wwe',screen:'landscape-32'}),null);
});
test('local scene art verifies bytes, rejects altered and unknown artwork; validates NHL bundles',async()=>{
 let corrupt=false,wrongGame=false;
 const fixture={espnId:id,nhlId:'2026020498',source:'nhl-official',observedAt:Date.now(),play:{id:'2026020498',plays:[]},box:{id:'2026020498',playerByGameStats:{}},rail:{teamGameStats:[]}};
 const request=async url=>{
 if(url.includes('/nhl-official/')||url.includes('/espn/'))return {body:Buffer.from(JSON.stringify({...fixture,espnId:wrongGame?'99999999':id}))};
 const path=new URL(url).pathname.split('/').slice(4).join('/');
 const body=await readFile(new URL('../'+path,import.meta.url));
 return {body:corrupt&&path.includes('upper-right.')?Buffer.from('altered'):body};
 };
 const server=createServer({request,allowFootballPreview:true,allowLocalScenes:true,accept:()=>true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;
 corrupt=true;assert.equal((await fetch(base+'/scene-art?scene=watch-wwe')).status,502);corrupt=false;
 for(const scene of scenes){const r=await fetch(base+'/scene-art?scene='+scene);assert.equal(r.status,200);assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),catalog.scenes[scene]['top-right'].sha256);}
 assert.equal((await fetch(base+'/scene-art?scene=unknown')).status,400);
 assert.equal((await fetch(base+'/nhl-bundle?event='+id)).status,200);wrongGame=true;assert.equal((await fetch(base+'/nhl-bundle?event='+id)).status,502);
 }finally{await new Promise(r=>server.close(r))}
});

test('shared clock and event journal preserve original release times and reject mismatched games',async()=>{
 const now=Date.now(),fixture={ok:true,league:'nfl',event:id,serverNow:now,snapshotValidatedAt:now,snapshots:[{seq:now,releaseAt:now+6500,summary:{header:{id}}}]};let wrong=false;const requests=[];
 const request=async url=>{requests.push(url);return {body:Buffer.from(JSON.stringify(url.endsWith('/clock')?{serverNow:now}:wrong?{...fixture,event:'99999999'}:fixture))}};
 const server=createServer({request,allowFootballPreview:true,accept:()=>true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+server.address().port;
 assert.deepEqual(await (await fetch(base+'/shared-clock')).json(),{serverNow:now});
 const url=base+'/shared-feed?league=nfl&event='+id+'&since=0';
 assert.deepEqual(await (await fetch(url)).json(),fixture);
 assert.equal(requests.at(-1),'https://man-cave-room-feed.broncos5523.workers.dev/feed/nfl/'+id+'?since=0');
 wrong=true;assert.equal((await fetch(url)).status,502);
 assert.equal((await fetch(base+'/shared-feed?league=other&event='+id)).status,400);
 }finally{await new Promise(r=>server.close(r))}
});

test('FX opt-in wrapper preserves approved renderer and uses controller-driven settings',()=>{
 const page=fxPage();assert.notEqual(page,followPage);
 for(const path of ['live-sync-v1.js','shared-sports-sync-v1.js','touchdown-fx-v1.js','nhl-goal-fx-v1.js','upper-takeover-render-review.js','upper-takeover-engine-review.js'])assert.ok(page.includes('src="/'+path+'"'));
 assert.ok(page.includes('syncFX(a);if(a.mode'));
 assert.ok(page.includes('window.ManCaveStaticScene=a.mode!=="sports"'));
 assert.ok(page.includes('window.ManCaveSync?.configure(a.fx.liveSync)'));
 assert.ok(page.includes('virtual-playing-surface-review-v2.html'));
 assert.ok(page.includes('review-data/takeover-branding-manifest-v1.json'));
 assert.ok(!followPage.includes('upper-takeover-engine-review.js'));
 for(const m of page.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(m[1]));
});

test('temporary primary-logo policy preserves rally cries and does not invent missing slogans',async()=>{
 const source=await readFile(new URL('../upper-takeover-render-review.js',import.meta.url),'utf8');
 const window={};new Function('window',source)(window);
 const select=window.ManCaveUpperFX.selectBranding;
 const manifest=JSON.parse(await readFile(new URL('../review-data/takeover-branding-manifest-v1.json',import.meta.url),'utf8'));
 for(const row of manifest.teams){
  const b={row,logo:row.primaryLogo};
  const right=select('top-right',b,'touchdown',{abbr:row.id});
  assert.equal(right.logo,row.primaryLogo);assert.equal(right.headline,row.cry||row.name);
  assert.equal(select('top-left',b,'touchdown',{}).headline,'TOUCHDOWN');
 }
 const logo='https://a.espncdn.com/i/teamlogos/nfl/500/den.png';
 assert.deepEqual(select('top-right',{logo},'touchdown',{abbr:'DEN'}),{logo,headline:'DEN'});
});

test('local receiver carries controller manual test adapter and invokes it after board selection',()=>{
 const page=fxPage();
 for(const path of ['takeover-test-v1.js','upper-takeover-test-review.js'])assert.ok(page.includes('src="/'+path+'"'));
 assert.ok(page.includes('window.ManCaveUpperCurrentAssignment=a.assignment||null'));
 assert.ok(page.includes('window.ManCaveUpperManualFX.receive(window.ManCaveUpperCurrentAssignment)'));
 assert.ok(page.includes('window.ManCaveUpperManualFX?.cancel()'));
 for(const m of page.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(m[1]));
});

test('football midfield image uses LAN proxy with old SVG compatibility and failure fallback',async()=>{
 const src=await readFile(new URL('../upper-football-dark-turf-live-review.html',import.meta.url),'utf8');
 const server=createServer({allowFootballPreview:true,accept:()=>true,request:async()=>({body:Buffer.from(src)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/upper-football-dark-turf-live-review.html');
 assert.equal(res.status,200);const html=await res.text();
 assert.ok(html.includes('function localImage(u)'));
 assert.ok(html.includes('localImage(team.logo)'));
 assert.ok(html.includes("setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',url)"));
 assert.ok(html.includes("mark.addEventListener('error'"));
 assert.ok(html.includes("visibility:'hidden'"));
 }finally{await new Promise(r=>server.close(r))}
});
