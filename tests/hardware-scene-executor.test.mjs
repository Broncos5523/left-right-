import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneIds,makeRequest} from '../hardware-scene-protocol.mjs';
import {sceneSteps,executeSceneRequest} from '../hardware-scene-executor.mjs';
const uid='owner',now=1800000000000,id='scene-request-12345',token='a'.repeat(32);
// Mock direct Roku discovery and launch separately from local Harmony.
const rokuApps='<apps><app id="883742">GLANCE Zone</app><app id="123132">Xfinity Stream</app><app id="837">YouTube</app></apps>';
function rokuResponse(url,opts){
 if(url.endsWith('/query/apps')){assert.notEqual(opts.method,'POST');return {ok:true,text:async()=>rokuApps};}
 assert.match(url,/^http:\/\/192\.168\.4\.(39|43|44):8060\/launch\/(883742|123132|837)$/);
 assert.equal(opts.method,'POST');assert.equal(opts.headers?.Authorization,undefined);return {ok:true};
}
test('existing room scenes use only confirmed mappings',()=>{
 assert.equal(sceneIds.length,11);
 assert.deepEqual(sceneSteps('playstation-5'),[]);
 for(const scene of sceneIds.filter(id=>!['playstation-5','madden-franchise','madden-franchise-restore'].includes(id))){
  const steps=sceneSteps(scene);
  assert.equal(steps[0].body.command,['game-time','nfl-game-day','first-amendment-audits'].includes(scene)?'InputHdmi2':'InputHdmi3');
  assert.equal(steps.length,['game-time','nfl-game-day'].includes(scene)?6:1);
 }
 assert.equal(sceneSteps('game-time').at(-1).body.app,'xfinity');
 assert.equal(sceneSteps('nfl-game-day').at(-1).body.app,'youtube');
 assert.throws(()=>sceneSteps('unknown'),/Unsupported/);
});
test('sports room uses loopback and reports partial, never claims Xbox power changed',async()=>{
 const calls=[];const request=makeRequest('nfl-game-day',uid,now,id);
 const options={uid,now,token,seen:new Map(),fetcher:async(url,opts)=>{if(url.includes(':8060/')){calls.push([url,null]);return rokuResponse(url,opts)}calls.push([url,JSON.parse(opts.body)]);assert.equal(opts.headers.Authorization,'Bearer '+token);assert.equal(opts.redirect,'error');return {ok:true,json:async()=>({accepted:true,onn:{launchSent:true},message:'ack',verified:false})}}};
 const receipt=await executeSceneRequest(request,options);assert.equal(receipt.status,'partial');assert.equal(receipt.steps.length,6);assert.equal(calls.length,9);assert.ok(receipt.manual[0].includes('Xbox power'));assert.ok(receipt.manual[1].includes('Soundbar handles source selection'));assert.deepEqual(calls.filter(([url])=>url.includes('/launch/')).map(([url])=>url),['http://192.168.4.43:8060/launch/883742','http://192.168.4.44:8060/launch/883742','http://192.168.4.39:8060/launch/837']);assert.equal(calls.filter(([url])=>url.startsWith('http://127.0.0.1:8787/')).length,3);
 await assert.rejects(executeSceneRequest(request,options),/Duplicate/);assert.equal(calls.length,9);
});
test('expired or unauthenticated requests fail without hardware access',async()=>{
 const request=makeRequest('game-time',uid,now,id),fetcher=()=>{throw Error('unexpected network')};
 await assert.rejects(executeSceneRequest(request,{uid,now:now+30000,token,seen:new Map(),fetcher}),/expired/);
 await assert.rejects(executeSceneRequest(request,{uid:'other',now,token,seen:new Map(),fetcher}),/Invalid/);
 await assert.rejects(executeSceneRequest(request,{uid,now,token:'',seen:new Map(),fetcher}),/disabled/);
});
test('a failed step is explicit and remaining mapped steps still execute',async()=>{
 let calls=0;
 const receipt=await executeSceneRequest(makeRequest('game-time',uid,now,id),{uid,now,token,seen:new Map(),fetcher:async(url,opts)=>{calls++;return url.includes(':8060/')?rokuResponse(url,opts):calls===1?{ok:false,status:502}:{ok:true,json:async()=>({onn:{launchSent:true},message:'ack'})}}});
 assert.equal(calls,9);assert.equal(receipt.status,'failed');assert.equal(receipt.steps[0].status,'failed');assert.equal(receipt.steps.at(-1).status,'accepted');
});

test('only Xbox scenes send network wake, never automatic power off',async()=>{
 for(const scene of sceneIds.filter(id=>!['playstation-5','madden-franchise','madden-franchise-restore'].includes(id))){const commands=[];const receipt=await executeSceneRequest(makeRequest(scene,uid,now,id),{uid,now,token,seen:new Map(),xboxEnabled:true,xboxExecutor:async(key)=>{commands.push(key);return {status:'accepted'}},fetcher:async(url,opts)=>url.includes(':8060/')?rokuResponse(url,opts):({ok:true,json:async()=>({accepted:true,onn:{launchSent:true},message:'ack'})})});const gaming=['xbox-and-chill','nba-2k27','play-madden','gta6','watch-wwe'].includes(scene);const product={'nba-2k27':'9N3D82TFF6C4','play-madden':'9NJ6F163VF8C','gta6':'9NL3WWNZLZZN'}[scene];assert.deepEqual(commands,gaming?[product?'WakeLaunch:'+product:'PowerOn']:[]);assert.equal(receipt.steps.some(s=>s.label===(product?'Xbox Network Game Launch':'Xbox Network Power On')),gaming);}
});

test('Game Time launches only the confirmed direct Roku apps',async()=>{const launches=[];const receipt=await executeSceneRequest(makeRequest('game-time',uid,now,id),{uid,now,token,seen:new Map(),fetcher:async(url,opts)=>{if(url.includes(':8060/')){if(url.includes('/launch/'))launches.push(url);return rokuResponse(url,opts)}return {ok:true,json:async()=>({accepted:true,onn:{launchSent:true},message:'ack'})}}});assert.equal(receipt.status,'partial');assert.deepEqual(launches,['http://192.168.4.43:8060/launch/883742','http://192.168.4.44:8060/launch/883742','http://192.168.4.39:8060/launch/123132']);});


test('PS5 scene requires opt-in and never invokes room, Xbox, Roku or Harmony routes',async()=>{
 const request=makeRequest('playstation-5',uid,now,id),calls=[];
 const options={uid,now,seen:new Map(),sideTVEnabled:true,sideTVExecutor:async(key,{enabled})=>{assert.equal(enabled,true);calls.push(key);return {status:'accepted',verified:true}},fetcher:async()=>{throw Error('Unexpected room command')},xboxExecutor:async()=>{throw Error('Unexpected Xbox command')}};
 const result=await executeSceneRequest(request,options);assert.deepEqual(calls,['PowerOn','InputHdmi2']);assert.equal(result.status,'partial');assert.equal(result.id,id);assert.ok(result.steps.every(s=>s.device==='side-65'));
 await assert.rejects(executeSceneRequest(request,{...options,seen:new Map(),sideTVEnabled:false}),/not enabled/);
 await assert.rejects(executeSceneRequest(request,options),/Duplicate/);
});


test('enabling only side TV cannot enable previously disabled room scenes',async()=>{
 await assert.rejects(executeSceneRequest(makeRequest('game-time',uid,now,id),{uid,now,token,seen:new Map(),sideTVEnabled:true,roomScenesEnabled:false,fetcher:async()=>{throw Error('Must not send a room command')}}),/Room scenes are not enabled/);
});
