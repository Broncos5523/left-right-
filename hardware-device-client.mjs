import {db,auth,ref,set,onValue,onAuthStateChanged} from './firebase.js';
import {makeDeviceRequest} from './hardware-device-protocol.mjs';
let heartbeat=null,offset=null,connected=false,unsubscribe=()=>{},busy=false;
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number.isFinite(s.val())?s.val():null},()=>{offset=null});
onValue(ref(db,'.info/connected'),s=>{connected=s.val()===true},()=>{connected=false});
onAuthStateChanged(auth,user=>{unsubscribe();heartbeat=null;if(user&&!user.isAnonymous)unsubscribe=onValue(ref(db,'hardwareDevices/'+user.uid+'/heartbeat'),s=>{heartbeat=s.val()},()=>{heartbeat=null});});
export async function request(device,key){
 const user=auth.currentUser;
 if(busy)throw Error('Wait for previous command');
 if(!user||user.isAnonymous||offset===null||!connected)throw Error('Authenticated hardware connection required');
 const now=Math.round(Date.now()+offset);
 if(!heartbeat||heartbeat.version!==1||!Number.isSafeInteger(heartbeat.at)||heartbeat.at>now+2000||now-heartbeat.at>15000)throw Error('Individual device bridge offline');
 const id=crypto.randomUUID(),value=makeDeviceRequest(device,key,user.uid,now,id);
 busy=true;
 try{
 await set(ref(db,'hardwareDevices/'+user.uid+'/requests/'+id),value);
 return id;
 }finally{busy=false}
}
