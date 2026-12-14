import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeScopedHardwareRules} from '../hardware-scoped-rules.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const opts={ownerUid:'owner123',bridgeUid:'bridge456',deviceFragment:read('hardware-device-rules.fragment.json'),sceneFragment:read('hardware-scene-rules.fragment.json')};
test('explicit owner path and scoped bridge rights only',()=>{
 const result=makeScopedHardwareRules(opts).rules;
 for(const name of ['hardwareDevices','hardwareScenes']){
  assert.deepEqual(Object.keys(result[name]),['owner123']);
  const b=result[name].owner123;
  assert.match(b['.read'],/auth.uid === 'owner123'/);assert.match(b['.read'],/auth.uid === 'bridge456'/);
  for(const key of ['heartbeat','receipts']){assert.match(b[key]['.write'],/auth.uid === 'bridge456'/);assert.doesNotMatch(b[key]['.write'],/owner123/)}
  const req=name==='hardwareDevices'?b.requests.$id:b.request;
  assert.match(req['.write'],/auth.uid === 'bridge456'.*data.exists\(\) && !newData.exists\(\)/);
  assert.match(req['.validate'],/newData.child\('uid'\).val\(\) === 'owner123'/);
  assert.equal(req.$other['.validate'],false);
 }
 assert.equal(JSON.stringify(result).includes('$uid'),false);
});
test('reject same or malformed identities and missing rules',()=>{
 for(const bridgeUid of ['owner123',"a'b",'', 'a/b'])assert.throws(()=>makeScopedHardwareRules({...opts,bridgeUid}),/Distinct/);
 assert.throws(()=>makeScopedHardwareRules({...opts,sceneFragment:{}}),/Missing draft/);
});
