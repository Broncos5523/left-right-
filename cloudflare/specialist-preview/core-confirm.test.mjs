import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidate} from './core-shadow.mjs';
import {summaryIndex,compareCandidate,ConfirmationLedger} from './core-confirm.mjs';
const event='401909456',league='nba';
const shot=(n,extra={})=>({id:event+n,scoringPlay:true,scoreValue:3,text:'Made three point shot',period:{number:4},homeScore:99,awayScore:100,clock:{displayValue:'1:25'},...extra});
const summary=plays=>({header:{id:event},plays});
const sample=plays=>({league,event,candidates:plays.map(p=>candidate(league,event,p)).filter(Boolean)});
test('exact score and period match without approving a display effect',()=>{
 const p=shot('1'),c=candidate(league,event,p);
 const r=compareCandidate(league,event,c,summaryIndex(summary([p]),event));
 assert.equal(r.status,'matched');assert.equal(r.verifiedForDisplay,false);
 for(const changed of [{homeScore:98},{period:{number:3}},{awayScore:null},{scoringPlay:false}]){
  assert.equal(compareCandidate(league,event,c,summaryIndex(summary([{...p,...changed}]),event)).status,'conflict');
 }
 assert.throws(()=>summaryIndex({header:{id:'401999999'}},event),/mismatch/);
});
test('pending Core play measures observed lead once when summary catches up',()=>{
 const l=new ConfirmationLedger(),a=shot('1'),b=shot('2');
 assert.equal(l.observe(sample([a]),summary([a]),1000).baseline,true);
 assert.deepEqual(l.observe(sample([a,b]),summary([a]),2000).matched,[]);
 const r=l.observe(sample([b]),summary([a,b]),6000);
 assert.equal(r.matched.length,1);assert.equal(r.matched[0].observedLeadMs,4000);
 assert.deepEqual(l.observe(sample([b]),summary([b]),7000).matched,[]);
});
test('outage and expired candidates never replay',()=>{
 const l=new ConfirmationLedger({ttl:5000}),a=shot('1'),b=shot('2'),c=shot('3');
 l.observe(sample([a]),summary([a]),1000);
 l.observe(sample([b]),summary([]),2000);
 assert.deepEqual(l.observe(sample([b]),summary([]),9000).matched,[]);
 assert.deepEqual(l.observe(sample([b]),summary([b]),10000).matched,[]);
 l.outage();assert.equal(l.observe(sample([c]),summary([c]),11000).baseline,true);
 assert.deepEqual(l.observe(sample([c]),summary([c]),12000).matched,[]);
});
test('substitution needs matching text period and clock; turnovers stay unapproved',()=>{
 const p=shot('1',{text:'A enters the game for B',scoringPlay:false}),c=candidate(league,event,p);
 assert.equal(compareCandidate(league,event,c,summaryIndex(summary([p]),event)).status,'matched');
 assert.equal(compareCandidate(league,event,c,summaryIndex(summary([{...p,clock:{displayValue:'1:24'}}]),event)).status,'conflict');
 const t={id:event+'2',type:{text:'Pass Interception Return'}};
 const tc=candidate('nfl',event,t);
 assert.equal(compareCandidate('nfl',event,tc,summaryIndex(summary([t]),event)).status,'needs-possession-confirmation');
});

test('summary-first arrival reports negative Core lead rather than a false advantage',()=>{
 const ledger=new ConfirmationLedger(),a=shot('1'),b=shot('2');
 ledger.observe(sample([a]),summary([a]),1000);
 ledger.observe(sample([a]),summary([a,b]),3000,{coreAt:2900,summaryAt:2500});
 const result=ledger.observe(sample([a,b]),summary([a,b]),6000,{coreAt:5700,summaryAt:5900});
 assert.equal(result.matched.length,1);
 assert.equal(result.matched[0].observedLeadMs,-3200);
 assert.equal(result.matched[0].summaryObservedAt,2500);
});
test('first sample excludes plays already present in either source',()=>{
 const ledger=new ConfirmationLedger(),a=shot('1'),b=shot('2');
 ledger.observe(sample([a]),summary([a,b]),1000);
 assert.deepEqual(ledger.observe(sample([a,b]),summary([a,b]),2000).matched,[]);
});
test('same poll records actual response completion times rather than assumed equality',()=>{
 const ledger=new ConfirmationLedger(),a=shot('1'),b=shot('2');
 ledger.observe(sample([a]),summary([a]),1000);
 const result=ledger.observe(sample([b]),summary([a,b]),3000,{coreAt:2200,summaryAt:2800});
 assert.equal(result.matched[0].observedLeadMs,600);
});

test('football drive records are indexed without approving turnover candidates',()=>{
 const p={id:event+'99',type:{text:'Pass Interception Return'}};
 const c=candidate('nfl',event,p);
 const index=summaryIndex({header:{id:event},drives:{previous:[{plays:[p]}]}},event);
 assert.equal(index.get(p.id).id,p.id);
 assert.equal(compareCandidate('nfl',event,c,index).status,'needs-possession-confirmation');
});

test('NFL timing ledger measures only turnovers with verified possession change',()=>{
 const league='nfl',p={id:event+'501',type:{text:'Pass Interception Return'},text:'Pass intercepted',end:{team:{id:'2'}}};
 const c=candidate(league,event,p),ledger=new ConfirmationLedger();
 const make=(plays=[],result='INT',next='2')=>({header:{id:event,competitions:[{competitors:[{team:{id:'1'}},{team:{id:'2'}}]}]},drives:{previous:[{id:'drive1',team:{id:'1'},result,plays}],current:{id:'drive2',team:{id:next},plays:[]}}});
 ledger.observe({league,event,candidates:[]},make(),1000);
 assert.deepEqual(ledger.observe({league,event,candidates:[c]},make([p],'INT','1'),2000).matched,[]);
 const r=ledger.observe({league,event,candidates:[c]},make([p]),6000);
 assert.equal(r.matched.length,1);assert.equal(r.matched[0].possession.defense,'2');assert.equal(r.matched[0].verifiedForDisplay,false);
 assert.deepEqual(ledger.observe({league,event,candidates:[c]},make([p]),7000).matched,[]);
});
