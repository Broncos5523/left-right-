// Read-only local Harmony configuration inspection; never sends a device command.
// Run on the existing LAN host with its existing HARMONY_IP and HARMONY_ID.
import {randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {pathToFileURL} from 'node:url';
export function xboxPowerCandidates(config){
 if(!Array.isArray(config?.device))throw Error('Unexpected Harmony configuration');
 return config.device.filter(d=>/xbox/i.test([d.label,d.model,d.deviceModel,d.name].filter(Boolean).join(' '))).map(d=>{
  const id=String(d.id??'');
  const keys=new Set();
  for(const group of Array.isArray(d.controlGroup)?d.controlGroup:[])for(const fn of Array.isArray(group.function)?group.function:[]){
   try{const a=typeof fn.action==='string'?JSON.parse(fn.action):fn.action;
    if(String(a?.deviceId)===id&&['PowerOn','PowerOff','PowerToggle'].includes(a?.command))keys.add(a.command);
   }catch{}
  }
  return {deviceId:id,label:String(d.label??d.name??'Xbox'),commands:[...keys].sort(),discrete:keys.has('PowerOn')&&keys.has('PowerOff')};
 }).filter(d=>/^\d+$/.test(d.deviceId));
}
export async function readHarmonyConfig({ip,hub,Socket=WebSocket}){
 if(isIP(ip||'')!==4||!/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip)||!/^\d+$/.test(hub||''))throw Error('Existing private Harmony IP and hub ID required');
 const id=randomUUID();
 return new Promise((resolve,reject)=>{
  const ws=new Socket('ws://'+ip+':8088/?domain=svcs.myharmony.com&hubId='+encodeURIComponent(hub));let done=false;
  function finish(err,value){if(done)return;done=true;clearTimeout(timer);try{ws.close()}catch{};err?reject(err):resolve(value)}
  const timer=setTimeout(()=>finish(Error('Harmony config query timed out')),10000);
  ws.addEventListener('open',()=>{try{ws.send(JSON.stringify({hubId:hub,timeout:30,hbus:{cmd:'vnd.logitech.harmony/vnd.logitech.harmony.engine?config',id,params:{verb:'get'}}}))}catch(e){finish(e)}});
  ws.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(String(m.id)!==id)return;if(Number(m.code)!==200)return finish(Error('Harmony config rejected'));finish(null,m.data)}catch{}});
  ws.addEventListener('error',()=>finish(Error('Harmony connection failed')));
  ws.addEventListener('close',()=>finish(Error('Harmony connection closed')));
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const candidates=xboxPowerCandidates(await readHarmonyConfig({ip:process.env.HARMONY_IP,hub:process.env.HARMONY_ID}));console.log(JSON.stringify({candidates,physicalPowerVerified:false},null,2));}
 catch(e){console.error(e.message);process.exitCode=1}
}
