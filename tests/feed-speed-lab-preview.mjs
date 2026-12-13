import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const script=fs.readFileSync(new URL('../feed-speed-lab.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function setup(){
 const nodes=new Map(),timers=new Map();let next=0;
 const context=vm.createContext({document:{getElementById(id){if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)}},window:{addEventListener(){}},setTimeout(fn,ms){timers.set(++next,{fn,ms});return next},clearTimeout(id){timers.delete(id)},clearInterval(){}});
 vm.runInContext(script,context);vm.runInContext("active=true;selection={league:'nba',event:'401910094'}",context);
 const draw=(p,ms=0)=>{context.packet=p;context.requestMs=ms;vm.runInContext('drawEarly(packet,requestMs)',context)};
 return {nodes,timers,draw};
}
const packet=()=>({baseline:false,state:'in',observedAt:10000,earlyScoreCandidate:{teams:['14','18'],scoreboardScores:[93,86],summaryScores:[93,85],scoreKey:'14:93|18:86',firstObservedAt:9000,expiresAt:24000,verifiedForDisplay:false}});
test('early-score preview expires without another network response',()=>{
 const h=setup();h.draw(packet(),400);assert.equal(h.nodes.get('earlyValue').textContent,'93 – 86');
 assert.equal(h.timers.size,1);const timer=[...h.timers.values()][0];assert.equal(timer.ms,13600);timer.fn();
 assert.equal(h.nodes.get('earlyValue').textContent,'Early candidate expired');
});
test('preview clears on confirmation, invalid scores, conflicting data, and stale packet',()=>{
 const h=setup();h.draw(packet());assert.equal(h.timers.size,1);
 const p=packet();p.earlyScoreCandidate=null;h.draw(p);assert.equal(h.nodes.get('earlyValue').textContent,'No current early candidate');assert.equal(h.timers.size,0);
 for(const alter of [p=>p.earlyScoreCandidate.teams=null,p=>p.earlyScoreCandidate.scoreboardScores=[93,84],p=>p.earlyScoreCandidate.scoreKey='wrong',p=>p.earlyScoreCandidate.verifiedForDisplay=true,p=>p.baseline=true]){
  h.draw(packet());const p=packet();alter(p);h.draw(p);assert.equal(h.nodes.get('earlyValue').textContent,'No current early candidate');assert.equal(h.timers.size,0);
 }
 h.draw(packet(),15000);assert.equal(h.nodes.get('earlyValue').textContent,'Early candidate expired');
});
