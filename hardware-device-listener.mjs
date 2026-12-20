import {createDeviceHandler} from './hardware-device-handler.mjs';
export function requestCleanup(remove,onError){
 let permitted=true;
 return async id=>{if(!permitted)return;try{await remove(id)}catch(error){
  if(!/permission.denied|permission_denied/i.test(String(error?.code||'')+' '+String(error?.message||'')))throw error;
  permitted=false;onError('Request cleanup is not permitted. Saved receipts are retained; completed commands will not be replayed.');
 }};
}
// Requires an initialized database instance with scoped bridge rights.
export function startDeviceListener({db,uid,addresses,onError=console.error,localToken,xboxEnabled=false,sideTVEnabled=false,schedule=fn=>fn()}){
 if(!uid||/[.#$\[\]/]/.test(uid))throw Error('Invalid owner UID');
 const root=db.ref('hardwareDevices/'+uid),queue=root.child('requests');
 const handle=createDeviceHandler({uid,addresses,localToken,xboxEnabled,sideTVEnabled,readReceipt:async id=>(await root.child('receipts').child(id).once('value')).val(),writeReceipt:(id,value)=>root.child('receipts').child(id).set(value),removeRequest:requestCleanup(id=>queue.child(id).remove(),onError)});
 let stopped=false,chain=Promise.resolve();
 const listener=snapshot=>{chain=chain.then(()=>stopped?undefined:schedule(()=>stopped?undefined:handle(snapshot.key,snapshot.val()))).catch(onError)};
 queue.on('child_added',listener,onError);
 const beat=()=>root.child('heartbeat').set({version:1,at:Date.now(),localHarmony:/^[0-9a-f]{32}$/.test(localToken||''),xboxNetwork:xboxEnabled===true,sideTV:sideTVEnabled===true}).catch(onError);
 beat();const timer=setInterval(beat,5000);
 return async()=>{stopped=true;clearInterval(timer);queue.off('child_added',listener);await chain;await root.child('heartbeat').remove()};
}
