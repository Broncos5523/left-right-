import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CoreRoomShadow} from './core-room-shadow.mjs';
const event='401909456';
function setup(){
 let now=1000,plays=[],summaryPlays=[],calls=[],fail=false,state='in',boardScore=99,boardOffline=false;
 const read=async url=>{calls.push(url);if(fail)throw Error('offline');if(url.endsWith('/scoreboard')){if(boardOffline)throw Error('scoreboard offline');return {events:[{id:event,competitions:[{id:event,status:{type:{state},period:4},competitors:[{homeAway:'home',team:{id:'1'},score:String(boardScore)},{homeAway:'away',team:{id:'2'},score:'100'}]}]}]};}if(url.includes('/summary?'))return {header:{id:event,competitions:[{status:{type:{state}},competitors:[{team:{id:'1'}},{team:{id:'2'}}]}]},plays:summaryPlays};return {items:plays};};
 const service=new CoreRoomShadow({read,clock:()=>now});
 const p=n=>({id:event+n,text:'Made three point shot',scoringPlay:true,scoreValue:3,homeScore:99,awayScore:100,period:{number:4},team:{id:'1'}});
 return {service,p,calls,board:(score,offline=false)=>{boardScore=score;boardOffline=offline;},set:(t,a,b,offline=false,status='in')=>{now=t;plays=a;summaryPlays=b;fail=offline;state=status}};
}
test('three callers coalesce and initial historical events remain baseline only',async()=>{
 const h=setup(),p=h.p('1');h.set(1000,[p],[p]);
 const packets=await Promise.all(Array.from({length:3},()=>h.service.get('nba',event)));
 assert.equal(h.calls.length,3);assert.equal(packets[0],packets[1]);
 assert.equal(packets[0].baseline,true);assert.deepEqual(packets[0].matched,[]);
 assert.equal(packets[0].fastEvents,false);
 assert.equal(packets[0].candidates[0].verifiedForDisplay,false);
 await h.service.get('nba',event);assert.equal(h.calls.length,3);
});
test('shadow service reports matched new events but never enables fast displays',async()=>{
 const h=setup(),a=h.p('1'),b=h.p('2');h.set(1000,[a],[a]);await h.service.get('nba',event);
 h.set(5000,[a,b],[a]);assert.deepEqual((await h.service.get('nba',event)).matched,[]);
 h.set(9000,[a,b],[a,b]);const result=await h.service.get('nba',event);
 assert.equal(result.matched.length,1);assert.equal(result.matched[0].observedLeadMs,4000);assert.equal(result.matched[0].verifiedForDisplay,false);
 assert.equal(result.fastEvents,false);
});
test('outage withholds stale data, backs off, and recovers without replay',async()=>{
 const h=setup(),a=h.p('1'),b=h.p('2');h.set(1000,[a],[a]);await h.service.get('nba',event);
 h.set(5000,[b],[a],true);await assert.rejects(h.service.get('nba',event),/offline/);
 h.set(6000,[b],[b]);await assert.rejects(h.service.get('nba',event),/cooling down/);
 h.set(35001,[b],[b]);assert.equal((await h.service.get('nba',event)).baseline,true);
 await assert.rejects(h.service.get('nba','401999999'),/mismatch/);
});
test('final game requests are throttled to one minute',async()=>{
 const h=setup(),a=h.p('1');h.set(1000,[a],[a],false,'post');await h.service.get('nba',event);
 h.set(5000,[a],[a],false,'post');await h.service.get('nba',event);assert.equal(h.calls.length,3);
 h.set(61000,[a],[a],false,'post');await h.service.get('nba',event);assert.equal(h.calls.length,6);
});

test('scoreboard-corroborated basket appears before Summary but is never a display event',async()=>{
 const h=setup(),a=h.p('1'),b={...h.p('2'),homeScore:102};
 h.set(1000,[a],[a]);await h.service.get('nba',event);
 h.board(102);h.set(5000,[a,b],[a]);
 const early=await h.service.get('nba',event);
 assert.equal(early.scoreboardCorroborated.length,1);
 assert.equal(early.scoreboardCorroborated[0].id,b.id);
 assert.equal(early.scoreboardCorroborated[0].verifiedForDisplay,false);
 assert.equal(early.fastEvents,false);assert.deepEqual(early.matched,[]);
 h.set(9000,[a,b],[a,b]);const later=await h.service.get('nba',event);
 assert.equal(later.matched.length,1);assert.deepEqual(later.scoreboardCorroborated,[]);
});
test('scoreboard outage does not disable ordinary Core/Summary comparison or replay old baskets',async()=>{
 const h=setup(),a=h.p('1'),b={...h.p('2'),homeScore:102};
 h.set(1000,[a],[a]);await h.service.get('nba',event);
 h.board(102,true);h.set(5000,[a,b],[a,b]);
 const packet=await h.service.get('nba',event);
 assert.equal(packet.matched.length,1);assert.deepEqual(packet.scoreboardCorroborated,[]);
 h.board(102);h.set(9000,[a,b],[a,b]);
 assert.deepEqual((await h.service.get('nba',event)).scoreboardCorroborated,[]);
});

test('upstream 403 is classified and respected with a five-minute cooldown',async()=>{
 let now=1000,requests=0;
 const service=new CoreRoomShadow({clock:()=>now,read:async url=>{requests++;if(url.includes('sports.core.api.espn.com'))throw Error('Upstream HTTP 403');return {};}});
 await assert.rejects(service.get('nba',event),e=>e.shadowCode==='core_http_403');
 const count=requests;now+=60000;
 await assert.rejects(service.get('nba',event),e=>e.shadowCode==='core_http_403');
 assert.equal(requests,count);
 now+=240001;
 await assert.rejects(service.get('nba',event),e=>e.shadowCode==='core_http_403');
 assert.ok(requests>count);
});
