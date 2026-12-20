import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEnv} from 'node:util';
import {sameCompanionOwner,enableGamingFlags,nodeEntryScript,companionRuntime} from '../scripts/repair-gaming-companion.mjs';
const identity={MANCAVE_OWNER_UID:'owner',MANCAVE_BRIDGE_UID:'bridge',MANCAVE_DATABASE_URL:'https://example.firebaseio.com'};
test('only matching owner, bridge identity and database qualify for cleanup',()=>{assert.equal(sameCompanionOwner({...identity},identity),true);assert.equal(sameCompanionOwner({...identity,MANCAVE_BRIDGE_UID:'another'},identity),false);assert.equal(sameCompanionOwner({},{}),false);assert.equal(nodeEntryScript(['node','another-service.mjs','hardware-scoped-bridge-start.mjs']),'another-service.mjs')});
test('gaming repair persists Xbox, PS5 and side TV without changing credentials or unrelated settings',()=>{
 const original='MANCAVE_OWNER_UID=owner\nPRIVATE_SETTING="keep-this"\nMANCAVE_ENABLE_XBOX_NETWORK=0\nMANCAVE_ENABLE_LOCAL_HARMONY=1\nMANCAVE_ENABLE_PLAYSTATION=1\n';const updated=enableGamingFlags(original,{MANCAVE_ENABLE_LOCAL_HARMONY:'1'});const env=parseEnv(updated);
 assert.equal(env.MANCAVE_ENABLE_XBOX_NETWORK,'1');assert.equal(env.MANCAVE_ENABLE_PLAYSTATION,'1');assert.equal(env.MANCAVE_ENABLE_SIDE_TV,'1');assert.equal(env.MANCAVE_ENABLE_LOCAL_HARMONY,'1');assert.equal(env.PRIVATE_SETTING,'keep-this');assert.equal(env.MANCAVE_OWNER_UID,'owner');assert.equal((updated.match(/^MANCAVE_ENABLE_XBOX_NETWORK=/gm)||[]).length,1);
});
test('same bridge copies preserve active room features and reject conflicting private configurations',()=>{
 const records=[{pid:1,initialEnv:{MANCAVE_ENABLE_LOCAL_SCENES:'1'},effectiveEnv:{...identity,MANCAVE_ENABLE_LOCAL_SCENES:'1',HARMONY_TOKEN:'secret'}},{pid:2,initialEnv:{MANCAVE_ENABLE_PLAYSTATION:'1'},effectiveEnv:{...identity,MANCAVE_ENABLE_PLAYSTATION:'1',HARMONY_TOKEN:'secret'}}];assert.equal(companionRuntime(records,identity).MANCAVE_ENABLE_LOCAL_SCENES,'1');records[1].effectiveEnv.HARMONY_TOKEN='other-private-value';assert.throws(()=>companionRuntime(records,identity),error=>!error.message.includes('other-private-value'));
});
