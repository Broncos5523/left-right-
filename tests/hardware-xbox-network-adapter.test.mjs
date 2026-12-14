import test from 'node:test';
import assert from 'node:assert/strict';
import {executeXboxPower,executeXboxCommand} from '../hardware-xbox-network-adapter.mjs';
test('disabled Xbox and unsupported commands never invoke local utility',async()=>{
 const runner=()=>{throw Error('unexpected execution')};
 await assert.rejects(executeXboxPower('PowerOn',{runner}),/not enabled/);
 await assert.rejects(executeXboxPower('PowerToggle',{enabled:true,runner}),/Unsupported/);
});
test('discrete power uses fixed executable and arguments, not Harmony',async()=>{
 for(const [key,arg] of [['PowerOn','on'],['PowerOff','off']]){
 const result=await executeXboxPower(key,{enabled:true,runner:async(exe,args,options)=>{assert.equal(exe,process.execPath);assert.match(args[0],/hardware-xbox-network\.mjs$/);assert.equal(args[1],arg);assert.equal(args.length,2);assert.equal(options.shell,undefined);return {stdout:JSON.stringify({status:'accepted',verified:false})}}});
 assert.equal(result.verified,false);assert.match(result.message,/Xbox Network/);
 }
});
test('unknown outcome does not retry or leak process error',async()=>{
 let calls=0;
 await assert.rejects(executeXboxPower('PowerOff',{enabled:true,runner:async()=>{calls++;throw Error('private token fixture')}}),/inspect console before retrying/);assert.equal(calls,1);
});

test('library and launch are bounded; wake-launch is scene only',async()=>{
 const runner=async(exe,args)=>{assert.equal(exe,process.execPath);return {stdout:JSON.stringify(args[1]==='apps'?[{name:'NBA 2K27',productId:'9N3D82TFF6C4',type:'Game'}]:{status:'accepted',verified:false})}};
 const list=await executeXboxCommand('Apps',{enabled:true,runner});assert.deepEqual(list.apps,[{name:'NBA 2K27',id:'9N3D82TFF6C4',type:'Game'}]);
 await assert.rejects(executeXboxCommand('WakeLaunch:9N3D82TFF6C4',{enabled:true,runner}),/Unsupported/);
 await assert.rejects(executeXboxCommand('Launch:../../etc',{enabled:true,runner}),/Unsupported/);
 assert.equal((await executeXboxCommand('Launch:9N3D82TFF6C4',{enabled:true,runner})).status,'accepted');
 assert.equal((await executeXboxCommand('WakeLaunch:9N3D82TFF6C4',{enabled:true,scene:true,runner})).status,'accepted');
});
