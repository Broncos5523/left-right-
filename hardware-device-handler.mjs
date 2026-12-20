import {executeSideTVCommand} from './hardware-side-tv-adapter.mjs';
import {executeRokuRequest} from './hardware-roku-executor.mjs';
import {validateDeviceRequest,isLocalDeviceCommand,isXboxCommand,isSideTVCommand} from './hardware-device-protocol.mjs';
import {executeXboxCommand} from './hardware-xbox-network-adapter.mjs';
import {executeLocalCommand} from './hardware-local-command-adapter.mjs';
// Adapter for an authenticated local bridge. Storage methods must be scoped to uid.
export function createDeviceHandler({uid,addresses,writeReceipt,removeRequest,readReceipt=async()=>null,fetcher=fetch,clock=Date.now,localToken,xboxEnabled=false,xboxExecutor=executeXboxCommand,sideTVEnabled=false,sideTVExecutor=executeSideTVCommand}){
 const seen=new Map(),pending=new Set(),receipts=new Map();
 return async function handle(id,request){
  if(!/^[-a-zA-Z0-9]{16,80}$/.test(id)||request?.id!==id||pending.has(id))return;
  pending.add(id);
  try{
   // Retained queue records must never replay a command or overwrite its outcome.
   const saved=await readReceipt(id);
   if(saved?.id===id&&['accepted','rejected'].includes(saved.status))return saved;
   for(const [key,value] of receipts)if(value.at<clock()-60000)receipts.delete(key);
   let receipt=receipts.get(id);
   if(!receipt){
   try{
    if(isLocalDeviceCommand(request?.device,request?.key)||isXboxCommand(request?.device,request?.key)||isSideTVCommand(request?.device,request?.key)){
     const now=clock();
     if(!validateDeviceRequest(request,uid,now))throw Error('Invalid or expired request');
     const xbox=isXboxCommand(request.device,request.key),side=isSideTVCommand(request.device,request.key);
     if(side&&!sideTVEnabled)throw Error('Side TV control is not enabled');
     if(xbox&&!xboxEnabled)throw Error('Xbox Network power is not enabled');
     if(!xbox&&!side&&!/^[0-9a-f]{32}$/.test(localToken||''))throw Error('Local Harmony adapter disabled');
     for(const [key,expiry] of seen)if(expiry<=now)seen.delete(key);
     if(seen.has(id))throw Error('Duplicate request');
     seen.set(id,request.expiresAt);
     receipt={id,device:request.device,...await (side?sideTVExecutor(request.key,{enabled:sideTVEnabled}):xbox?xboxExecutor(request.key,{enabled:xboxEnabled}):executeLocalCommand(request.device,request.key,{token:localToken,fetcher}))};
    }else receipt=await executeRokuRequest(request,{uid,now:clock(),addresses,seen,fetcher});
   }
   catch(e){receipt={id,status:'rejected',message:String(e.message).slice(0,200)};}
   receipt={...receipt,at:clock()};receipts.set(id,receipt);}
   await writeReceipt(id,receipt);
   await removeRequest(id);
  }finally{pending.delete(id)}
 };
}
