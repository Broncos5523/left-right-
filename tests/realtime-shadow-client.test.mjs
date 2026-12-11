import test from 'node:test';
import assert from 'node:assert/strict';
import '../realtime-shadow-client-v1.js';
const Client=globalThis.ManCaveRealtimeShadow;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const event='401873109';
function packet(id,start,expiry,cursor=1){
 return {league:'nfl',event,cursor,events:[{id,league:'nfl',event,verification:'candidate',releaseAt:start,expiresAt:expiry}]};
}
test('three receivers share wall-clock release, ignore duplicates and expire old events',async()=>{
 const starts=[[],[],[]];const clients=starts.map(out=>new Client({base:'https://example.invalid',league:'nfl',event,onEvent:e=>out.push(e)}));
 try{
  const start=Date.now()+100;
  for(const c of clients){c.accept(packet('int1',start,start+1000));c.accept(packet('int1',start,start+1000));c.accept(packet('old',start-2000,start-1000,2))}
  await sleep(220);
  for(const out of starts){assert.equal(out.length,1);assert.equal(out[0].id,'int1');assert.ok(out[0].displayAt>=start-2);assert.equal(out[0].plannedAt,start);assert.ok(out[0].shadow)}
  const spread=Math.max(...starts.map(x=>x[0].displayAt))-Math.min(...starts.map(x=>x[0].displayAt));
  assert.ok(spread<500,'simulated receiver spread '+spread);
  console.log('PASS simulated client scheduled release spread',spread,'ms');
 }finally{for(const c of clients)c.close()}
});
test('delay, wrong game, cancellation and explicit server offset',async()=>{
 const out=[];const c=new Client({base:'https://example.invalid',league:'nfl',event,delay:1,onEvent:e=>out.push(e)});
 c.offset=2000;
 const start=Date.now()+2050;
 c.accept(packet('offset',start,start+1000));
 c.accept({...packet('wrong',start,start+1000),event:'401000002'});
 assert.equal(c.timers.size,1);
 await sleep(120);
 assert.equal(out.length,0);
 c.close();
 assert.equal(c.timers.size,0);
});
