import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
const code=fs.readFileSync(new URL('../realtime-nfl-feed-v1.js',import.meta.url),'utf8');
const event='401999128',now=300000;
async function harness(){
 const sockets=[],events=[],received=[],timers=new Map();let timerId=0;
 class Source{constructor(){this.listeners={};sockets.push(this)}addEventListener(name,fn){this.listeners[name]=fn}close(){}}
 class Clock extends Date{static now(){return now}}
 const window={dispatchEvent:e=>events.push(e),addEventListener(){}};
 vm.runInNewContext(code,{window,location:{search:'?feed=render'},URLSearchParams,EventSource:Source,AbortController,Date:Clock,
  fetch:async()=>({ok:true,json:async()=>({serverNow:now})}),
  setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},clearTimeout:id=>timers.delete(id),
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},console});
 window.ManCaveRealtimeFeed.subscribe('nba',event,p=>received.push(p));
 await new Promise(resolve=>setImmediate(resolve));
 const record={seq:now-20000,releaseAt:now-18000,summary:{header:{id:event}}};
 const emit=p=>sockets[0].listeners.basketball({data:JSON.stringify({league:'nba',event,provider:{mode:'primary'},snapshots:[],...p})});
 emit({snapshots:[record]});
 return{window,sockets,events,received,record,emit};
}
test('revalidated unchanged snapshot reconnects as a baseline without a new event or release time',async()=>{
 const h=await harness();h.sockets[0].onerror();
 h.emit({baseline:true,snapshotValidatedAt:now,snapshots:[h.record]});
 assert.equal(h.window.ManCaveRealtimeFeed.health('nba',event),'push');
 assert.equal(h.received.length,2);assert.equal(h.received[1].recoveryBaseline,true);
 assert.equal(h.received[1].seq,h.record.seq);assert.equal(h.received[1].releaseAt,h.record.releaseAt);
 assert.equal(h.events.length,0);
});
test('stale, future, regressing and wrong-game baselines remain withheld',async()=>{
 for(const change of [p=>p.snapshotValidatedAt=now-16000,p=>p.snapshotValidatedAt=now+6000,
                      p=>p.snapshots[0].seq-=1000,p=>p.snapshots[0].summary.header.id='401999999']){
  const h=await harness();h.sockets[0].onerror();
  const p={baseline:true,snapshotValidatedAt:now,snapshots:structuredClone([h.record])};change(p);h.emit(p);
  assert.notEqual(h.window.ManCaveRealtimeFeed.health('nba',event),'push');assert.equal(h.received.length,1);
 }
});
test('legacy server fresh recovery and early NBA events remain supported',async()=>{
 const h=await harness();h.sockets[0].onerror();
 h.emit({snapshots:[{...h.record,seq:now-1000,releaseAt:now+1000}]});
 assert.equal(h.window.ManCaveRealtimeFeed.health('nba',event),'push');
 const id=event+'900';
 h.emit({provider:{mode:'primary',nbaCoreShadow:{earlyBasketEvents:[{id,source:'espn-core',play:{id},
  observedAt:now-500,releaseAt:now+1500,expiresAt:now+8000}]}}});
 assert.equal(h.events.length,1);assert.equal(h.events[0].type,'mancave-nba-early-basket');
});
