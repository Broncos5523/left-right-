import test from 'node:test';import assert from 'node:assert/strict';import {route,approvedAsset,scenes,sides} from '../upper-board-route-review.mjs';
test('seven leagues restore exact existing review routes',()=>{for(const league of ['NFL','NCAAF','NHL','NBA','WNBA','NCAAB','MLB'])for(const side of sides){const r=route({type:'analytics',league,eventId:'123456789'},null,null,side);assert.equal(r.mode,'sports');assert.equal(r.url,side==='top-left'?'stadium-seven-league-no-crop-review.html':'top-right-surface-router-review-v2.html')}});
test('five static scenes and paired GTA assignments',()=>{for(const scene of scenes.filter(x=>x!=='gta6'))for(const side of sides)assert.equal(route({type:'scene-artwork',scene,screen:'landscape-32',transitionId:'scene-123456789',transitionAt:1000},null,null,side).scene,scene);const map={type:'gta-map',map:'leonida',updatedAt:1000},wing={type:'gta-gallery',view:'random',updatedAt:1000};assert.equal(route(map,wing,wing,'top-left').scene,'gta6');assert.equal(route(map,wing,{...wing,updatedAt:999},'top-left').mode,'wait')});
test('pending, wrong-side, non-landscape and wrong hash assets rejected',()=>{const scene='play-madden',side='top-left',a={status:'approved',path:'assets/scenes/play-madden/upper-left.png',width:1920,height:1080,sha256:'a'.repeat(64)},cat=v=>({scenes:{[scene]:{[side]:v}}});assert.equal(approvedAsset(cat(a),scene,side),a);for(const v of [{...a,status:'pending'},{...a,height:1920},{...a,path:'assets/scenes/play-madden/upper-right.png'},{...a,sha256:'bad'}])assert.equal(approvedAsset(cat(v),scene,side),null)});

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
function fileDimensions(b){
 if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return [b.readUInt32BE(16),b.readUInt32BE(20)];
 assert.equal(b.readUInt16BE(0),0xffd8);
 for(let i=2;i+8<b.length;){
  assert.equal(b[i],0xff);const marker=b[i+1],len=b.readUInt16BE(i+2);
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))return [b.readUInt16BE(i+7),b.readUInt16BE(i+5)];
  if(marker===0xda||len<2)break;i+=len+2;
 }
 assert.fail('Missing JPEG frame dimensions');
}
test('all 12 approved slots match the checked-in artwork bytes and dimensions',()=>{
 const catalog=JSON.parse(readFileSync(new URL('../review-data/upper-scene-artwork-v1.json',import.meta.url),'utf8'));const paths=new Set();
 for(const scene of scenes)for(const side of sides){
  const a=approvedAsset(catalog,scene,side);assert.ok(a,scene+' '+side);assert.ok(!paths.has(a.path),a.path);paths.add(a.path);
  const b=readFileSync(new URL('../'+a.path,import.meta.url));assert.equal(createHash('sha256').update(b).digest('hex'),a.sha256,a.path);
  assert.deepEqual(fileDimensions(b),[a.width,a.height],a.path);
 }
 assert.equal(paths.size,12);
});

// Guard the isolated receiver's approved timing contract, independent of legacy boards.
test('upper takeover engine uses a single eight-second event window',()=>{
 const source=readFileSync(new URL('../upper-takeover-engine-review.js',import.meta.url),'utf8');
 assert.match(source,/const fullDuration=8000;/);
 assert.equal((source.match(/\bconst fullDuration\s*=/g)||[]).length,1);
 assert.match(source,/Math\.min\(fullDuration,Math\.max\(0,start\+fullDuration-Date\.now\(\)\)\)/);
});

import {runInNewContext} from 'node:vm';
test('unapproved secondary logo never reports a successful upper-right mount',()=>{
 const window={ManCaveUpperSide:'top-right',ManCaveUpperGame:{league:'nfl'},ManCaveUpperBranding:{teams:[{league:'NFL',id:'DEN',cry:'BRONCOS COUNTRY',primaryLogo:'https://example.test/primary.png',secondaryLogo:'https://example.test/secondary.png',status:'image-inspected-review-only'}]},ManCaveTouchdownFX:{teams:{DEN:['Denver','FB4F14','002244']}}};
 runInNewContext(readFileSync(new URL('../upper-takeover-render-review.js',import.meta.url),'utf8'),{window});
 assert.equal(window.ManCaveUpperFX.mount({},'wing',{abbr:'DEN',logo:'https://example.test/primary.png',kind:'touchdown'},8000,{}),null);
 const engine=readFileSync(new URL('../upper-takeover-engine-review.js',import.meta.url),'utf8');
 assert.ok(engine.indexOf("if(typeof remove!=='function')")<engine.indexOf('showing=true;lastEvent=record.id'));
 assert.match(engine,/diag\('withheld',record/);
});

test('upper manual test uses existing assignment, silent eight-second overlay and live priority',async()=>{
 const source=readFileSync(new URL('../upper-takeover-test-review.js',import.meta.url),'utf8');
 const clock=1700000000000,callbacks=new Map(),mounts=[],badges=[];let seq=0,busy=false,removed=0;
 const body={append(b){badges.push(b)}},document={body,getElementById:()=>({hidden:false}),createElement:()=>({style:{},remove(){removed++}})};
 const window={ManCaveUpperGame:{league:'nhl',event:'123456789'},ManCaveTakeoverTest:{assignmentKey:v=>String(v?.eventId),supports:(l,e)=>l==='nhl'&&['goal','pp','hat'].includes(e),serverNow:()=>clock,label:(l,e)=>e},ManCaveGameDayFX:{getState:()=>({showing:busy})},ManCaveUpperFX:{mount:(host,k,e,d,o)=>{mounts.push({e,d,o});return ()=>removed++}},addEventListener(){}};
 runInNewContext(source,{window,document,Date:{now:()=>clock},setTimeout:(fn,ms)=>{const id=++seq;callbacks.set(id,{fn,ms});return id},clearTimeout:id=>callbacks.delete(id)});
 const adapter=window.ManCaveUpperManualFX;
 const command=(id,eventId='123456789')=>({type:'analytics',eventId:'123456789',fxTest:{id,league:'nhl',effect:'hat',eventId,at:clock,expires:clock+20000}});
 const fire=()=>{const [id,record]=callbacks.entries().next().value;callbacks.delete(id);record.fn()};
 await adapter.receive(command('invalid-test','987654321'));assert.equal(callbacks.size,0);
 await adapter.receive(command('valid-test-1'));assert.equal(adapter.testReceipt().stage,'scheduled');fire();
 assert.equal(mounts.length,1);assert.equal(mounts[0].e.special,'hat');assert.equal(mounts[0].d,8000);assert.match(badges[0].textContent,/TEST ONLY/);
 assert.equal(adapter.testReceipt().stage,'mounted');adapter.cancel();assert.equal(removed,2);assert.equal(callbacks.size,0);
 busy=true;await adapter.receive(command('valid-test-2'));fire();assert.equal(adapter.testReceipt().stage,'live-busy');assert.equal(mounts.length,1);
 busy=false;window.ManCaveUpperFX.mount=()=>null;await adapter.receive(command('valid-test-3'));fire();assert.equal(adapter.testReceipt().stage,'branding-unavailable');
 window.ManCaveStaticScene=true;await adapter.receive(command('valid-test-4'));assert.equal(callbacks.size,0);
});
