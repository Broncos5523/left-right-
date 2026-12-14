import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {ref,set,get,remove} from 'firebase/database';
import {makeScopedHardwareRules} from '../hardware-scoped-rules.mjs';
import {makeDeviceRequest} from '../hardware-device-protocol.mjs';
import {makeRequest} from '../hardware-scene-protocol.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const projectId='demo-man-cave';
test('actual RTDB rules enforce hardware ownership and bridge isolation',async()=>{
 const rules=makeScopedHardwareRules({ownerUid:'owner123',bridgeUid:'bridge456',deviceFragment:read('hardware-device-rules.fragment.json'),sceneFragment:read('hardware-scene-rules.fragment.json')});
 const env=await initializeTestEnvironment({projectId,database:{rules:JSON.stringify(rules)}});
 try{
 const context=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'}}).database();
 const owner=context('owner123'),bridge=context('bridge456'),other=context('other789'),anonymous=env.unauthenticatedContext().database();
 const prefix='hardwareDevices/owner123',id='request-1234567890',p=prefix+'/requests/'+id;
 const v=makeDeviceRequest('soundbar','Mute','owner123',Date.now(),id);
 const write=(db,path,value)=>set(ref(db,path),value),read=(db,path)=>get(ref(db,path));
 await assertFails(write(other,p,v));await assertFails(write(anonymous,p,v));await assertFails(write(bridge,p,v));
 await assertSucceeds(write(owner,p,v));assert.equal((await assertSucceeds(read(bridge,p))).val().key,'Mute');
 await assertFails(read(other,p));await assertFails(read(anonymous,p));await assertFails(read(bridge,'screens'));
 await assertFails(write(bridge,'screens/left',{type:'team'}));await assertFails(write(owner,p,{...v,key:'VolumeUp'}));
 await assertFails(write(owner,prefix+'/receipts/'+id,{status:'accepted'}));await assertFails(write(owner,prefix+'/heartbeat',{version:1,at:Date.now()}));
 await assertSucceeds(write(bridge,prefix+'/receipts/'+id,{status:'accepted'}));await assertSucceeds(write(bridge,prefix+'/heartbeat',{version:1,at:Date.now()}));
 assert.equal((await assertSucceeds(read(owner,prefix+'/receipts/'+id))).val().status,'accepted');
 await assertFails(remove(ref(owner,p)));await assertSucceeds(remove(ref(bridge,p)));
 for(const [badId,changes] of [['request-badkey-0001',{device:'left-19',key:'Mute'}],['request-expired-001',{issuedAt:Date.now()-60000,expiresAt:Date.now()-45000}],['request-otheruid-01',{uid:'other789'}],['short',{}]]){
 const now=Date.now(),candidate={...v,id:badId,issuedAt:now,expiresAt:now+15000,...changes};
 await assertFails(write(owner,prefix+'/requests/'+badId,candidate));
 }
 const xboxId='xbox-request-123456',xp=prefix+'/requests/'+xboxId,xv=makeDeviceRequest('xbox','PowerOn','owner123',Date.now(),xboxId);
 await assertFails(write(other,xp,xv));await assertFails(write(owner,xp,{...xv,key:'PowerToggle'}));await assertFails(write(owner,xp,{...xv,key:'Launch:game'}));await assertSucceeds(write(owner,xp,xv));await assertSucceeds(remove(ref(bridge,xp)));
 for(const key of ['Apps','Launch:9N3D82TFF6C4']){const req=makeDeviceRequest('xbox',key,'owner123',Date.now(),xboxId);await assertSucceeds(write(owner,xp,req));await assertSucceeds(remove(ref(bridge,xp)));}
 await assertFails(write(owner,xp,{...xv,key:'WakeLaunch:9N3D82TFF6C4'}));
 const sceneRoot='hardwareScenes/owner123',scene=makeRequest('gta6','owner123',Date.now(),'scene-request-12345');
 await assertFails(write(bridge,sceneRoot+'/request',scene));await assertSucceeds(write(owner,sceneRoot+'/request',scene));await assertFails(write(owner,sceneRoot+'/request',{...scene,scene:'game-time'}));
 await assertFails(write(owner,sceneRoot+'/receipts/'+scene.id,{status:'accepted'}));await assertSucceeds(write(bridge,sceneRoot+'/receipts/'+scene.id,{status:'partial'}));await assertSucceeds(remove(ref(bridge,sceneRoot+'/request')));
 await assertFails(write(owner,sceneRoot+'/request',{...scene,scene:'unknown'}));
 }finally{await env.cleanup()}
});
