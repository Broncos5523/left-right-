import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const sharedCode=fs.readFileSync(new URL('../shared-sports-sync-v1.js',import.meta.url),'utf8');
const realtimeCode=fs.readFileSync(new URL('../realtime-nfl-feed-v1.js',import.meta.url),'utf8');
const event='401999128',epoch=1800000000000;
const record=(seq=epoch)=>({seq,releaseAt:seq+6500,summary:{header:{id:event,
 competitions:[{status:{type:{state:'in'}}}]},plays:[]}});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function receiver({skew=0,rtt=40,sourceDelay=0,query='?feed=cloudflare'}={}){
 let now=epoch+skew,latest=record(),timerId=0,calls=0,offline=false,reset=false;
 const timers=new Map(),listeners=new Map(),packets=[],statuses=[],sockets=[];
 class Clock extends Date{static now(){return now}}
 class Source{constructor(url){this.url=url;this.listeners={};sockets.push(this)}addEventListener(name,fn){this.listeners[name]=fn}close(){this.closed=true}}
 const window={addEventListener:(name,fn)=>listeners.set(name,fn),dispatchEvent(){}};
 const context={window,location:{search:query},URLSearchParams,AbortController,DOMException,
  Date:Clock,EventSource:Source,document:{getElementById:()=>null},console,
  setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},
  clearTimeout:id=>timers.delete(id),
  fetch:async url=>{
   calls++; const start=now;now+=rtt;
   if(offline)throw Error('source offline');
   if(new URL(url).pathname==='/clock')return {ok:true,json:async()=>({serverNow:(start+now)/2-skew})};
   now+=sourceDelay;
   const since=Number(new URL(url).searchParams.get('since')||0);
   const d={ok:true,league:'nba',event,serverNow:(start+now)/2-skew,
    latestSeq:latest.seq,snapshotValidatedAt:(start+now)/2-skew,
    pollAfterMs:4000,reset,baseline:!since||reset,provider:{mode:'primary',fastEvents:false},
    snapshots:!since||reset||latest.seq>since?[latest]:[]};
   return {ok:true,json:async()=>structuredClone(d)};
  }};
 vm.createContext(context);vm.runInContext(sharedCode,context);vm.runInContext(realtimeCode,context);
 const api=window.ManCaveRealtimeFeed,shared=window.ManCaveSharedSports;
 const subscribe=()=>api.subscribe('nba',event,p=>packets.push(p),(state)=>statuses.push(state));
 async function runTimer(ms){
  const found=[...timers].find(([,timer])=>timer.ms===ms);
  assert.ok(found,'expected timer '+ms+'; found '+JSON.stringify([...timers.values()].map(t=>t.ms)));
  timers.delete(found[0]);now+=ms;await found[1].fn();await settle();
 }
 return {api,shared,subscribe,packets,statuses,sockets,timers,runTimer,
  calls:()=>calls,latest:()=>latest,
  set:value=>{latest=value;},offline:value=>{offline=value;},reset:value=>{reset=value;},
  pagehide:()=>listeners.get('pagehide')?.()};
}

test('three differently clocked screens receive one shared release deadline',async()=>{
 const deadlines=[];
 for(const [skew,rtt] of [[0,40],[1200,180],[-800,450]]){
  const h=receiver({skew,rtt});h.subscribe();h.subscribe();await settle();
  assert.equal(h.calls(),2);assert.equal(h.sockets.length,0);
  assert.equal(h.packets.length,2);assert.equal(h.packets[0].recoveryBaseline,true);
  deadlines.push(h.packets[0].localReleaseAt-skew);
  assert.equal(h.api.diagnostics().sourceTransport,'cloudflare-shared-json');
  assert.equal(h.api.diagnostics().clockRttMs,rtt);
  assert.equal(h.api.health('nba',event),'push');
 }
 assert.equal(new Set(deadlines).size,1);assert.equal(deadlines[0],epoch+6500);
});

