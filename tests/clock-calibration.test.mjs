import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameTarget,seconds,observation,record,match} from '../clock-calibration.mjs';
const state={analytics:{type:'analytics',league:'NBA',eventId:'42'},left:{type:'team',game:'nba-42'},right:{type:'team',eventId:'42'}};
const target=gameTarget(state);
const obs=(clock,at,period=2)=>({key:target.key,period,clock,at,label:'5:22'});
const query=(clock,at,period=2)=>({key:target.key,period,clock,at});
const trace=(...observations)=>observations.reduce(record,[]);
test('only one common clock-based matchup; never baseball or wrong event',()=>{
 assert.equal(target.key,'NBA:42');assert.equal(gameTarget({...state,right:{type:'team',eventId:'43'}}),null);assert.equal(gameTarget({analytics:{...state.analytics,league:'MLB'}}),null);
});
test('clock parsing',()=>{assert.equal(seconds('5:22.7'),322);assert.equal(seconds('5:99'),null);assert.equal(seconds('1 minute'),null)});
test('read exact live feed identity and phase',()=>{
 const s={header:{id:'42',competitions:[{status:{type:{state:'in',name:'STATUS_IN_PROGRESS'},period:2,displayClock:'5:22'}}]}};
 assert.equal(observation(s,target,90).clock,322);assert.equal(observation(s,{...target,id:'99'},90),null);
 s.header.competitions[0].status.type.name='STATUS_HALFTIME';assert.equal(observation(s,target,90),null);
});
test('actual elapsed time, not subtraction of game clock; repeated stopped clock never resets reference',()=>{
 const h=trace(obs(329,1000),obs(322,4000),obs(322,7000),obs(322,10000));
 const m=match(h,query('5:22',24000));assert.equal(m.delay,20);assert.equal(m.uncertainty,3);
});
test('no estimated position for missing or disconnected data',()=>{
 assert.ok(match(trace(obs(329,1000),obs(322,10000)),query('5:22',15000)).error);
 assert.ok(match(trace(obs(329,1000),obs(322,4000)),query('5:23',10000)).error);
 assert.ok(match(trace(obs(329,1000),obs(322,4000)),query('5:22',125000)).error);
 assert.ok(match(trace(obs(329,1000),obs(322,4000)),query('5:22',2000)).error);
});
test('no cross-period match, no repeated reset, no stale feed',()=>{
 assert.ok(match(trace(obs(329,1000,1),obs(322,4000,2)),query('5:22',10000)).error);
 assert.ok(match(trace(obs(329,1000),obs(322,4000),obs(330,7000),obs(322,10000)),query('5:22',15000)).error);
 assert.equal(record(trace(obs(329,1000),obs(322,4000)),null).length,0);
});
