import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeviceHandler} from '../hardware-device-handler.mjs';
import {requestCleanup} from '../hardware-device-listener.mjs';
import {makeDeviceRequest} from '../hardware-device-protocol.mjs';
test('denied queue cleanup preserves accepted receipt and does not replay after restart',async()=>{
 const id='request-1234567890123456',uid='owner',request=makeDeviceRequest('xbox','Apps',uid,1000,id);let receipt=null,executions=0,removes=0;const messages=[];
 const cleanup=requestCleanup(async()=>{removes++;throw Object.assign(Error('Permission denied'),{code:'PERMISSION_DENIED'})},message=>messages.push(message));
 const options={uid,xboxEnabled:true,clock:()=>1001,readReceipt:async()=>receipt,writeReceipt:async(_id,r)=>receipt=r,removeRequest:cleanup,xboxExecutor:async()=>{executions++;return {status:'accepted',apps:[]}}};
 await createDeviceHandler(options)(id,request);assert.equal(receipt.status,'accepted');assert.equal(executions,1);assert.equal(messages.length,1);
 await createDeviceHandler(options)(id,request);assert.equal(executions,1);assert.equal(receipt.status,'accepted');assert.equal(removes,1);
 await cleanup('another-request');assert.equal(removes,1);
});
test('receipt read denial prevents execution rather than bypassing database permissions',async()=>{
 const id='request-1234567890123456',uid='owner';let executions=0;
 const handle=createDeviceHandler({uid,xboxEnabled:true,readReceipt:async()=>{throw Error('Permission denied')},writeReceipt:async()=>{},removeRequest:async()=>{},xboxExecutor:async()=>{executions++;return {status:'accepted'}}});
 await assert.rejects(handle(id,makeDeviceRequest('xbox','Apps',uid,1000,id)),/Permission denied/);assert.equal(executions,0);
});