test('board and effect consumers coalesce network reads and new plays deliver once',async()=>{
 const h=receiver();h.subscribe();await settle();
 await h.shared.snapshot('nba',event);await h.shared.journal('nba',event);
 assert.equal(h.calls(),2);
 const next=record(epoch+4000);next.summary.plays=[{id:event+'123'}];h.set(next);
 await h.runTimer(4000);
 assert.equal(h.calls(),3);assert.equal(h.packets.length,2);
 assert.equal(h.packets[1].recoveryBaseline,undefined);
 await h.shared.snapshot('nba',event);assert.equal(h.calls(),3);
 await h.runTimer(4000);assert.equal(h.packets.length,2);
});

test('unchanged data stays healthy without replaying any snapshot',async()=>{
 const h=receiver();h.subscribe();await settle();
 await h.runTimer(4000);await h.runTimer(4000);
 assert.equal(h.calls(),4);assert.equal(h.packets.length,1);
 assert.equal(h.api.health('nba',event),'push');
});

test('a slow sports provider cannot skew the separate display clock',async()=>{
 for(const sourceDelay of [0,2400,6000]){
  const h=receiver({skew:1200,sourceDelay});h.subscribe();await settle();
  assert.equal(h.packets[0].localReleaseAt-1200,epoch+6500);
  assert.equal(h.shared.clockOffset(),-1200);
  assert.equal(h.shared.clockRttMs(),40,'Sports response delay must not inflate clock RTT');
 }
});

test('an outage recovers using the unchanged sequence as a baseline',async()=>{
 const h=receiver();h.subscribe();await settle();const first=h.packets[0];
 h.offline(true);await h.runTimer(4000);
 assert.equal(h.api.health('nba',event),'fallback');
 h.offline(false);await h.runTimer(5000);
 assert.equal(h.api.health('nba',event),'push');assert.equal(h.packets.length,2);
 assert.equal(h.packets[1].seq,first.seq);assert.equal(h.packets[1].releaseAt,first.releaseAt);
 assert.equal(h.packets[1].recoveryBaseline,true);
});

test('a history gap establishes a baseline and does not emit a missed celebration',async()=>{
 const h=receiver();h.subscribe();await settle();
 h.set(record(epoch+40000));h.reset(true);await h.runTimer(4000);
 assert.equal(h.packets.at(-1).recoveryBaseline,true);
 const journal=await h.shared.journal('nba',event,epoch);
 assert.equal(journal.length,1);assert.equal(journal[0].recoveryBaseline,true);
});

test('wrong-game and regressing snapshots cause fallback without delivery',async()=>{
 for(const bad of [()=>{const r=record(epoch+4000);r.summary.header.id='401999999';return r;},()=>record(epoch-1000)]){
  const h=receiver();h.subscribe();await settle();h.set(bad());h.reset(true);
  await h.runTimer(4000);
  assert.equal(h.api.health('nba',event),'fallback');assert.equal(h.packets.length,1);
 }
});

test('unsubscribing or leaving the page cancels future polling',async()=>{
 for(const viaPage of [false,true]){
  const h=receiver(),unsubscribe=h.subscribe();await settle();
  if(viaPage)h.pagehide();else unsubscribe();
  assert.equal(h.timers.size,0);assert.equal(h.api.health('nba',event),'inactive');
 }
});

test('existing production URLs select the verified Cloudflare feed without changing assignments',async()=>{
 const h=receiver({query:''});h.subscribe();await settle();
 assert.equal(h.shared.edgeEnabled,true);assert.equal(h.sockets.length,0);
 assert.equal(h.api.diagnostics().sourceTransport,'cloudflare-shared-json');
 assert.equal(h.packets.length,1);assert.equal(h.packets[0].recoveryBaseline,true);
});

test('the explicit Render rollback retains its legacy SSE transport',async()=>{
 const h=receiver({query:'?feed=render'});h.subscribe();await settle();
 assert.equal(h.shared.edgeEnabled,false);assert.equal(h.sockets.length,1);
 assert.ok(h.sockets[0].url.startsWith('https://man-cave-realtime-engine.onrender.com/'));
 assert.equal(h.api.eligible('nhl',event),false);
});
