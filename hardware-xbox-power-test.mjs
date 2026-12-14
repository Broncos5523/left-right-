// Explicit, local-only Xbox power acceptance test. No toggle or activity.
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {readHarmonyConfig,xboxPowerCandidates} from './hardware-xbox-power-discovery.mjs';
const key=process.argv[2];
if(!['PowerOn','PowerOff'].includes(key))throw Error('Choose PowerOn or PowerOff');
const deviceId='84057133';
let config;
for(const p of fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x))){
 try{
 const args=fs.readFileSync('/proc/'+p+'/cmdline','utf8').split('\0');
 if(!args.some(a=>/(^|\/)harmony-bridge\.mjs$/.test(a)))continue;
 const env=fs.readFileSync('/proc/'+p+'/environ','utf8').split('\0');
 const ip=env.find(x=>x.startsWith('HARMONY_IP='))?.slice(11);
 const hub=env.find(x=>x.startsWith('HARMONY_ID='))?.slice(11);
 if(ip&&hub){config={ip,hub};break}
 }catch{}
}
if(!config)throw Error('Existing Harmony configuration not found');
const candidates=xboxPowerCandidates(await readHarmonyConfig(config));
if(!candidates.some(d=>d.deviceId===deviceId&&d.discrete&&d.commands.includes(key)))throw Error('Configured Xbox discrete power mapping not confirmed');
await new Promise((resolve,reject)=>{
 const id=randomUUID(),ws=new WebSocket('ws://'+config.ip+':8088/?domain=svcs.myharmony.com&hubId='+encodeURIComponent(config.hub));
 let done=false;
 const finish=(err)=>{if(done)return;done=true;clearTimeout(timer);try{ws.close()}catch{};err?reject(err):resolve()};
 const timer=setTimeout(()=>finish(Error('Hub acknowledgment timed out; inspect Xbox before retrying')),5000);
 ws.addEventListener('open',()=>{try{ws.send(JSON.stringify({hubId:config.hub,timeout:30,hbus:{cmd:'vnd.logitech.harmony/vnd.logitech.harmony.engine?holdAction',id,params:{status:'pressrelease',timestamp:'0',verb:'render',action:JSON.stringify({command:key,type:'IRCommand',deviceId})}}}))}catch(e){finish(e)}});
 ws.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(String(m.id)===id)finish(Number(m.code)===200?null:Error('Hub rejected command'))}catch{}});
 ws.addEventListener('error',()=>finish(Error('Harmony connection failed')));
 ws.addEventListener('close',()=>finish(Error('Connection closed before acknowledgment')));
});
console.log('Xbox '+key+' acknowledged by Harmony. Check actual console power.');
