import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeEntryScript,companionRuntime} from '../scripts/install-ps5-tv-controls.mjs';
const identity={MANCAVE_OWNER_UID:'owner',MANCAVE_BRIDGE_UID:'bridge',MANCAVE_DATABASE_URL:'https://example.firebaseio.com'};
const record=(pid,flags)=>({pid,initialEnv:flags,effectiveEnv:{...identity,HARMONY_TOKEN:'private',...flags}});
test('finds actual entry point while excluding shell, helper, check and eval arguments',()=>{
 assert.equal(nodeEntryScript(['node','--env-file=.env.local','hardware-scoped-bridge-start.mjs']),'hardware-scoped-bridge-start.mjs');
 assert.equal(nodeEntryScript(['node','--env-file','.env.local','hardware-scoped-bridge-start.mjs']),'hardware-scoped-bridge-start.mjs');
 assert.equal(nodeEntryScript(['node','helper.mjs','hardware-scoped-bridge-start.mjs']),'helper.mjs');
 assert.equal(nodeEntryScript(['node','--check','hardware-scoped-bridge-start.mjs']),null);
 assert.equal(nodeEntryScript(['node','--eval','x','hardware-scoped-bridge-start.mjs']),null);
});
test('verified matching copies preserve existing Xbox, PS5 and room flags in one runtime',()=>{
 const env=companionRuntime([record(1,{MANCAVE_ENABLE_XBOX_NETWORK:'1',MANCAVE_ENABLE_LOCAL_SCENES:'1'}),record(2,{MANCAVE_ENABLE_PLAYSTATION:'1'})],identity,{PATH:'/bin'});
 assert.equal(env.MANCAVE_ENABLE_XBOX_NETWORK,'1');assert.equal(env.MANCAVE_ENABLE_LOCAL_SCENES,'1');assert.equal(env.MANCAVE_ENABLE_PLAYSTATION,'1');assert.equal(env.PATH,'/bin');
});
test('different accounts or private configurations stop consolidation without exposing values',()=>{
 const a=record(1,{}),b=record(2,{});b.effectiveEnv.MANCAVE_OWNER_UID='other';assert.throws(()=>companionRuntime([a,b],identity),/different account/);
 const c=record(3,{});c.effectiveEnv.HARMONY_TOKEN='other-secret';assert.throws(()=>companionRuntime([a,c],identity),error=>error.message.includes('configurations differ')&&!error.message.includes('other-secret'));
});
