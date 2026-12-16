export const sceneIds=Object.freeze(['game-time','nfl-game-day','xbox-and-chill','nba-2k27','play-madden','gta6','watch-wwe','first-amendment-audits']);
export const modes=Object.freeze({cable:{key:'InputHdmi1',label:'Keep Cable · HDMI 1'},boards:{key:'InputHdmi3',label:'Display Boards · HDMI 3'}});
export function modeKey(mode){if(!Object.hasOwn(modes,mode))throw Error('Invalid upper TV input');return modes[mode].key}
export function samsungProfile(config){
 if(!Array.isArray(config?.device))throw Error('Harmony configuration unavailable');
 const normalize=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const rows=config.device.filter(d=>[d.label,d.model,d.deviceModel,d.name, [d.manufacturer,d.model].filter(Boolean).join(' ')].some(v=>['samsung40c7000','samsungue40c7000'].includes(normalize(v))));
 if(rows.length!==1)throw Error('Expected exactly one Samsung40C7000 Harmony profile');
 const d=rows[0],id=String(d.id??'');if(!/^\d+$/.test(id))throw Error('Invalid Samsung device ID');
 const commands=new Map();
 for(const group of d.controlGroup||[])for(const fn of group.function||[]){
  try{const action=typeof fn.action==='string'?JSON.parse(fn.action):fn.action;
   if(String(action?.deviceId)!==id||typeof action.command!=='string')continue;
   for(const key of ['InputHdmi1','InputHdmi3'])if(normalize(action.command)===normalize(key))commands.set(key,action.command);
  }catch{}
 }
 if(!['InputHdmi1','InputHdmi3'].every(k=>commands.has(k)))throw Error('Samsung discrete HDMI 1 and HDMI 3 commands not both confirmed');
 return {id,commands:Object.fromEntries(commands)};
}
export async function sendSamsungInput(key,{enabled=false,readConfig,send}={}){
 if(!enabled)throw Error('Upper Samsung input switching not enabled on LAN bridge');
 if(!['InputHdmi1','InputHdmi3'].includes(key))throw Error('Unsupported upper Samsung input');
 const p=samsungProfile(await readConfig());const result=await send(p.commands[key],p.id);
 if(result?.accepted!==true)throw Error('No Samsung Harmony acknowledgment');
 return {accepted:true,verified:false};
}

export function gameInputPlan(mode,cable,analytics){
 if(mode!==''&&!Object.hasOwn(modes,mode))throw Error('Invalid upper TV input');
 return {cable:[...cable].filter(name=>mode!=='boards'||!['Top Left','Top Right'].includes(name)),analytics:!!analytics||mode==='boards',input:mode};
}
