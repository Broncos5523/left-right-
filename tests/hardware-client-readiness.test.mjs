import test from 'node:test';
import assert from 'node:assert/strict';
import {awaitHardwareReady} from '../hardware-client-readiness.mjs';
const user={uid:'owner',isAnonymous:false};
test('first tap waits for initial heartbeat and clock',async()=>{
 let now=100000,reads=0;const ready=await awaitHardwareReady({uid:'owner',clock:()=>now,sleep:async ms=>{now+=ms},read:()=>{reads++;return {user,connected:reads>1,offset:reads>1?0:null,heartbeatUid:reads>3?'owner':null,heartbeat:reads>3?{version:1,at:now}:null}}});assert.equal(reads,4);assert.equal(ready.now,100300);
});
test('offline timeout never returns readiness',async()=>{let now=100000;await assert.rejects(awaitHardwareReady({uid:'owner',timeoutMs:300,clock:()=>now,sleep:async ms=>{now+=ms},read:()=>({user,connected:true,offset:0,heartbeatUid:'owner',heartbeat:{version:1,at:1}})}),/no command sent/);});
test('reject changed session and wrong heartbeat owner',async()=>{await assert.rejects(awaitHardwareReady({uid:'owner',read:()=>({user:{uid:'other'}})}),/session changed/);let now=100000;await assert.rejects(awaitHardwareReady({uid:'owner',timeoutMs:200,clock:()=>now,sleep:async ms=>{now+=ms},read:()=>({user,connected:true,offset:0,heartbeatUid:'other',heartbeat:{version:1,at:now}})}),/offline/);});
