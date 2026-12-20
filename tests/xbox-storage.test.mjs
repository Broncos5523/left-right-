import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStorage,readGamingSnapshot,storageFromConsoleList} from '../hardware-xbox-network.mjs';
import {executeXboxCommand} from '../hardware-xbox-network-adapter.mjs';
const drive=(id,total,free)=>({storageDeviceId:id,totalSpaceBytes:total,freeSpaceBytes:free});
const response=result=>({status:{errorCode:'OK'},result});
test('storage totals cover all drives and preserve a full drive',()=>{
 assert.deepEqual(normalizeStorage(response([drive('internal',1000,0),drive('usb',2000,500)])),{totalBytes:3000,freeBytes:500,deviceCount:2});
});
test('invalid, duplicate, partial and absent storage are unavailable',()=>{
 for(const value of [null,response([]),response([drive('a',100,101)]),response([drive('a',100,-1)]),response([drive('a',100,1),drive('a',100,1)]),response([drive('a',100,1),{}]),response([drive('a',100,NaN)])])assert.equal(normalizeStorage(value),null);
});
test('storage failure does not break profile and receipt rejects invalid totals',async()=>{
 const snapshot=await readGamingSnapshot({readProfile:async()=>({profileUsers:[{settings:[{id:'Gamertag',value:'Jason'}]}]}),readPresence:async()=>null,readConsole:async()=>null,readStorage:async()=>{throw Error('HTTP 503')},now:()=>123});
 assert.equal(snapshot.gamertag,'Jason');assert.equal(snapshot.storage,null);assert.equal(snapshot.storageStatus,'http-503');
 const run=storage=>executeXboxCommand('Apps',{enabled:true,runner:async()=>({stdout:JSON.stringify({apps:[],snapshot:{observedAt:123,storage}})})});
 assert.deepEqual((await run({totalBytes:100,freeBytes:0,deviceCount:1})).snapshot.storage,{totalBytes:100,freeBytes:0,deviceCount:1});
 assert.equal((await run({totalBytes:100,freeBytes:101,deviceCount:1})).snapshot.storage,undefined);
});

test('console list storage selects only the configured console',()=>{
 const value=response([{id:'other',storageDevices:[drive('otherDrive',999,999)]},{id:'selected',storageDevices:[drive('internal',861140938752,147728273408)]}]);
 assert.deepEqual(normalizeStorage(storageFromConsoleList(value,'selected')),{totalBytes:861140938752,freeBytes:147728273408,deviceCount:1});
 assert.equal(normalizeStorage(storageFromConsoleList(value,'missing')),null);
 assert.equal(normalizeStorage(storageFromConsoleList(response([...value.result,value.result[1]]),'selected')),null);
 assert.equal(normalizeStorage(storageFromConsoleList({...value,status:{errorCode:'XboxNotPaired'}},'selected')),null);
});
