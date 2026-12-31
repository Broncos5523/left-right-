import test from 'node:test';
import assert from 'node:assert/strict';
import {roles,boardURL,launchArgs,executeFranchiseScene,configureFranchiseScene} from '../madden-franchise-scene.mjs';
import {makeRequest} from '../hardware-scene-protocol.mjs';
import {executeSceneRequest,sceneSteps} from '../hardware-scene-executor.mjs';
const origin='http://192.168.4.200:8796/';
const targets=roles.map((role,i)=>({role,target:role==='bottom'?'emulator-5554':'192.168.4.'+(200+i)+':5555',pkg:role==='left'||role==='right'?'com.amazon.cloud9':'com.phlox.tvwebbrowser',restoreUrl:role==='bottom'?'http://192.168.4.200:8795/rotation-preview/index.html':role==='top-right'?'http://192.168.4.200:8794/follow.html':role==='top-left'?'https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-left':'https://broncos5523.github.io/left-right-/'+role+'.html',identity:String(i+1).padStart(16,'0')}));
const config={origin,targets};
function fixture(options={}){
 let current=options.active||[],calls=[];
 const io={ready:async u=>options.ready!==false,connect:async t=>options.offline!==t,identity:async t=>options.wrongIdentity===t?'ffffffffffffffff':targets.find(d=>d.target===t)?.identity,hasBrowser:async d=>options.noBrowser!==d.target,launch:async(d,u)=>{calls.push({role:d.role,url:u});if(options.launchFails===d.role)throw Error('mock failure')}};
 const args={config,io,loadActive:()=>current,saveActive:a=>{current=a}};
 return {args,calls,getActive:()=>current};
}
test('exact five-role URL contract; no center, side or portrait role',()=>{
 assert.deepEqual(roles,['top-left','top-right','left','right','bottom']);
 assert.throws(()=>boardURL(origin,'center'));assert.throws(()=>boardURL('https://example.com:8796/','left'));
 const {args}=fixture();assert.equal(launchArgs(targets[2],boardURL(origin,'left')).includes('com.amazon.cloud9'),true);
});
test('launch all five once; restore returns only recorded targets',async()=>{
 const f=fixture();const a=await executeFranchiseScene(f.args);
 assert.equal(a.status,'accepted');assert.deepEqual(f.calls.map(c=>c.role),roles);assert.deepEqual(f.calls.map(c=>c.url),roles.map(r=>boardURL(origin,r)));assert.deepEqual(f.getActive(),roles);
 const b=await executeFranchiseScene({...f.args,restore:true});assert.equal(b.status,'accepted');assert.deepEqual(f.calls.slice(5).map(c=>c.url),targets.map(d=>d.restoreUrl));assert.deepEqual(f.getActive(),[]);
});
test('offline, wrong identity, missing browser or unavailable URL fails closed',async()=>{
 for(const opt of [{offline:targets[2].target},{wrongIdentity:targets[0].target},{noBrowser:targets[1].target},{ready:false}]){
  const f=fixture(opt);const a=await executeFranchiseScene(f.args);assert.equal(a.status,'rejected');assert.equal(f.calls.length,0);assert.deepEqual(f.getActive(),[]);
 }
});
test('partial failure retained for repair, no extra targets',async()=>{
 const f=fixture({launchFails:'left'}),r=await executeFranchiseScene(f.args);
 assert.equal(r.status,'partial');assert.deepEqual(f.getActive(),roles);assert.equal(r.steps.filter(x=>x.status==='failed').length,1);
});
test('configure pins all 5 with no hardware launch',async()=>{
 const f=fixture();let saved;
 const result=await configureFranchiseScene({origin,targets:targets.map(({identity,...d})=>d),io:f.args.io,save:c=>saved=c});
 assert.deepEqual(result.roles,roles);assert.deepEqual(saved,config);assert.equal(f.calls.length,0);
});
test('scene protocol dispatch only local franchise executor, no Xbox/audio or Roku',async()=>{
 const uid='fixture',now=1800000000000,id='scene-fixture-123456',token='b'.repeat(32);
 const entered=[];
 const options={uid,now,seen:new Map(),token,roomScenesEnabled:true,franchiseReady:()=>true,franchiseActive:()=>[],franchiseExecutor:async v=>{entered.push(v);return {status:'accepted',steps:[]}},fetcher:async()=>{throw Error('Unexpected Harmony call')},xboxEnabled:true,xboxExecutor:async()=>{throw Error('Unexpected Xbox call')}};
 for(const scene of ['madden-franchise','madden-franchise-restore']){
  assert.deepEqual(sceneSteps(scene),[]);
  const r=await executeSceneRequest(makeRequest(scene,uid,now,id),{...options,seen:new Map()});assert.equal(r.status,'accepted');
 }
 assert.deepEqual(entered,[{restore:false},{restore:true}]);
 await assert.rejects(executeSceneRequest(makeRequest('madden-franchise',uid,now,id),{...options,seen:new Map(),franchiseReady:()=>false}),/configure/);
});
test('original Madden still has original game launch; active franchise restores first',async()=>{
 const uid='fixture',now=1800000000000,id='scene-fixture-123456',token='b'.repeat(32),calls=[];
 const options={uid,now,seen:new Map(),token,franchiseActive:()=>['left'],franchiseExecutor:async v=>{calls.push('restore');return{status:'accepted'}},fetcher:async(u)=>{calls.push(u);return {ok:true,json:async()=>({accepted:true})}},xboxEnabled:true,xboxExecutor:async key=>{calls.push(key);return{status:'accepted'}}};
 const r=await executeSceneRequest(makeRequest('play-madden',uid,now,id),options);assert.equal(r.status,'partial');assert.deepEqual(calls,['restore','http://127.0.0.1:8787/command','WakeLaunch:9NJ6F163VF8C']);
});

test('short hexadecimal Android IDs preserve identity and are zero-padded, not rejected',async()=>{
 const f=fixture();let saved;const shortIO={...f.args.io,identity:async t=>t===targets[1].target?'abc1234567890':f.args.io.identity(t)};
 await configureFranchiseScene({origin,targets:targets.map(({identity,...d})=>d),io:shortIO,save:c=>saved=c});
 assert.equal(saved.targets[1].identity,'000abc1234567890');
 const r=await executeFranchiseScene({...f.args,config:saved,io:shortIO});assert.equal(r.status,'accepted');
});
