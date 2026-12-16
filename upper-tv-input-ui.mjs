import {sceneIds,modes,modeKey} from './upper-tv-input-model.mjs';
const labels={'game-time':'Game Time','nfl-game-day':'NFL Game Day','xbox-and-chill':'Xbox & Chill','nba-2k27':'NBA 2K27','play-madden':'Madden 27','gta6':'GTA VI','watch-wwe':'Wrestling','first-amendment-audits':'Time to Audit'};
const storage='mcsb-upper-tv-input-v1';let pending=false;
export function chooseUpperInput(scene){
 if(!sceneIds.includes(scene)||pending)return Promise.resolve(null);
 pending=true;let selected='boards';try{const v=localStorage.getItem(storage);if(Object.hasOwn(modes,v))selected=v}catch{}
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','Launch '+labels[scene]);dialog.style.cssText='width:min(90vw,390px);max-width:calc(100vw - 32px);box-sizing:border-box;background:#101a27;color:#eff6ff;border:1px solid #45617b;border-radius:16px;padding:20px;font:16px system-ui;box-shadow:0 10px 50px #0009';
  const style=document.createElement('style');style.textContent='dialog::backdrop{background:#000b}dialog button{min-height:48px;font:700 15px system-ui;color:#fff;background:#173048;border:1px solid #47637a;border-radius:10px;padding:12px;cursor:pointer}dialog button[aria-pressed=true]{border:2px solid #55e3aa;background:#16382e}';
  const title=document.createElement('h2');title.textContent='Launch '+labels[scene];const label=document.createElement('p');label.textContent='Top Left & Top Right TVs';dialog.append(style,title,label);
  const choices=document.createElement('div');choices.style.cssText='display:grid;gap:8px';const buttons={};
  function draw(){for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(k===selected))}
  for(const [k,v] of Object.entries(modes)){const b=document.createElement('button');b.type='button';b.textContent=v.label;b.onclick=()=>{selected=k;draw()};buttons[k]=b;choices.append(b)}dialog.append(choices);
  const note=document.createElement('p');note.style.cssText='font-size:13px;color:#b5c9dc';note.textContent='Both Samsungs switch together. All other scene assignments stay the same.';dialog.append(note);
  const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:1fr 2fr;gap:8px';const cancel=document.createElement('button'),launch=document.createElement('button');cancel.textContent='Cancel';launch.textContent='Launch Scene';launch.style.background='#176249';row.append(cancel,launch);dialog.append(row);
  let done=false;function finish(v){if(done)return;done=true;pending=false;dialog.remove();if(v)try{localStorage.setItem(storage,v)}catch{}resolve(v)}
  cancel.onclick=()=>finish(null);launch.onclick=()=>finish(selected);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null)});dialog.addEventListener('close',()=>finish(null));document.body.append(dialog);draw();try{dialog.showModal()}catch{finish(null)}
 });
}
export async function switchUpperInput(mode){
 const client=await import('./hardware-device-client.mjs?v=upper-samsung-r2');
 const id=await client.request('upper-samsung',modeKey(mode));
 const receipt=await client.waitForReceipt(id);
 if(receipt?.status!=='accepted')throw Error(receipt?.message||'Samsung input command rejected');
 return modes[mode].label+' · Harmony acknowledged; both TV inputs unverified.';
}
export function mountUpperInputControls(host){
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Both upper Samsungs · input not measured.';const grid=document.createElement('div');grid.className='ccDeviceGrid';let busy=false;
 for(const [mode,v] of Object.entries(modes)){const b=document.createElement('button');b.type='button';b.textContent=v.label;b.onclick=async()=>{if(busy)return;busy=true;for(const btn of grid.children)btn.disabled=true;try{status.textContent='Sending one Samsung input command…';status.textContent=await switchUpperInput(mode)}catch(e){status.textContent='Input not confirmed: '+e.message}finally{busy=false;for(const btn of grid.children)btn.disabled=false}};grid.append(b)}host.append(grid,status);
}
