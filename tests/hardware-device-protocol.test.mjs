import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDeviceRequest,validateDeviceRequest} from '../hardware-device-protocol.mjs';
import {executeRokuRequest} from '../hardware-roku-executor.mjs';
const now=1800000000000,uid='owner',id='test-request-123456';
const request=makeDeviceRequest('left-19','Home',uid,now,id);
test('valid request and strict expiry',()=>{assert.equal(validateDeviceRequest(request,uid,now),true);assert.equal(validateDeviceRequest(request,uid,now+15000),false);assert.equal(validateDeviceRequest(request,'other',now),false);assert.equal(validateDeviceRequest({...request,key:'PowerShell'},uid,now),false)});
test('executor targets only mapped Roku and rejects replay',async()=>{let calls=0;const options={uid,now,addresses:{'left-19':'192.168.1.25'},seen:new Map(),fetcher:async(url,opts)=>{calls++;assert.equal(url,'http://192.168.1.25:8060/keypress/Home');assert.equal(opts.method,'POST');return {ok:true}}};assert.equal((await executeRokuRequest(request,options)).status,'accepted');await assert.rejects(executeRokuRequest(request,options),/Duplicate/);assert.equal(calls,1)});
test('public addresses rejected',async()=>{await assert.rejects(executeRokuRequest(request,{uid,now,addresses:{'left-19':'8.8.8.8'},seen:new Map(),fetcher:()=>{throw Error('Unexpected network call')}}),/private Roku/)});

test('installed apps discovered and launch verified',async()=>{const calls=[];const options={uid,now,addresses:{'left-19':'192.168.1.25'},seen:new Map(),fetcher:async(url,opts)=>{calls.push(url);return {ok:true,text:async()=>'<apps><app id="123">YouTube</app></apps>'}}};const apps=await executeRokuRequest(makeDeviceRequest('left-19','Apps',uid,now,'discover-request-123'),options);assert.deepEqual(apps.apps,[{id:'123',name:'YouTube'}]);await executeRokuRequest(makeDeviceRequest('left-19','Launch:123',uid,now,'launch-request-12345'),options);assert.equal(calls.at(-1),'http://192.168.1.25:8060/launch/123');await assert.rejects(executeRokuRequest(makeDeviceRequest('left-19','Launch:999',uid,now,'missing-request-123'),options),/not installed/);assert.equal(calls.some(url=>url.endsWith('/launch/999')),false)});

import {createDeviceHandler} from '../hardware-device-handler.mjs';
test('receipt write failure does not repeat physical command',async()=>{let calls=0,writes=0,removed=0;const handler=createDeviceHandler({uid,addresses:{'left-19':'192.168.1.25'},clock:()=>now,fetcher:async()=>{calls++;return {ok:true}},writeReceipt:async(id,value)=>{assert.equal(value.status,'accepted');if(++writes===1)throw Error('storage unavailable')},removeRequest:async()=>{removed++}});await assert.rejects(handler(id,request),/storage unavailable/);await handler(id,request);assert.equal(calls,1);assert.equal(removed,1)});

test('local hardware pairs reject mismatched keys and preserve Roku isolation',async()=>{
 for(const [device,key] of [['soundbar','Glance'],['apple-tv','VolumeUp'],['left-19','PowerOn']])assert.throws(()=>makeDeviceRequest(device,key,uid,now,id),/Invalid/);
 const sound=makeDeviceRequest('soundbar','Mute',uid,now,id);
 assert.equal(validateDeviceRequest(sound,uid,now),true);
 await assert.rejects(executeRokuRequest(sound,{uid,now,addresses:{soundbar:'192.168.1.25'},seen:new Map(),fetcher:()=>{throw Error('unexpected request')}}),/Invalid/);
});
test('local queue opt-in and cached receipt prevent duplicate Harmony actions',async()=>{
 const sound=makeDeviceRequest('soundbar','Mute',uid,now,id);let calls=0,writes=0;
 const opts={uid,clock:()=>now,addresses:{},removeRequest:async()=>{},fetcher:async(url,opts)=>{calls++;assert.equal(url,'http://127.0.0.1:8787/command');assert.deepEqual(JSON.parse(opts.body),{command:'Mute'});return {ok:true,json:async()=>({accepted:true})}}};
 await createDeviceHandler({...opts,writeReceipt:async(id,value)=>{assert.equal(value.status,'rejected');assert.match(value.message,/disabled/)}})(id,sound);assert.equal(calls,0);
 const handler=createDeviceHandler({...opts,localToken:'a'.repeat(32),writeReceipt:async(id,value)=>{assert.equal(value.status,'accepted');assert.equal(value.verified,false);if(++writes===1)throw Error('storage unavailable')}});
 await assert.rejects(handler(id,sound),/storage unavailable/);await handler(id,sound);assert.equal(calls,1);
});

test('side TV queue is opt-in, isolated and caches acknowledged physical commands',async()=>{
 const value=makeDeviceRequest('side-65','InputHdmi2',uid,now,id);let called=0;
 const options={uid,addresses:{},clock:()=>now,writeReceipt:async()=>{},removeRequest:async()=>{},sideTVExecutor:async key=>{called++;assert.equal(key,'InputHdmi2');return {status:'accepted',verified:true,input:'HDMI-2'}}};
 const disabled=await createDeviceHandler(options)(id,value);assert.equal(disabled,undefined);assert.equal(called,0);
 const handler=createDeviceHandler({...options,sideTVEnabled:true});await handler(id,value);await handler(id,value);assert.equal(called,1);
 assert.throws(()=>makeDeviceRequest('side-65','Launch:1',uid,now,id));
});
