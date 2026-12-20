import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const allowed=new Set(['GET /state/device/power_mode','GET /menu_native/dynamic/tv_settings/devices/current_input','PUT /menu_native/dynamic/tv_settings/devices/current_input','PUT /key_command/']);
export async function createSideTVTransport({pairingFile=join(homedir(),'.onn65-pairing.json')}={}){
 let pairing;try{pairing=JSON.parse(await readFile(pairingFile,'utf8'))}catch{throw Error('Existing side TV pairing unavailable')}
 const token=pairing.ITEM?.AUTH_TOKEN;
 if(typeof token!=='string'||!token||token.length>256||/[\r\n]/.test(token))throw Error('Side TV pairing authorization unavailable');
 return (method,path,body)=>new Promise((resolve,reject)=>{
  if(!allowed.has(method+' '+path)){reject(Error('Unsupported side TV route'));return}
  // SmartCast uses a factory self-signed certificate. The exception is scoped to
  // the one already-paired TV, and never changes global HTTPS validation.
  const request=https.request({hostname:'192.168.4.40',port:7345,method,path,rejectUnauthorized:false,headers:{AUTH:token,'Content-Type':'application/json'},timeout:6000},response=>{
   let data='';response.setEncoding('utf8');response.on('data',chunk=>{data+=chunk;if(data.length>262144)response.destroy(Error('Response too large'))});response.on('error',()=>reject(Error('Side TV response interrupted')));response.on('end',()=>{try{if(response.statusCode!==200)throw Error();const value=JSON.parse(data);if(value.STATUS?.RESULT!=='SUCCESS')throw Error();resolve(value)}catch{reject(Error('Side TV did not acknowledge the request'))}});
  });
  request.on('timeout',()=>request.destroy());request.on('error',()=>reject(Error('Side TV unreachable; result not verified')));
  if(body)request.write(JSON.stringify(body));request.end();
 });
}
