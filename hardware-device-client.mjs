import {db,auth,ref,set,onValue,onAuthStateChanged} from './firebase.js';
import {makeDeviceRequest,isLocalDeviceCommand,isXboxPowerCommand} from './hardware-device-protocol.mjs?v=20261214-xbox';
import {awaitHardwareReady} from './hardware-client-readiness.mjs?v=20261214-ready';
let heartbeatUid=null,heartbeat=null,offset=null,connected=false,unsubscribe=()=>{},busy=false;
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number.isFinite(s.val())?s.val():null},()=>{offset=null});
onValue(ref(db,'.info/connected'),s=>{connected=s.val()===true},()=>{connected=false});
onAuthStateChanged(auth,user=>{unsubscribe();heartbeat=null;heartbeatUid=null;if(user&&!user.isAnonymous)unsubscribe=onValue(ref(db,'hardwareDevices/'+user.uid+'/heartbeat'),s=>{if(auth.currentUser?.uid===user.uid){heartbeat=s.val();heartbeatUid=user.uid}},()=>{if(auth.currentUser?.uid===user.uid){heartbeat=null;heartbeatUid=null}});});
export async function request(device,key){
 const user=auth.currentUser;
 if(busy)throw Error('Wait for previous command');
 if(!user||user.isAnonymous)throw Error('Authenticated hardware connection required');
 busy=true;
 try{
 const ready=await awaitHardwareReady({uid:user.uid,read:()=>({user:auth.currentUser,heartbeat,heartbeatUid,offset,connected})});
 if(isLocalDeviceCommand(device,key)&&ready.heartbeat.localHarmony!==true)throw Error('Native Harmony commands are not enabled on the local bridge');
 if(isXboxPowerCommand(device,key)&&ready.heartbeat.xboxNetwork!==true)throw Error('Xbox Network power is not enabled on the hardware companion');
 const id=crypto.randomUUID(),value=makeDeviceRequest(device,key,user.uid,ready.now,id);
 await set(ref(db,'hardwareDevices/'+user.uid+'/requests/'+id),value);
 return id;
 }finally{busy=false}
}

export function waitForReceipt(id,timeoutMs=18000){const user=auth.currentUser;if(!user||user.isAnonymous||!/^[-a-zA-Z0-9]{16,80}$/.test(id))return Promise.reject(Error('Invalid receipt request'));return new Promise((resolve,reject)=>{let off=()=>{};const timer=setTimeout(()=>{off();reject(Error('No bridge acknowledgment; execution unknown'))},Math.min(115000,Math.max(18000,timeoutMs)));off=onValue(ref(db,'hardwareDevices/'+user.uid+'/receipts/'+id),snap=>{const v=snap.val();if(v?.id!==id)return;clearTimeout(timer);off();resolve(v)},e=>{clearTimeout(timer);off();reject(e)})})}
