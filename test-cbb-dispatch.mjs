import test from 'node:test';import assert from 'node:assert/strict';import {makeCinematicFollower} from './cinematic-receiver.mjs';
test('CBB assignment uses new follower, existing NFL/NBA dispatch stays distinct',async()=>{
 const events=[];const legacyFollower=()=>({load:s=>events.push('legacy:'+s.league),report:()=>{},cancel:()=>events.push('legacyCancel')});
 const collegeFollower=()=>({load:s=>events.push('college:'+s.league),report:j=>events.push('collegeReport'),cancel:()=>events.push('collegeCancel')});
 const collegeFXFactory=s=>({startJournal:()=>{events.push('collegeFX:'+s.role);return ()=>events.push('collegeFXStop')},dispose:()=>events.push('collegeFXDispose'),getState:()=>({college:true})});
 const global={document:{body:{}},dispatchEvent(){}};
 const f=makeCinematicFollower({apply(){},legacyFollower,collegeFollower,collegeFXFactory,global,params:new URLSearchParams('cinematicFx=1'),loadFX:async()=>({createFiveBoardFX:()=>({startJournal:()=>()=>{},dispose(){},getState:()=>({legacy:true})})})});
 f.load({league:'NCAAB',event:'12345',screen:'analytics',baseUrl:'old'});assert.ok(events.includes('college:NCAAB'));assert.ok(events.includes('collegeFX:analytics'));assert.deepEqual(f.getFXState(),{college:true});
 f.load({league:'NBA',event:'12346',screen:'analytics',baseUrl:'old'});assert.ok(events.includes('legacy:NBA'));assert.ok(events.includes('collegeFXDispose'));await new Promise(r=>setTimeout(r,0));assert.deepEqual(f.getFXState(),{legacy:true});
 f.load({league:'NFL',event:'12347',screen:'top-left',baseUrl:'old'});assert.ok(events.includes('legacy:NFL'));f.cancel();
});
test('cinematicFx=0 routes college but does not start any FX',()=>{let n=0;const f=makeCinematicFollower({apply(){},global:{},params:new URLSearchParams('cinematicFx=0'),legacyFollower:()=>({load(){},cancel(){},report(){}}),collegeFollower:()=>({load(){n++},cancel(){},report(){}}),collegeFXFactory:()=>{throw Error('unexpected FX')}});f.load({league:'CBB',event:'12345',screen:'top-left'});assert.equal(n,1);f.cancel()});
