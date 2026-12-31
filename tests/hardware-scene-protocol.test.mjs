import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneIds,makeRequest,validateRequest} from '../hardware-scene-protocol.mjs';
const now=1700000000000,uid='fixture-user',id='fixture-command-0001';
test('all approved scenes including PS5 validate',()=>{assert.equal(sceneIds.length,11);for(const scene of sceneIds)assert.equal(validateRequest(makeRequest(scene,uid,now,id),uid,now),true)});
test('reject stale, future, wrong user, extra fields and unknown scene',()=>{const r=makeRequest('game-time',uid,now,id);for(const v of [{...r,scene:'arbitrary-command'},{...r,command:'PowerOff'},{...r,expiresAt:now+60000},{...r,version:2},null])assert.equal(validateRequest(v,uid,now),false);assert.equal(validateRequest(r,'other-user',now),false);assert.equal(validateRequest(r,uid,now+30000),false);assert.equal(validateRequest(r,uid,now-2001),false)});
