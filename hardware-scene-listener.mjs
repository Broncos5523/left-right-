import {configReady,activeRoles} from './madden-franchise-scene.mjs';
import {executeSceneRequest} from './hardware-scene-executor.mjs';
// Single existing request slot; remove transactionally only if it still holds the handled ID.
export function startSceneListener({db,uid,token,xboxEnabled=false,sideTVEnabled=false,roomScenesEnabled=true,onError=console.error,schedule=fn=>fn()}){
 if(!uid||/[.#$\[\]/]/.test(uid)||(!sideTVEnabled&&!/^[0-9a-f]{32}$/.test(token||'')))throw Error('Scene companion requires local configuration');
 const root=db.ref('hardwareScenes/'+uid),slot=root.child('request'),seen=new Map(),receipts=new Map();
 let stopped=false,chain=Promise.resolve();
 const listener=snapshot=>{const request=snapshot.val();if(!request||!/^[-a-zA-Z0-9]{16,80}$/.test(request.id||''))return;
 chain=chain.then(()=>schedule(async()=>{if(stopped)return;
  const now=Date.now();for(const [id,v] of receipts)if(v.at<now-300000)receipts.delete(id);
  let receipt=receipts.get(request.id);
  if(!receipt){try{receipt=await executeSceneRequest(request,{uid,now,seen,token,xboxEnabled,sideTVEnabled,roomScenesEnabled})}catch(e){receipt={id:request.id,status:'rejected',message:String(e.message).slice(0,120)}}receipt={...receipt,at:Date.now()};receipts.set(request.id,receipt)}
  await root.child('receipts').child(request.id).set(receipt);
  await slot.transaction(current=>current?.id===request.id?null:undefined);
 })).catch(onError)};
 slot.on('value',listener,onError);
 const beat=()=>root.child('heartbeat').set({version:1,at:Date.now(),sideTV:sideTVEnabled===true,roomScenes:roomScenesEnabled===true,franchiseBoards:roomScenesEnabled===true&&configReady(),franchiseActive:activeRoles().length>0}).catch(onError);
 beat();const timer=setInterval(beat,5000);
 return async()=>{stopped=true;clearInterval(timer);slot.off('value',listener);await chain;await root.child('heartbeat').remove()};
}
