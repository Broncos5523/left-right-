import test from 'node:test';
import assert from 'node:assert/strict';
import {readGamingSnapshot} from '../hardware-xbox-network.mjs';
import {executeXboxCommand} from '../hardware-xbox-network-adapter.mjs';
test('profile snapshot separates account presence and console power',async()=>{
 const snapshot=await readGamingSnapshot({now:()=>1234,readProfile:async()=>({profileUsers:[{settings:[{id:'Gamertag',value:'Test Player'},{id:'Gamerscore',value:'12345'}]}]}),readPresence:async()=>({state:'Online',devices:[{type:'WindowsOneCore',titles:[{name:'PC title',state:'active',placement:'full'}]},{type:'XboxOne',titles:[{name:'Console title',state:'active',placement:'full'}]}]}),readConsole:async()=>({status:{errorCode:'OK'},powerState:'ConnectedStandby'})});
 assert.equal(snapshot.gamertag,'Test Player');assert.equal(snapshot.currentTitle,'Console title');assert.equal(snapshot.gamerscore,'12345');assert.equal(snapshot.consolePower,'ConnectedStandby');assert.equal(snapshot.observedAt,1234);
});
test('optional API failures produce unknown fields without failing inventory',async()=>{
 const fail=async()=>{throw Error('Account API unavailable')};
 const value=await readGamingSnapshot({readProfile:fail,readPresence:fail,readConsole:fail});
 assert.equal(value.gamertag,null);assert.equal(value.accountState,null);assert.equal(value.consolePower,null);
});
test('offline and dashboard activity never become a current playing title',async()=>{
 const value=await readGamingSnapshot({readProfile:async()=>null,readPresence:async()=>({state:'Offline',devices:[{type:'XboxOne',titles:[{name:'Old game',state:'active',placement:'full'}]}]}),readConsole:async()=>null});
 assert.equal(value.currentTitle,null);
});
test('adapter forwards only bounded display fields, never raw auth responses',async()=>{
 const value=await executeXboxCommand('Apps',{enabled:true,runner:async(_exe,args)=>{assert.equal(args[1],'library');return {stdout:JSON.stringify({apps:[],snapshot:{observedAt:1234,gamertag:'Test',token:'PRIVATE',xuid:'PRIVATE'}})}}});
 assert.equal(value.snapshot.gamertag,'Test');assert.equal('token' in value.snapshot,false);assert.equal('xuid' in value.snapshot,false);
});
