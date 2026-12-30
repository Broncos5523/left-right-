'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {recover,snapshotRole,launchArgs,validId,validTarget}=require('./cave-boot-recovery.cjs');
const d={role:'portrait',target:'192.168.4.37:5555',pkg:'com.goodtoolapps.zeus',url:'http://192.168.4.27:8795/tv32-portrait-map.html?rotate=ccw',identity:'1029384756abcdef',active:true};
function io(options={}){let calls=[],x={ready:async()=>options.ready!==false,connect:async()=>options.online!==false,identity:async()=>options.id||d.identity,foreground:async()=>options.foreground||'com.google.android.apps.tv.launcherx',launch:async()=>{calls.push('launch');options.foreground=d.pkg}};return {x,calls};}
test('network not ready never launches',async()=>{let {x,calls}=io({ready:false});a.equal((await recover([d],x)).portrait,'network');a.equal(calls.length,0)});
test('offline device waits without erasing prior state',async()=>{let {x,calls}=io({online:false});a.equal((await recover([d],x)).portrait,'offline');a.equal(calls.length,0);a.equal(snapshotRole({...d},null,null).active,true)});
test('reassigned address with wrong device identity never launches',async()=>{let {x,calls}=io({id:'0011223344556677'});a.equal((await recover([d],x)).portrait,'identity-mismatch');a.equal(calls.length,0)});
test('restores only approved browser on known device',async()=>{let {x,calls}=io();let r=await recover([d],x);a.equal(r.portrait,'restored');a.equal(calls.length,1);await recover([d],x,r);a.equal(calls.length,1)});
test('does not take over YouTube or another deliberately launched app',async()=>{let {x,calls}=io({foreground:'com.google.android.youtube.tv'});a.equal((await recover([d],x)).portrait,'other-app-active');a.equal(calls.length,0)});
test('foreground board stays mounted',async()=>{let {x,calls}=io({foreground:d.pkg});a.equal((await recover([d],x)).portrait,'already-running');a.equal(calls.length,0)});
test('previously stopped board is not restored',async()=>{let {x,calls}=io();a.equal((await recover([{...d,active:false}],x)).portrait,'previously-not-active');a.equal(calls.length,0)});
test('rechecks identity before dispatch',async()=>{let {x,calls}=io();let n=0;x.identity=async()=>++n===1?d.identity:'0011223344556677';a.equal((await recover([d],x)).portrait,'identity-mismatch');a.equal(calls.length,0)});
test('stale offline result retried after eero resumes',async()=>{let {x,calls}=io();a.equal((await recover([d],x,{portrait:'offline'})).portrait,'restored');a.equal(calls.length,1)});
test('state snapshot captures changed app without unverified identity',()=>{a.equal(snapshotRole({...d},d.identity,'com.youtube').active,false);a.equal(snapshotRole({...d},'0011223344556677','com.youtube').active,true)});
test('only approved LAN CIDR and valid endpoints',()=>{a.equal(validTarget('192.168.4.37:5555'),true);a.equal(validTarget('192.168.4.37:99999'),false);a.equal(validTarget('192.168.5.37:5555'),false);a.equal(validId('0000000000000000'),false);a.equal(launchArgs(d).includes(d.url),true)});
