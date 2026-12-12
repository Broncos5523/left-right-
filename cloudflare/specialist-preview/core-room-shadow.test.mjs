import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CoreRoomShadow} from './core-room-shadow.mjs';
const event='401909456';
function setup(){
 let now=1000,plays=[],summaryPlays=[],calls=[],fail=false,state='in';
 const read=async url=>{calls.push(url);if(fail)throw Error('offline');if(url.includes('/summary?'))return {header:{id:event,competitions:[{status:{type:{state}},competitors:[{team:{id:'1'}},{team:{id:'2'}}]}]},plays:summaryPlays};return {items:plays};};
 const service=new CoreRoomShadow({read,clock:()=>now});
 const p=n=>({id:event+n,text:'Made three point shot',scoringPlay:true,scoreValue:3,homeScore:99,awayScore:100,period:{number:4}});
 return {service,p,calls,set:(t,a,b,offline=false,status='in')=>{now=t;plays=a;summaryPlays=b;fail=offline;state=status}};
}
test('three callers coalesce and initial historical events remain baseline only',async()=>{
 const h=setup(),p=h.p('1');h.set(1000,[p],[p]);
 const packets=await Promise.all(Array.from({length:3},()=>h.service.get('nba',event)));
 assert.equal(h.calls.length,2);assert.equal(packets[0],packets[1]);
 assert.equal(packets[0].baseline,true);assert.deepEqual(packets[0].matched,[]);
 assert.equal(packets[0].fastEvents,false);
 assert.equal(packets[0].candidates[0].verifiedForDisplay,false);
 await h.service.get('nba',event);assert.equal(h.calls.length,2);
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
 h.set(5000,[a],[a],false,'post');await h.service.get('nba',event);assert.equal(h.calls.length,2);
 h.set(61000,[a],[a],false,'post');await h.service.get('nba',event);assert.equal(h.calls.length,4);
});
