import {discoverRokuApps,launchInstalledRokuApp} from './hardware-roku-apps.mjs';
import {validateDeviceRequest,rokuDevices} from './hardware-device-protocol.mjs';
import {isIP} from 'node:net';
export async function executeRokuRequest(request,{uid,now=Date.now(),addresses,seen,fetcher=fetch}){
 if(!validateDeviceRequest(request,uid,now)||!rokuDevices.includes(request.device))throw Error('Invalid or expired request');
 if(!(seen instanceof Map))throw Error('Replay protection required');
 for(const [id,expiry] of seen)if(expiry<=now)seen.delete(id);
 if(seen.has(request.id))throw Error('Duplicate request');
 const ip=addresses?.[request.device];
 if(isIP(ip||'')!==4||! /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip))throw Error('Configure a private Roku IPv4 address');
 seen.set(request.id,request.expiresAt);
 if(request.key==='Apps')return {id:request.id,device:request.device,status:'accepted',apps:await discoverRokuApps(ip,fetcher)};
 if(request.key.startsWith('Launch:'))return {id:request.id,device:request.device,...await launchInstalledRokuApp(ip,request.key.slice(7),fetcher)};
 const response=await fetcher('http://'+ip+':8060/keypress/'+request.key,{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('Roku HTTP '+response.status);
 return {id:request.id,device:request.device,status:'accepted'};
}
