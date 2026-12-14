import test from 'node:test';
import assert from 'node:assert/strict';
import {localCommandRoute,executeLocalCommand} from '../hardware-local-command-adapter.mjs';
const token='a'.repeat(32);
test('maps only existing tested soundbar and GLANCE routes',()=>{
 for(const key of ['PowerOn','PowerOff','VolumeDown','VolumeUp','Mute','InputHdmi2','InputHdmi3','InputBluetooth'])assert.deepEqual(localCommandRoute('soundbar',key),{path:'/command',body:{command:key},timeout:8000});
 assert.equal(localCommandRoute('apple-tv','Glance').path,'/apple/glance');
 for(const [d,k] of [['apple-tv','PowerOn'],['soundbar','RcaPowerToggle'],['soundbar','http://evil.test'],['unknown','Glance']])assert.throws(()=>localCommandRoute(d,k),/Unsupported/);
});
test('sends exact authenticated loopback request and reports unverified state',async()=>{
 const fetcher=async(url,opts)=>{assert.equal(url,'http://127.0.0.1:8787/command');assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Bearer '+token);assert.equal(opts.redirect,'error');assert.deepEqual(JSON.parse(opts.body),{command:'VolumeUp'});return {ok:true,json:async()=>({accepted:true})}};
 assert.deepEqual(await executeLocalCommand('soundbar','VolumeUp',{token,fetcher}),{status:'accepted',verified:false,message:'Harmony acknowledged command; equipment response unverified'});
});
test('reuses existing GLANCE sequence as one call',async()=>{
 let calls=0;
 const receipt=await executeLocalCommand('apple-tv','Glance',{token,fetcher:async(url,opts)=>{calls++;assert.equal(url,'http://127.0.0.1:8787/apple/glance');assert.equal(opts.body,'{}');return {ok:true,json:async()=>({message:'GLANCE navigation acknowledged; verify app on Corner TV.',verified:false})}}});
 assert.equal(calls,1);assert.equal(receipt.verified,false);
});
test('fails closed with absent credentials or rejected or malformed response',async()=>{
 const blocked=()=>{throw Error('unexpected network request')};
 await assert.rejects(executeLocalCommand('soundbar','Mute',{token:'bad',fetcher:blocked}),/authorization/);
 await assert.rejects(executeLocalCommand('soundbar','Mute',{token,fetcher:async()=>({ok:false,status:401})}),/HTTP 401/);
 await assert.rejects(executeLocalCommand('soundbar','Mute',{token,fetcher:async()=>({ok:true,json:async()=>({})})}),/No Harmony/);
});

test('Onn commands use only existing server and portrait routes',async()=>{
 assert.deepEqual(localCommandRoute('onn-server','Status'),{path:'/onn/status',body:{device:'server'},timeout:35000});
 assert.deepEqual(localCommandRoute('onn-portrait','RestoreBoard'),{path:'/onn/launch',body:{device:'portrait'},timeout:35000});
 assert.throws(()=>localCommandRoute('onn-portrait','Port'),/Unsupported/);
 const receipt=await executeLocalCommand('onn-portrait','RestoreBoard',{token,fetcher:async(url,opts)=>{assert.equal(url,'http://127.0.0.1:8787/onn/launch');assert.deepEqual(JSON.parse(opts.body),{device:'portrait'});return {ok:true,json:async()=>({onn:{connected:true,browser:true,launchSent:true,note:'Board contents not verified'}})}}});
 assert.equal(receipt.verified,false);assert.match(receipt.message,/TV Bro foreground/);
 await assert.rejects(executeLocalCommand('onn-server','RestoreBoard',{token,fetcher:async()=>({ok:true,json:async()=>({onn:{connected:true,browser:true,note:'Status only'}})})}),/No board launch acknowledgment/);
});
