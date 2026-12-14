import test from 'node:test';
import assert from 'node:assert/strict';
import {xboxPowerCandidates,readHarmonyConfig} from '../hardware-xbox-power-discovery.mjs';
const dev=(id,label,commands)=>({id,label,controlGroup:[{function:commands.map(command=>({action:JSON.stringify({command,deviceId:id,type:'IRCommand'})}))}]});
test('distinguishes discrete Xbox power from toggle and ignores other devices',()=>{
 const result=xboxPowerCandidates({device:[dev('11','Xbox Series X',['PowerOn','PowerOff','VolumeUp']),dev('12','Xbox One',['PowerToggle']),dev('13','RCA',['PowerOn','PowerOff'])]});
 assert.deepEqual(result,[{deviceId:'11',label:'Xbox Series X',commands:['PowerOff','PowerOn'],discrete:true},{deviceId:'12',label:'Xbox One',commands:['PowerToggle'],discrete:false}]);
});
test('read-only websocket requests config and no holdAction',async()=>{
 class Socket{constructor(url){assert.equal(url,'ws://192.168.1.1:8088/?domain=svcs.myharmony.com&hubId=123');this.handlers={};queueMicrotask(()=>this.handlers.open())}addEventListener(name,fn){this.handlers[name]=fn}send(value){const request=JSON.parse(value);assert.equal(request.hbus.cmd,'vnd.logitech.harmony/vnd.logitech.harmony.engine?config');assert.equal(request.hbus.params.verb,'get');queueMicrotask(()=>this.handlers.message({data:JSON.stringify({id:request.hbus.id,code:200,data:{device:[]}})}))}close(){}}
 assert.deepEqual(await readHarmonyConfig({ip:'192.168.1.1',hub:'123',Socket}),{device:[]});
 await assert.rejects(readHarmonyConfig({ip:'8.8.8.8',hub:'123',Socket}),/private Harmony/);
});
