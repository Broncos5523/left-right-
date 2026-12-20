// Fixed SmartCast operations for the dedicated side TV. Authentication/transport
// is supplied by the existing paired integration; no Harmony or room commands.
const inputPath='/menu_native/dynamic/tv_settings/devices/current_input';
export const sideTVKeys=Object.freeze(['Status','PowerOn','PowerOff','InputHdmi1','InputHdmi2']);
function item(response){if(response?.STATUS?.RESULT!=='SUCCESS')throw Error('Side TV did not acknowledge request');return response.ITEMS?.[0]}
export async function executeSideTVControl(key,{call,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 if(!sideTVKeys.includes(key)||typeof call!=='function')throw Error('Unsupported side TV operation');
 const power=async()=>{const v=item(await call('GET','/state/device/power_mode'))?.VALUE;return v===1?'on':v===0?'off':'unknown'};
 const input=async()=>{const v=item(await call('GET',inputPath));if(!v)throw Error('Side TV input unavailable');return v};
 if(key==='Status'){const state=await power(),current=await input();return {status:'accepted',verified:true,power:state,input:typeof current.VALUE==='string'?current.VALUE.slice(0,64):null}}
 if(key.startsWith('Power')){
  const target=key==='PowerOn'?'on':'off';
  if(await power()===target)return {status:'accepted',verified:true,power:target};
  item(await call('PUT','/key_command/',{KEYLIST:[{CODESET:11,CODE:target==='on'?1:0,ACTION:'KEYPRESS'}]}));
  for(let attempt=0;attempt<6;attempt++){await sleep(1000);if(await power()===target)return {status:'accepted',verified:true,power:target}}
  throw Error('TV power command acknowledged; resulting power state not verified');
 }
 const canonical=key==='InputHdmi1'?'hdmi1':'hdmi2',label=key==='InputHdmi1'?'HDMI-1':'HDMI-2';
 const listing=await call('GET','/menu_native/dynamic/tv_settings/devices/name_input');item(listing);
 const target=listing.ITEMS?.find(v=>String(v.CNAME).toLowerCase()===canonical);
 if(!target)throw Error('Side TV did not list '+label);
 // Modern SmartCast expects CNAME (hdmi2), not display NAME (HDMI-2).
 // Renamed sources may be reported by name, cname or their custom metadata name.
 const aliases=new Set([target.CNAME,target.NAME,typeof target.VALUE==='string'?target.VALUE:target.VALUE?.NAME].filter(v=>typeof v==='string').map(v=>v.toLowerCase()));
 const matches=current=>typeof current?.VALUE==='string'&&aliases.has(current.VALUE.toLowerCase());
 const current=await input();
 if(matches(current))return {status:'accepted',verified:true,input:label};
 if(!Number.isSafeInteger(current.HASHVAL))throw Error('Side TV input hash unavailable');
 item(await call('PUT',inputPath,{REQUEST:'MODIFY',VALUE:target.CNAME,HASHVAL:current.HASHVAL}));
 for(let attempt=0;attempt<5;attempt++){await sleep(500);if(matches(await input()))return {status:'accepted',verified:true,input:label}}
 throw Error('TV input command acknowledged; '+label+' was not verified');
}
export async function executePlayStationTVScene({tv,ps5Wake=null}={}){
 if(typeof tv!=='function')throw Error('Paired side TV control is unavailable');
 const steps=[];
 for(const key of ['PowerOn','InputHdmi2']){const result=await tv(key);if(result?.status!=='accepted'||!result.verified)throw Error('Side TV '+key+' was not verified');steps.push({device:'side-65',key,verified:true})}
 // Wake remains unavailable until an authenticated implementation is verified.
 if(!ps5Wake)return {status:'partial',verified:false,scene:'playstation-5',steps,message:'Side TV on HDMI 2 verified. Wake the PS5 with its controller.'};
 const wake=await ps5Wake();steps.push({device:'ps5',key:'PowerOn',verified:wake?.verified===true});
 return {status:wake?.status==='accepted'?'accepted':'partial',verified:steps.every(v=>v.verified),scene:'playstation-5',steps};
}
