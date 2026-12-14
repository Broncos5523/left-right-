import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDeviceRequest,validateDeviceRequest} from '../hardware-device-protocol.mjs';
import {executeRokuRequest} from '../hardware-roku-executor.mjs';
const now=1800000000000,uid='owner',id='test-request-123456';
const request=makeDeviceRequest('left-19','Home',uid,now,id);
test('valid request and strict expiry',()=>{assert.equal(validateDeviceRequest(request,uid,now),true);assert.equal(validateDeviceRequest(request,uid,now+15000),false);assert.equal(validateDeviceRequest(request,'other',now),false);assert.equal(validateDeviceRequest({...request,key:'PowerShell'},uid,now),false)});
test('executor targets only mapped Roku and rejects replay',async()=>{let calls=0;const options={uid,now,addresses:{'left-19':'192.168.1.25'},seen:new Map(),fetcher:async(url,opts)=>{calls++;assert.equal(url,'http://192.168.1.25:8060/keypress/Home');assert.equal(opts.method,'POST');return {ok:true}}};assert.equal((await executeRokuRequest(request,options)).status,'accepted');await assert.rejects(executeRokuRequest(request,options),/Duplicate/);assert.equal(calls,1)});
test('public addresses rejected',async()=>{await assert.rejects(executeRokuRequest(request,{uid,now,addresses:{'left-19':'8.8.8.8'},seen:new Map(),fetcher:()=>{throw Error('Unexpected network call')}}),/private Roku/)});
