import test from 'node:test';
import assert from 'node:assert/strict';
import {checkHardwareScope} from '../hardware-scope-preflight.mjs';
const dbFor=allowed=>({ref:path=>({once:async()=>{if(!allowed.includes(path))throw Object.assign(Error('Permission denied'),{code:'PERMISSION_DENIED'});return {val:()=>null}}})});
test('preflight permits only scoped paths and rejects inherited broad read',async()=>{
 const allowed=['hardwareDevices/owner/heartbeat','hardwareScenes/owner/heartbeat'];
 assert.equal((await checkHardwareScope({db:dbFor(allowed),uid:'owner',sceneEnabled:true})).pass,true);
 const broad=await checkHardwareScope({db:dbFor([...allowed,'screens']),uid:'owner',sceneEnabled:true});
 assert.equal(broad.pass,false);assert.equal(broad.results.find(r=>r.path==='screens').pass,false);
 assert.equal((await checkHardwareScope({db:dbFor([]),uid:'owner'})).pass,false);
});
test('network failure is not mistaken for denied access',async()=>{
 await assert.rejects(checkHardwareScope({uid:'owner',db:{ref:()=>({once:async()=>{throw Error('offline')}})}}),/Preflight unavailable/);
});
