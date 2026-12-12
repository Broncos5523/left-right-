import {test} from 'node:test';
import assert from 'node:assert/strict';
import {corePath,playRef,candidate,sampleCore,ShadowLedger,CorePlayCache} from './core-shadow.mjs';
const event='401909456',root=corePath('nba',event);
const basket=(suffix,extra={})=>({id:event+suffix,scoringPlay:true,scoreValue:3,text:'Made three point shot',wallclock:'2026-12-12T03:36:42Z',...extra});
test('only exact same-game ESPN Core references are allowed',()=>{
 assert.ok(playRef(root+'/401909456123',root,event));
 for(const bad of ['https://evil.example/401909456123',root+'/401999999123',root+'/401909456123/extra',root.replace('https://','https://user@')+'/401909456123'])assert.equal(playRef(bad,root,event),null);
 assert.throws(()=>corePath('nhl',event));
});
test('candidate classification excludes misses, free throws, and unrelated games',()=>{
 assert.equal(candidate('nba',event,basket('1')).kind,'basket');
 assert.equal(candidate('nba',event,basket('2',{scoringPlay:false})),null);
 assert.equal(candidate('nba',event,basket('3',{text:'Made free throw'})),null);
 assert.equal(candidate('nba',event,basket('4',{id:'4019999994'})),null);
 assert.equal(candidate('nba',event,{id:event+'5',text:'Player A enters the game for Player B'}).kind,'substitution');
 assert.equal(candidate('nfl',event,{id:event+'6',type:{text:'Pass Interception Return'}}).kind,'turnover-candidate');
});
test('bounded read resolves refs and refuses mismatched response identity',async()=>{
 const seen=[];
 const read=async url=>{seen.push(url);if(url.includes('?limit='))return {items:Array.from({length:30},(_,i)=>({$ref:root+'/'+event+(100+i)}))};return basket(url.slice(-3))};
 const sample=await sampleCore('nba',event,read,{limit:4});
 assert.equal(sample.plays.length,4);assert.equal(seen.length,5);
 await assert.rejects(sampleCore('nba',event,async url=>url.includes('?limit=')?{items:[{$ref:root+'/'+event+'123'}]}:basket('456')),/identity mismatch/);
});
test('initial, recovery and game-change snapshots cannot replay historic candidates',()=>{
 const ledger=new ShadowLedger(),s=items=>({league:'nba',event,candidates:items.map(p=>candidate('nba',event,p))});
 assert.deepEqual(ledger.observe(s([basket('1')])).fresh,[]);
 const next=ledger.observe(s([basket('1'),basket('2')]),123);
 assert.equal(next.fresh.length,1);assert.equal(next.fresh[0].verifiedForDisplay,false);
 assert.deepEqual(ledger.observe(s([basket('2')])).fresh,[]);
 ledger.outage();assert.deepEqual(ledger.observe(s([basket('3')])).fresh,[]);
 assert.equal(ledger.observe({league:'nba',event:'401111111',candidates:[]}).baseline,true);
});

test('per-game cache reduces repeat reads but revalidates the newest two and expires older records',async()=>{
 let now=1000,calls=[];
 const cache=new CorePlayCache({clock:()=>now,ttl:8000});
 const read=async url=>{calls.push(url);if(url.includes('?limit='))return {items:Array.from({length:8},(_,i)=>({$ref:root+'/'+event+(100+i)}))};return basket(url.slice(-3))};
 await sampleCore('nba',event,read,{limit:8,cache});assert.equal(calls.length,9);
 calls=[];now=5000;
 await sampleCore('nba',event,read,{limit:8,cache});assert.equal(calls.length,3);
 calls=[];now=9001;
 await sampleCore('nba',event,read,{limit:8,cache});assert.equal(calls.length,9);
 cache.select('nba:401111111');assert.equal(cache.items.size,0);
});
