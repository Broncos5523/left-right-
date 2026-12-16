// Controller-local preference; no Firebase rule or scene request changes.
const key='mcsb-xbox-chill-game-v1';
const valid=v=>v&&/^[a-zA-Z0-9]{8,32}$/.test(v.id)&&typeof v.name==='string'&&v.name.length>0&&v.name.length<=180;
export function savedGame(){try{const v=JSON.parse(localStorage.getItem(key)||'null');return valid(v)?v:null}catch{return null}}
export function saveGame(v){if(v!==null&&!valid(v))throw Error('Invalid installed game');if(v===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({id:v.id,name:v.name}));return savedGame()}
async function command(k){const client=await import('./hardware-device-client.mjs?v=upper-samsung-r2');const id=await client.request('xbox',k);const result=await client.waitForReceipt(id, k==='Apps'?105000:175000);if(result.status!=='accepted')throw Error(result.message||'Xbox command rejected');return result}
export async function launchGame(game){if(!valid(game))throw Error('No selected game');return command('Launch:'+game.id)}
export function mountGamePicker(el){
 const p=document.createElement('p'),status=document.createElement('p'),select=document.createElement('select'),search=document.createElement('input'),load=document.createElement('button'),save=document.createElement('button'),clear=document.createElement('button'),launch=document.createElement('button');
 p.className='note';status.setAttribute('role','status');search.type='search';search.placeholder='Search installed games';search.setAttribute('aria-label','Search installed games');select.setAttribute('aria-label','Installed Xbox game');select.style.cssText='width:100%;min-height:44px;color:inherit;background:#142536;border:1px solid #527088;border-radius:8px;padding:8px';search.style.cssText=select.style.cssText;
 load.textContent='Load installed games';save.textContent='Save selected game';clear.textContent='No automatic game';launch.textContent='Launch saved game now';for(const b of [load,save,clear,launch])b.type='button';
 let library=[],busy=false,choice='';
 function refresh(){const v=savedGame();p.textContent=v?'Xbox & Chill automatically launches: '+v.name:'Xbox & Chill powers on without launching a game.';load.disabled=busy;search.disabled=busy;select.disabled=busy||!library.length;save.disabled=busy||!library.some(a=>a.id===select.value);clear.disabled=busy||!v;launch.disabled=busy||!v}
 function filter(){const before=choice||savedGame()?.id||'';const q=search.value.trim().toLowerCase();select.replaceChildren(new Option('Choose an installed game',''));for(const a of library.filter(a=>a.name.toLowerCase().includes(q)))select.add(new Option(a.name,a.id));if([...select.options].some(o=>o.value===before))select.value=before;refresh()}
 async function run(fn){if(busy)return;busy=true;refresh();try{await fn()}catch(e){status.textContent=e.message||String(e)}finally{busy=false;refresh()}}
 load.onclick=()=>run(async()=>{status.textContent='Reading Xbox installed library…';const result=await command('Apps');library=(result.apps||[]).filter(a=>valid(a)&&(!a.type||/game/i.test(a.type))).sort((a,b)=>a.name.localeCompare(b.name));choice=savedGame()?.id||'';filter();status.textContent=library.length+' installed games'+(result.truncated?' (library truncated)':'')+'. Choose and save a game.'});
 search.oninput=filter;select.onchange=()=>{choice=select.value;refresh()};
 save.onclick=()=>{const v=library.find(a=>a.id===select.value);if(!v)return;try{saveGame(v);status.textContent='Saved '+v.name+'. Next Xbox & Chill activation will launch it.'}catch(e){status.textContent=e.message}refresh()};
 clear.onclick=()=>{try{saveGame(null);choice='';filter();status.textContent='Automatic game launch disabled.'}catch(e){status.textContent=e.message}refresh()};
 launch.onclick=()=>run(async()=>{const v=savedGame();if(!v)return;status.textContent='Launching '+v.name+'…';await launchGame(v);status.textContent='Xbox acknowledged '+v.name+'. Confirm on the TV.'});
 el.append(p,load,search,select,save,launch,clear,status);filter();
}
