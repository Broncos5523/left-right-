import test from 'node:test';
import assert from 'node:assert/strict';
import {executeSideTVControl,executePlayStationTVScene} from '../hardware-side-tv-control.mjs';
const response=ITEMS=>({STATUS:{RESULT:'SUCCESS'},ITEMS});
test('HDMI selection resolves canonical id, uses fresh hash and verifies result',async()=>{
 let changed=false;const calls=[];
 const call=async(method,path,body)=>{calls.push({method,path,body});if(path.endsWith('name_input'))return response([{CNAME:'hdmi2',NAME:'HDMI-2',ENABLED:'FALSE',VALUE:{NAME:'HDMI-2'}}]);if(method==='PUT'){changed=true;return response([])}return response([{VALUE:changed?'HDMI-2':'SMARTCAST',HASHVAL:77,ENABLED:'FALSE'}])};
 const result=await executeSideTVControl('InputHdmi2',{call,sleep:async()=>{}});assert.equal(result.verified,true);assert.deepEqual(calls[2].body,{REQUEST:'MODIFY',VALUE:'hdmi2',HASHVAL:77});
});
test('renamed HDMI 1 is already selected and sends no write',async()=>{
 const call=async(method,path)=>{assert.equal(method,'GET');return path.endsWith('name_input')?response([{CNAME:'hdmi1',NAME:'HDMI-1',VALUE:{NAME:'Roku Streaming'}}]):response([{VALUE:'Roku Streaming',HASHVAL:88}])};
 assert.equal((await executeSideTVControl('InputHdmi1',{call})).verified,true);
});
test('HTTP success without SmartCast SUCCESS does not count as execution',async()=>{await assert.rejects(executeSideTVControl('Status',{call:async()=>({STATUS:{RESULT:'FAILURE'}})}),/did not acknowledge/)});
test('scene invokes only side TV commands and reports missing console wake',async()=>{const calls=[];const result=await executePlayStationTVScene({tv:async key=>{calls.push(key);return {status:'accepted',verified:true}}});assert.deepEqual(calls,['PowerOn','InputHdmi2']);assert.equal(result.status,'partial');assert.equal(result.verified,false);assert.ok(result.steps.every(v=>v.device==='side-65'))});
test('unverified power stops scene before HDMI or console wake',async()=>{const calls=[];await assert.rejects(executePlayStationTVScene({tv:async key=>{calls.push(key);return {status:'accepted',verified:false}},ps5Wake:async()=>{throw Error('must not call')}}),/not verified/);assert.deepEqual(calls,['PowerOn'])});
