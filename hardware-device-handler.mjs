import {executeRokuRequest} from './hardware-roku-executor.mjs';
// Adapter for an authenticated local bridge. Storage methods must be scoped to uid.
export function createDeviceHandler({uid,addresses,writeReceipt,removeRequest,fetcher=fetch,clock=Date.now}){
 const seen=new Map(),pending=new Set(),receipts=new Map();
 return async function handle(id,request){
  if(!/^[-a-zA-Z0-9]{16,80}$/.test(id)||request?.id!==id||pending.has(id))return;
  pending.add(id);
  try{
   for(const [key,value] of receipts)if(value.at<clock()-60000)receipts.delete(key);
   let receipt=receipts.get(id);
   if(!receipt){
   try{receipt=await executeRokuRequest(request,{uid,now:clock(),addresses,seen,fetcher});}
   catch(e){receipt={id,status:'rejected',message:String(e.message).slice(0,200)};}
   receipt={...receipt,at:clock()};receipts.set(id,receipt);}
   await writeReceipt(id,receipt);
   await removeRequest(id);
  }finally{pending.delete(id)}
 };
}
