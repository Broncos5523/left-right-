import test from 'node:test';
import assert from 'node:assert/strict';
import {executeXboxPower} from '../hardware-xbox-network-adapter.mjs';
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
