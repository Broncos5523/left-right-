import {normalizeGamerpic,normalizeXboxTitleProgress} from './hardware-xbox-network.mjs';
// Invoke the verified local Xbox Network utility, never Harmony or a shell.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile);
const script=fileURLToPath(new URL('./hardware-xbox-network.mjs',import.meta.url));
export async function executeXboxPower(key,{enabled=false,runner=exec}={}){
 if(!enabled)throw Error('Xbox Network power is not enabled');
 if(!['PowerOn','PowerOff'].includes(key))throw Error('Unsupported Xbox power command');
 let output;
 try{output=await runner(process.execPath,[script,key==='PowerOn'?'on':'off'],{timeout:90000,maxBuffer:16384,windowsHide:true});}
 catch{throw Error('Xbox Network command failed or timed out; inspect console before retrying')}
 let result;
 try{result=JSON.parse(output.stdout.trim())}catch{throw Error('Invalid Xbox Network acknowledgment; inspect console')}
 if(result?.status!=='accepted'||result.verified!==false)throw Error('Xbox Network did not acknowledge command');
 return {status:'accepted',verified:false,message:'Xbox Network acknowledged '+key+'; check console power'};
}

// Only installed-product launch and inventory. Combined wake-launch is internal to scenes.
export async function executeXboxCommand(key,{enabled=false,runner=exec,scene=false}={}){
 if(['PowerOn','PowerOff'].includes(key))return executeXboxPower(key,{enabled,runner});
 if(!enabled)throw Error('Xbox Network control is not enabled');
 const match=/^(Launch|WakeLaunch):([a-zA-Z0-9]{8,32})$/.exec(key);
 if(key!=='Apps'&&(!match||(match[1]==='WakeLaunch'&&!scene)))throw Error('Unsupported Xbox command');
 const args=key==='Apps'?[script,'library']:[script,'wake-launch',match[2]];
 let output;try{output=await runner(process.execPath,args,{timeout:key==='Apps'?135000:150000,maxBuffer:524288,windowsHide:true})}catch{throw Error('Xbox Network operation failed; inspect console before retrying')}
 let result;try{result=JSON.parse(output.stdout.trim())}catch{throw Error('Invalid Xbox Network response')}
 if(key==='Apps'){
 const apps=Array.isArray(result)?result:result?.apps;
 if(!Array.isArray(apps)||apps.some(a=>!a||typeof a.name!=='string'||!/^[a-zA-Z0-9]{8,32}$/.test(a.productId)))throw Error('Invalid installed Xbox library');
 const response={status:'accepted',apps:apps.slice(0,500).map(a=>({id:a.productId,name:a.name.slice(0,180),type:String(a.type||'').slice(0,50)})),truncated:apps.length>500};
 if(result?.snapshot&&Number.isSafeInteger(result.snapshot.observedAt)){
  response.snapshot={observedAt:result.snapshot.observedAt};
  for(const field of ['gamertag','gamerscore','accountState','consolePower','currentTitle','lastTitle','currentTitleId','lastTitleId','lastPlayedAt','currentProductId','lastProductId'])response.snapshot[field]=typeof result.snapshot[field]==='string'?result.snapshot[field].slice(0,180):null;
  const st=result.snapshot.storage;
  if(st&&Number.isSafeInteger(st.totalBytes)&&st.totalBytes>0&&Number.isSafeInteger(st.freeBytes)&&st.freeBytes>=0&&st.freeBytes<=st.totalBytes&&Number.isInteger(st.deviceCount)&&st.deviceCount>0&&st.deviceCount<=32)response.snapshot.storage={totalBytes:st.totalBytes,freeBytes:st.freeBytes,deviceCount:st.deviceCount};
  response.snapshot.titleProgress=normalizeXboxTitleProgress(result.snapshot.titleProgress);
  response.snapshot.gamerpic=normalizeGamerpic(result.snapshot.gamerpic);
  for(const field of ['profileStatus','presenceStatus','historyStatus','storageStatus','titleProgressStatus'])response.snapshot[field]=/^(ok|partial|empty|http-\d{3}|timeout|unavailable)$/.test(result.snapshot[field])?result.snapshot[field]:'unavailable';
 }
 return response;
 }
 if(result?.status!=='accepted'||result.verified!==false)throw Error('Xbox Network did not acknowledge launch');
 return {status:'accepted',verified:false,message:'Xbox Network acknowledged launch; inspect console'};
}

