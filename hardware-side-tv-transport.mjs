import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const allowed=new Set(['GET /state/device/power_mode','GET /menu_native/dynamic/tv_settings/devices/name_input','GET /menu_native/dynamic/tv_settings/devices','GET /menu_native/dynamic/tv_settings/devices/current_input','PUT /menu_native/dynamic/tv_settings/devices/current_input','PUT /key_command/']);
export async function createSideTVTransport({pairingFile=join(homedir(),'.onn65-pairing.json'),requestFactory=https.request}={}){
 let pairing;try{pairing=JSON.parse(await readFile(pairingFile,'utf8'))}catch{throw Error('Existing side TV pairing unavailable')}
 const token=pairing.ITEM?.AUTH_TOKEN;
 if(typeof token!=='string'||!token||token.length>256||/[\r\n]/.test(token))throw Error('Side TV pairing authorization unavailable');
 return (method,path,body)=>new Promise((resolve,reject)=>{
  if(!allowed.has(method+' '+path)){reject(Error('Unsupported side TV route'));return}
  // SmartCast uses a factory self-signed certificate. The exception is scoped to
  // the one already-paired TV, and never changes global HTTPS validation.
  const request=requestFactory({hostname:'192.168.4.40',port:7345,method,path,rejectUnauthorized:false,headers:{AUTH:token,'Content-Type':'application/json'},timeout:6000},response=>{
   let data='';response.setEncoding('utf8');response.on('data',chunk=>{data+=chunk;if(data.length>262144)response.destroy(Error('Response too large'))});response.on('error',()=>reject(Error('Side TV response interrupted')));response.on('end',()=>{
    let value;try{value=JSON.parse(data)}catch{reject(Error('Side TV '+method+' '+path+': HTTP '+response.statusCode+', non-JSON response'));return}
    const result=typeof value.STATUS?.RESULT==='string'?value.STATUS.RESULT.replace(/[^a-zA-Z0-9 _.-]/g,'').slice(0,48):'missing STATUS';
    if(response.statusCode!==200||value.STATUS?.RESULT!=='SUCCESS'){reject(Error('Side TV '+method+' '+path+': HTTP '+response.statusCode+', '+result));return}
    resolve(value);
   });
  });
  request.on('timeout',()=>request.destroy());request.on('error',()=>reject(Error('Side TV unreachable; result not verified')));
  if(body)request.write(JSON.stringify(body));request.end();
 });
}
