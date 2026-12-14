import {createDeviceHandler} from './hardware-device-handler.mjs';
// Requires an initialized database instance with scoped bridge rights.
export function startDeviceListener({db,uid,addresses,onError=console.error,localToken,xboxEnabled=false,schedule=fn=>fn()}){
 if(!uid||/[.#$\[\]/]/.test(uid))throw Error('Invalid owner UID');
 const root=db.ref('hardwareDevices/'+uid),queue=root.child('requests');
 const handle=createDeviceHandler({uid,addresses,localToken,xboxEnabled,writeReceipt:(id,value)=>root.child('receipts').child(id).set(value),removeRequest:id=>queue.child(id).remove()});
 let stopped=false,chain=Promise.resolve();
 const listener=snapshot=>{chain=chain.then(()=>stopped?undefined:schedule(()=>stopped?undefined:handle(snapshot.key,snapshot.val()))).catch(onError)};
 queue.on('child_added',listener,onError);
 const beat=()=>root.child('heartbeat').set({version:1,at:Date.now(),localHarmony:/^[0-9a-f]{32}$/.test(localToken||''),xboxNetwork:xboxEnabled===true}).catch(onError);
 beat();const timer=setInterval(beat,5000);
 return async()=>{stopped=true;clearInterval(timer);queue.off('child_added',listener);await chain;await root.child('heartbeat').remove()};
}
