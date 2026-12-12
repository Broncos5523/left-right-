import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../core-shadow-receiver-v1.js',import.meta.url),'utf8'),event='401909456';
function setup(search='?coreShadow=1'){
 let now=100000,serial=0,requests=[],timers=new Map(),handlers={},response=null;
 const win={ManCaveSharedSports:{clockOffset:()=>0},addEventListener:(name,fn)=>handlers[name]=fn};
 const context=vm.createContext({window:win,location:{search},URLSearchParams,AbortController,Date:{now:()=>now},fetch:async(url,opts)=>{requests.push({url,opts});return response;},setTimeout:(fn,ms)=>{const n=++serial;timers.set(n,{fn,ms});return n},clearTimeout:n=>timers.delete(n)});
 vm.runInContext(source,context);
 const packet=(extra={})=>({ok:true,league:'nba',event,state:'in',fastEvents:false,observedAt:now,baseline:false,matched:[],scoreboardCorroborated:[],...extra});
 const reply=(p,status=200)=>response={ok:status===200,status,json:async()=>p};
 const flush=async()=>{await new Promise(r=>setImmediate(r));};
 const tick=async()=>{const entry=[...timers].find(([,v])=>v.ms===4000||v.ms===60000);assert.ok(entry);timers.delete(entry[0]);now+=entry[1].ms;entry[1].fn();await flush();};
 return {api:win.ManCaveCoreShadowReceiver,packet,reply,tick,flush,requests,timers,handlers};
}
test('normal viewing and Render rollback never request the specialist service',async()=>{
 for(const query of ['', '?coreShadow=1&feed=render']){
  const h=setup(query);h.api.select('nba',event);await h.flush();assert.equal(h.requests.length,0);assert.equal(h.api.diagnostics().state,'disabled');
 }
});
test('opt-in observes only new matched and corroborated events, suppressing duplicate packets',async()=>{
 const h=setup(),a={id:event+'1',verifiedForDisplay:false,observedLeadMs:16000},b={id:event+'2',verifiedForDisplay:false,observedLeadMs:24000};
 h.reply(h.packet({baseline:true,matched:[a]}));h.api.select('nba',event);await h.flush();assert.equal(h.api.diagnostics().matched,0);
 h.reply(h.packet({matched:[a,b],scoreboardCorroborated:[b]}));await h.tick();assert.equal(h.api.diagnostics().matched,1);assert.equal(h.api.diagnostics().corroborated,1);assert.equal(h.api.diagnostics().lastLeadMs,24000);
 await h.tick();assert.equal(h.api.diagnostics().matched,1);
 h.api.select('nhl',event);assert.equal(h.api.diagnostics().state,'inactive');assert.equal(h.timers.size,0);
});
test('missing deployment backs off and recovery is a baseline, not a celebration',async()=>{
 const h=setup();h.reply(null,404);h.api.select('nba',event);await h.flush();assert.equal(h.api.diagnostics().state,'unavailable');assert.ok([...h.timers.values()].some(x=>x.ms===60000));
 h.reply(h.packet({observedAt:160000,matched:[{id:event+'1',verifiedForDisplay:false}]}));await h.tick();assert.equal(h.api.diagnostics().state,'ready');assert.equal(h.api.diagnostics().matched,0);
 h.handlers.pagehide();assert.equal(h.timers.size,0);
});
test('wrong game and display-enabled responses cannot enter the monitor',async()=>{
 for(const extra of [{event:'401999999'},{fastEvents:true},{observedAt:1}]){
  const h=setup();h.reply(h.packet(extra));h.api.select('nba',event);await h.flush();assert.equal(h.api.diagnostics().state,'unavailable');assert.equal(h.api.diagnostics().matched,0);h.api.stop();
 }
});
