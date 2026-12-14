import {db,auth,ref,set,onValue,onAuthStateChanged} from './firebase.js';
import {makeRequest} from './hardware-scene-protocol.mjs';
let heartbeat=null,offset=null,unsubscribe=()=>{};
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number.isFinite(s.val())?s.val():null},()=>{offset=null});
onAuthStateChanged(auth,user=>{unsubscribe();heartbeat=null;if(user&&!user.isAnonymous)unsubscribe=onValue(ref(db,'hardwareScenes/'+user.uid+'/heartbeat'),s=>{heartbeat=s.val()},()=>{heartbeat=null});});
export async function request(scene){
 const user=auth.currentUser;
 if(!user||user.isAnonymous||offset===null)throw Error('Authenticated hardware connection required');
 const now=Math.round(Date.now()+offset);
 if(!heartbeat||!Number.isSafeInteger(heartbeat.at)||heartbeat.at>now+2000||now-heartbeat.at>15000||heartbeat.version!==1)throw Error('Local hardware bridge offline');
 const id=crypto.randomUUID(),value=makeRequest(scene,user.uid,now,id);
 await set(ref(db,'hardwareScenes/'+user.uid+'/request'),value);
 return id;
}
window.ManCaveHardwareScenes=Object.freeze({request});
