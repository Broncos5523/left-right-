// Local-only adapter to the existing, tested Harmony HTTP bridge.
// No browser access, new Harmony commands, arbitrary URLs or stored credentials.
const soundbarKeys=Object.freeze(['PowerOn','PowerOff','VolumeDown','VolumeUp','Mute','InputHdmi2','InputHdmi3','InputBluetooth']);
export function localCommandRoute(device,key){
 if(device==='soundbar'&&soundbarKeys.includes(key))return {path:'/command',body:{command:key},timeout:8000};
 if(device==='apple-tv'&&key==='Glance')return {path:'/apple/glance',body:{},timeout:100000};
 throw Error('Unsupported local hardware command');
}
export async function executeLocalCommand(device,key,{token=process.env.HARMONY_TOKEN,fetcher=fetch}={}){
 const {path,body,timeout}=localCommandRoute(device,key);
 if(!/^[0-9a-f]{32}$/.test(token||''))throw Error('Local Harmony authorization required');
 const response=await fetcher('http://127.0.0.1:8787'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!response.ok)throw Error('Local Harmony bridge rejected command (HTTP '+response.status+')');
 const result=await response.json();
 if(device==='soundbar'&&result?.accepted!==true)throw Error('No Harmony acknowledgment');
 if(device==='apple-tv'&&(typeof result?.message!=='string'||result.verified!==false))throw Error('Invalid GLANCE acknowledgment');
 return {status:'accepted',verified:false,message:device==='soundbar'?'Harmony acknowledged command; equipment response unverified':'GLANCE navigation acknowledged; verify app on Corner TV'};
}
