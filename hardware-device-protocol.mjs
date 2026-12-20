// Separate, short-lived individual hardware commands. No arbitrary URLs or shell commands.
export const rokuDevices=Object.freeze(['right-65','left-19','right-19']);
export const rokuKeys=Object.freeze(['Home','Back','Up','Down','Left','Right','Select','Play','Rev','Fwd','InstantReplay','Info']);
export const soundbarKeys=Object.freeze(['PowerOn','PowerOff','VolumeDown','VolumeUp','Mute','InputHdmi2','InputHdmi3','InputBluetooth']);
export function isLocalDeviceCommand(device,key){return (device==='upper-samsung'&&['InputHdmi1','InputHdmi3'].includes(key))||(device==='soundbar'&&soundbarKeys.includes(key))||(device==='apple-tv'&&key==='Glance')||(['onn-server','onn-portrait'].includes(device)&&['Status','RestoreBoard'].includes(key));}
export function isXboxPowerCommand(device,key){return device==='xbox'&&['PowerOn','PowerOff'].includes(key);}
export function isXboxCommand(device,key){return isXboxPowerCommand(device,key)||(device==='xbox'&&typeof key==='string'&&(key==='Apps'||/^Launch:[a-zA-Z0-9]{8,32}$/.test(key)));}
export function isSideTVCommand(device,key){return device==='side-65'&&['Status','PowerOn','PowerOff','InputHdmi1','InputHdmi2'].includes(key);}
export function isAllowedDeviceCommand(device,key){return (rokuDevices.includes(device)&&isDeviceCommand(key))||isLocalDeviceCommand(device,key)||isXboxCommand(device,key)||isSideTVCommand(device,key);}
export function makeDeviceRequest(device,key,uid,now,id){
 if(!isAllowedDeviceCommand(device,key)||typeof uid!=='string'||!uid||!Number.isSafeInteger(now)||!/^[-a-zA-Z0-9]{16,80}$/.test(id))throw Error('Invalid device request');
 return {version:1,id,device,key,uid,issuedAt:now,expiresAt:now+15000};
}
export function validateDeviceRequest(value,uid,now){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='device,expiresAt,id,issuedAt,key,uid,version'||value.version!==1||value.uid!==uid||!Number.isSafeInteger(now))return false;
 try{const expected=makeDeviceRequest(value.device,value.key,uid,value.issuedAt,value.id);return value.expiresAt===expected.expiresAt&&value.issuedAt<=now+2000&&value.expiresAt>now}catch{return false}
}

export function isDeviceCommand(key){return typeof key==='string'&&(rokuKeys.includes(key)||key==='Apps'||/^Launch:[a-zA-Z0-9_-]{1,64}$/.test(key));}
