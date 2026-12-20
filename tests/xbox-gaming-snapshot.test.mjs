import test from 'node:test';
import assert from 'node:assert/strict';
import {readGamingSnapshot} from '../hardware-xbox-network.mjs';
import {executeXboxCommand} from '../hardware-xbox-network-adapter.mjs';
import {normalizeGamerpic} from '../hardware-xbox-network.mjs';
test('profile picture passes through both snapshot and companion receipt',async()=>{
 const profile=await readGamingSnapshot({readProfile:async()=>({profileUsers:[{settings:[{id:'Gamertag',value:'Example'},{id:'Gamerscore',value:42580},{id:'GameDisplayPicRaw',value:'http://images-eds.xboxlive.com/image?url=fixture'}]}]}),readPresence:async()=>null,readConsole:async()=>null});
 assert.equal(profile.gamerscore,'42580');assert.match(profile.gamerpic,/^https:\/\/images-eds\.xboxlive\.com/);assert.equal(profile.profileStatus,'ok');
 const result=await executeXboxCommand('Apps',{enabled:true,runner:async()=>({stdout:JSON.stringify({apps:[],snapshot:profile})})});assert.equal(result.snapshot.gamerpic,profile.gamerpic);
});
test('profile diagnostics retain service status without private request errors',async()=>{
 const profile=await readGamingSnapshot({readProfile:async()=>{throw Error('Xbox request failed (HTTP 401) at profile.xboxlive.com PRIVATE')},readPresence:async()=>null,readConsole:async()=>null});assert.equal(profile.profileStatus,'http-401');assert.equal(JSON.stringify(profile).includes('PRIVATE'),false);
});
test('profile pictures reject unrelated hosts and URL credentials',()=>{
 assert.equal(normalizeGamerpic('https://xboxlive.com.evil.example/pic'),null);assert.equal(normalizeGamerpic('https://secret@images.xboxlive.com/pic'),null);assert.equal(normalizeGamerpic('javascript:alert(1)'),null);
});
test('profile snapshot separates account presence and console power',async()=>{
 const snapshot=await readGamingSnapshot({now:()=>1234,readProfile:async()=>({profileUsers:[{settings:[{id:'Gamertag',value:'Test Player'},{id:'Gamerscore',value:'12345'}]}]}),readPresence:async()=>({state:'Online',devices:[{type:'WindowsOneCore',titles:[{name:'PC title',state:'active',placement:'full'}]},{type:'XboxOne',titles:[{name:'Console title',state:'active',placement:'full'}]}]}),readConsole:async()=>({status:{errorCode:'OK'},powerState:'On'})});
 assert.equal(snapshot.gamertag,'Test Player');assert.equal(snapshot.currentTitle,'Console title');assert.equal(snapshot.gamerscore,'12345');assert.equal(snapshot.consolePower,'On');assert.equal(snapshot.observedAt,1234);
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
test('last played selects newest console game, excluding apps and PC history',async()=>{
 const item=(name,type,devices,time,titleId)=>({name,type,devices,titleId,titleHistory:{lastTimePlayed:new Date(time).toISOString()}});
 const value=await readGamingSnapshot({now:()=>5000,readProfile:async()=>null,readPresence:async()=>({state:'Offline'}),readConsole:async()=>null,readHistory:async()=>({titles:[item('Old game','Game',['XboxOne'],1000,'1'),item('New game','Game',['XboxSeriesX'],3000,'2'),item('PC game','Game',['PC'],4000,'3'),item('Media Player','Application',['XboxOne'],4500,'4')]})});
 assert.equal(value.lastTitle,'New game');assert.equal(value.lastTitleId,'2');assert.equal(value.lastPlayedAt,new Date(3000).toISOString());
});
test('account online on another device never overrides known console standby',async()=>{
 const value=await readGamingSnapshot({readProfile:async()=>null,readPresence:async()=>({state:'Online',devices:[{type:'XboxOne',titles:[{id:'123',name:'Stale game',state:'active',placement:'full'}]}]}),readConsole:async()=>({status:{errorCode:'OK'},powerState:'ConnectedStandby'})});assert.equal(value.currentTitle,null);
});
