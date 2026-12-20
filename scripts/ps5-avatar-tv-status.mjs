// Existing Termux host only. Patch the avatar URL; read TV status without changing it.
import {readFile,writeFile,copyFile,rename,unlink} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import https from 'node:https';
const h=homedir(),script=join(h,'mcsb-playstation','snapshot.mjs'),exec=promisify(execFile);
let source=await readFile(script,'utf8');
const marker='// MCSB_AVATAR_HTTPS_V1';
if(!source.includes(marker)){
 const pattern=/await\s+writeFile\(\s*["']snapshot\.tmp["']/g;
 if([...source.matchAll(pattern)].length!==1)throw Error('Unexpected snapshot script format; no changes made');
 const patch=marker+'\nif(typeof snapshot.profile?.avatarUrl === "string" && snapshot.profile.avatarUrl.startsWith("http://static-resource.np.community.playstation.net/")) snapshot.profile.avatarUrl=snapshot.profile.avatarUrl.replace("http:","https:");\n';
 source=source.replace(pattern,match=>patch+match);
 const temporary=script+'.avatar-tmp.mjs';
 try{await writeFile(temporary,source,{mode:0o600});await exec(process.execPath,['--check',temporary]);await copyFile(script,script+'.before-avatar-'+Date.now());await rename(temporary,script)}finally{await unlink(temporary).catch(()=>{})}
}
console.log('Avatar HTTPS fix applied. It will appear after the next one-minute update.');
let pairing;
try{pairing=JSON.parse(await readFile(join(h,'.onn65-pairing.json'),'utf8'))}catch{console.log('TV status: existing pairing file unavailable.');process.exit(1)}
const token=pairing.ITEM?.AUTH_TOKEN;
if(typeof token!=='string'||!token||/[\r\n]/.test(token)){console.log('TV status: expected authorization field was not found. No TV commands sent.');process.exit(1)}
// The existing local SmartCast endpoint uses a factory self-signed certificate.
// This exception is restricted to the single paired TV IP, never a global TLS setting.
const get=path=>new Promise((resolve,reject)=>{
 const request=https.request({hostname:'192.168.4.40',port:7345,path,method:'GET',rejectUnauthorized:false,headers:{AUTH:token,'Content-Type':'application/json'},timeout:6000},response=>{
  let data='';response.setEncoding('utf8');response.on('data',chunk=>{data+=chunk;if(data.length>262144)response.destroy()});response.on('error',()=>reject(Error('TV response interrupted')));response.on('end',()=>{try{const result=JSON.parse(data);if(response.statusCode!==200||result.STATUS?.RESULT!=='SUCCESS')throw Error();resolve(result.ITEMS?.[0])}catch{reject(Error('TV did not acknowledge status lookup'))}});
 });request.on('timeout',()=>request.destroy());request.on('error',()=>reject(Error('TV not reachable on its local API')));request.end();
});
for(const [label,path] of [['TV power','/state/device/power_mode'],['TV input','/menu_native/dynamic/tv_settings/devices/current_input']]){
 try{const result=await get(path);console.log(label+':',label==='TV power'?(result?.VALUE===1?'on':result?.VALUE===0?'off':'unknown'):typeof result?.VALUE==='string'?result.VALUE.slice(0,64):'unknown')}
 catch(error){console.log(label+':',error.message)}
}
