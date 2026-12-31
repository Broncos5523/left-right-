import {db,auth,ref,set,onValue,onAuthStateChanged} from './firebase.js';
import {makeRequest} from './hardware-scene-protocol.mjs?v=madden-franchise-1';
import {awaitHardwareReady} from './hardware-client-readiness.mjs?v=20261214-ready';
let heartbeatUid=null,heartbeat=null,offset=null,connected=false,unsubscribe=()=>{},busy=false;
onValue(ref(db,'.info/connected'),s=>{connected=s.val()===true},()=>{connected=false});
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number.isFinite(s.val())?s.val():null},()=>{offset=null});
onAuthStateChanged(auth,user=>{unsubscribe();heartbeat=null;heartbeatUid=null;if(user&&!user.isAnonymous)unsubscribe=onValue(ref(db,'hardwareScenes/'+user.uid+'/heartbeat'),s=>{if(auth.currentUser?.uid===user.uid){const before=heartbeat;heartbeat=s.val();heartbeatUid=user.uid;if(before?.franchiseBoards!==heartbeat?.franchiseBoards||before?.franchiseActive!==heartbeat?.franchiseActive)window.dispatchEvent(new Event('mancave-franchise-capability'))}},()=>{if(auth.currentUser?.uid===user.uid){heartbeat=null;heartbeatUid=null}});});
export async function request(scene){
 const user=auth.currentUser;
 if(busy)throw Error('Wait for previous scene request');
 if(!user||user.isAnonymous)throw Error('Authenticated hardware connection required');
 busy=true;
 try{
 const ready=await awaitHardwareReady({uid:user.uid,read:()=>({user:auth.currentUser,heartbeat,heartbeatUid,offset,connected})});
 if(scene!=='playstation-5'&&ready.heartbeat.roomScenes===false)throw Error('Room scenes are not enabled on this companion');
 if(scene.startsWith('madden-franchise')&&ready.heartbeat.franchiseBoards!==true)throw Error('Install and configure the local Madden Franchise board service first');
 if(scene==='playstation-5'&&ready.heartbeat.sideTV!==true)throw Error('Install the side TV companion update first');
 const id=crypto.randomUUID(),value=makeRequest(scene,user.uid,ready.now,id);
 await set(ref(db,'hardwareScenes/'+user.uid+'/request'),value);
 return id;
 }finally{busy=false}
}

export function waitForReceipt(id){
 const user=auth.currentUser;
 if(!user||user.isAnonymous||!/^[-a-zA-Z0-9]{16,80}$/.test(id))return Promise.reject(Error('Invalid scene receipt request'));
 return new Promise((resolve,reject)=>{
  let off=()=>{};const timer=setTimeout(()=>{off();reject(Error('No scene acknowledgment; execution unknown'))},210000);
  off=onValue(ref(db,'hardwareScenes/'+user.uid+'/receipts/'+id),s=>{const v=s.val();if(v?.id!==id)return;clearTimeout(timer);off();resolve(v)},e=>{clearTimeout(timer);off();reject(e)});
 });
}
window.ManCaveHardwareScenes=Object.freeze({request,waitForReceipt,franchiseReady:()=>heartbeatUid===auth.currentUser?.uid&&heartbeat?.franchiseBoards===true,franchiseActive:()=>heartbeatUid===auth.currentUser?.uid&&heartbeat?.franchiseActive===true});
