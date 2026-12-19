
const root=document.getElementById('ccApproved');
const nav=root?.querySelector('nav');
const sync=nav?.querySelector('[data-tab="Sync"]');
if(root&&sync){
 const readOnlyReview=root.dataset.readOnlyReview==='true';
 const gaming=sync.cloneNode(true);gaming.dataset.tab='Gaming';gaming.replaceChildren(Object.assign(document.createElement('b'),{textContent:'🎮'}),document.createTextNode('Gaming'));sync.replaceWith(gaming);
 const panel=document.createElement('section');panel.id='ccGaming';panel.hidden=true;root.querySelector('main').after(panel);
 const style=document.createElement('style');style.textContent=`
 #ccGaming{max-width:480px;margin:auto;padding:12px 14px 110px;color:#f3f7ff}
 #ccGaming[hidden]{display:none}
 #ccGaming button,#ccGaming input,#ccGaming select{font:inherit;color:inherit;border:1px solid #36506a;background:#12243a;border-radius:12px;padding:12px;min-height:44px}
 #ccGaming button{cursor:pointer}#ccGaming button:disabled{opacity:.45;cursor:default}
 #ccGaming .consoles{display:grid;grid-template-columns:1fr 1fr;gap:12px}
 #ccGaming [aria-pressed=true]{border-color:#91edbe;background:#173e30}
 #ccGaming .profile{margin:16px 0;padding:20px;border:1px solid #36506a;border-radius:18px;background:linear-gradient(130deg,#17382a,#101c2e)}
 #ccGaming .profile h2{margin:0 0 8px}#ccGaming p{color:#a9bed1;line-height:1.5}
 #ccGaming .libraries{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0}
 #ccGaming .tools{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}#ccGaming input{width:100%}
 #ccGaming .covers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
 #ccGaming .cover{padding:0;overflow:hidden;text-align:left;font-size:12px}
 #ccGaming .cover img{display:block;width:100%;aspect-ratio:2/3;object-fit:contain;background:#000}
 #ccGaming .cover span{display:block;padding:10px;overflow-wrap:anywhere}
 #ccGaming .cover .no-art{aspect-ratio:3/4;display:grid;place-items:center;background:linear-gradient(135deg,#19482a,#14243b);font-size:28px;padding:8px}
 #ccGaming .actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0}
 #ccGaming .play{background:#287636;border-color:#6bc675}
 #ccGaming .selectedCover{display:block;width:150px;max-width:50%;aspect-ratio:2/3;object-fit:contain;margin:16px auto;background:#000;border-radius:12px}
 `;document.head.append(style);
 let consoleId='xbox',library='Installed',apps=[],catalog=[],catalogUpdated=null,installedOnly=false,selected=null,snapshot=null,busy=false,query='',favoritesOnly=false,sort='az',status='Load your installed games to get started.';
 const favoritesKey='mcsb-gaming-favorites-v1';let favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem(favoritesKey)||'[]'))}catch{}
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 function button(text,fn,parent,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;parent.append(b);return b}
 async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){status=e.message||String(e)}finally{busy=false;render()}}
 let accountGeneration=0;
 async function command(key){if(readOnlyReview)throw Error('Use your connected controller for console commands.');const generation=accountGeneration;const client=await import('./hardware-device-client.mjs?v=upper-samsung-r2');const receipt=await client.waitForReceipt(await client.request('xbox',key),175000);if(generation!==accountGeneration)throw Error('Controller account changed. Refresh Xbox to load this account.');if(receipt.status!=='accepted')throw Error(receipt.message||'Xbox command rejected');return receipt}
 function render(){
 panel.replaceChildren();const consoles=el('div');consoles.className='consoles';panel.append(consoles);
 for(const [id,label] of [['xbox','Xbox'],['ps','PlayStation']]){const b=button(label,()=>{consoleId=id;selected=null;render()},consoles,busy);b.setAttribute('aria-pressed',String(id===consoleId))}
 const profile=el('div');profile.className='profile';profile.append(el('h2',consoleId==='xbox'?(snapshot?.gamertag||'Xbox Series X'):'PlayStation'));panel.append(profile);
 if(consoleId==='xbox'&&snapshot){
  profile.append(el('p','Gamerscore: '+(snapshot.gamerscore??'Unavailable')+' · Account: '+(snapshot.accountState||'Unavailable')),el('p','Console: '+(snapshot.consolePower||'Unavailable')));
  if(snapshot.currentTitle)profile.append(el('p','Account playing: '+snapshot.currentTitle));
  else if(snapshot.lastTitle)profile.append(el('p','Last title reported: '+snapshot.lastTitle));
  profile.append(el('p','Checked '+new Date(snapshot.observedAt).toLocaleTimeString()+'. Refresh to update.'));
 }else profile.append(el('p',consoleId==='xbox'?'Load installed games to check your profile and console.':'Console connection pending'));
 if(consoleId!=='xbox'){panel.append(el('p','Connect your PlayStation to enable its profile and library.'));return}
 const tools=el('div');tools.className='tools';panel.append(tools);
 button('Power on',()=>run(async()=>{await command('PowerOn');status='Xbox acknowledged power on.'}),tools,busy||readOnlyReview);
 button(apps.length?'Refresh Xbox':'Load installed games',()=>run(async()=>{const r=await command('Apps');snapshot=Number.isSafeInteger(r.snapshot?.observedAt)?r.snapshot:null;apps=(r.apps||[]).filter(a=>/^[a-zA-Z0-9]{8,32}$/.test(a.id)&&typeof a.name==='string'&&(!a.type||/game/i.test(a.type)));status=apps.length+' installed titles'+(r.truncated?' (first results only)':'')+(snapshot?'':'. Profile requires the updated Xbox companion.');library='Installed';const loadedApps=apps;import('./xbox-catalog-art.mjs').then(m=>m.loadXboxArt(loadedApps.map(a=>a.id))).then(art=>{if(apps!==loadedApps)return;apps=apps.map(a=>({...a,coverUrl:art[a.id]||a.coverUrl}));if(selected)selected=apps.find(a=>a.id===selected.id)||selected;if(!panel.hidden&&!busy)render()}).catch(()=>{})}),tools,busy||readOnlyReview);
 const libraries=el('div');libraries.className='libraries';panel.append(libraries);
 for(const label of ['Installed','Owned','Game Pass']){const b=button(label,()=>{library=label;selected=null;if(label==='Game Pass'&&!catalog.length){run(async()=>{const m=await import('./xbox-gamepass-catalog.mjs');const data=await m.loadGamePassCatalog();catalog=data.games;catalogUpdated=data.updatedAt;status=catalog.length+' Game Pass console titles.'})}else render()},libraries,busy);b.setAttribute('aria-pressed',String(library===label))}
 const live=el('p',busy?'Loading…':status);live.setAttribute('role','status');live.setAttribute('aria-live','polite');panel.append(live);
 if(library==='Owned'){panel.append(el('p','Owned library connection pending. Installed titles do not establish ownership.'));return}
 if(library==='Game Pass')panel.append(el('p','US console catalog · Updated '+(catalogUpdated?new Date(catalogUpdated).toLocaleString():'pending')+'. Availability depends on your subscription tier.'));
 if(selected){
 button('‹ Library',()=>{selected=null;render()},panel,busy);panel.append(el('h2',selected.name));
 if(selected.coverUrl){const cover=el('img');cover.className='selectedCover';cover.alt=selected.name+' cover';cover.src=selected.coverUrl;cover.onerror=()=>cover.remove();panel.append(cover)}
 const actions=el('div');actions.className='actions';panel.append(actions);
 const installed=apps.some(a=>a.id===selected.id);
 button('PLAY',()=>run(async()=>{await command('Launch:'+selected.id);status='Xbox acknowledged '+selected.name+'.'}),actions,busy||!installed).className='play';
 button('GAME NIGHT',()=>run(async()=>{if(!window.ManCaveScenes?.selectScene)throw Error('Scene controls are loading. Try again.');const picker=await import('./xbox-chill-picker.mjs?v=upper-samsung-r2');picker.saveGame(selected);await window.ManCaveScenes.selectScene('xbox-and-chill');status=document.querySelector('.customSceneStatus')?.textContent||'Review your scene connection before launching Game Night.'}),actions,busy||!installed);
 if(!installed)panel.append(el('p','Load installed games to verify this title is ready to launch.'));
 if(library==='Game Pass'){const store=el('a','View in Xbox Store');store.href='https://www.xbox.com/en-US/games/store/game/'+selected.id;store.target='_blank';store.rel='noopener noreferrer';panel.append(store)}
 button(favorites.has(selected.id)?'Remove favorite':'Add favorite',()=>{favorites.has(selected.id)?favorites.delete(selected.id):favorites.add(selected.id);try{localStorage.setItem(favoritesKey,JSON.stringify([...favorites]))}catch{}render()},panel,busy);
 return}
 const search=el('input');search.type='search';search.placeholder=library==='Game Pass'?'Search Game Pass':'Search installed games';search.setAttribute('aria-label',search.placeholder);search.value=query;panel.append(search);
 const filters=el('div');filters.className='tools';panel.append(filters);
 button(favoritesOnly?'All games':'Favorites',()=>{favoritesOnly=!favoritesOnly;render()},filters,busy);
 if(library==='Game Pass')button(installedOnly?'Show full catalog':'Installed only',()=>{installedOnly=!installedOnly;render()},filters,busy);
 const order=el('select');order.setAttribute('aria-label','Sort games');for(const [value,label] of [['az','A–Z'],['za','Z–A']]){const o=el('option',label);o.value=value;order.append(o)}order.value=sort;order.onchange=()=>{sort=order.value;paint()};filters.append(order);
 const grid=el('div');grid.className='covers';panel.append(grid);
 function paint(){grid.replaceChildren();const source=library==='Game Pass'?catalog:apps;const games=source.filter(a=>a.name.toLowerCase().includes(query.toLowerCase())&&(!favoritesOnly||favorites.has(a.id))&&(library!=='Game Pass'||!installedOnly||apps.some(i=>i.id===a.id))).sort((a,b)=>(sort==='az'?1:-1)*a.name.localeCompare(b.name));for(const game of games){const b=button('',()=>{selected=game;render()},grid,busy);b.className='cover';const fallback=el('div','XBOX');fallback.className='no-art';b.append(fallback);const image=game.image||game.imageUrl||game.coverUrl;if(typeof image==='string'&&/^https:\/\//.test(image)){const img=el('img');img.alt='';img.loading='lazy';img.src=image;img.onerror=()=>img.replaceWith(fallback);fallback.replaceWith(img)}b.append(el('span',game.name))}if(!games.length)grid.append(el('p',source.length?'No matching games.':library==='Game Pass'?'Game Pass catalog not loaded.':'Your installed games will appear here.'))}
 search.oninput=()=>{query=search.value;paint()};paint();
 }
 function open(){for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-current',String(b===gaming));root.querySelector('main').hidden=true;document.getElementById('ccNativeShell').hidden=true;document.getElementById('ccSubnav').hidden=true;document.getElementById('ccHardwareDetail')?.setAttribute('hidden','');panel.hidden=false;render()}
 gaming.onclick=open;
 nav.addEventListener('click',e=>{const target=e.target.closest('button');if(target&&target!==gaming){panel.hidden=true;gaming.setAttribute('aria-current','false')}});
 // Preserve the complete existing Sync screen through Settings.
 nav.querySelector('[data-tab="Settings"]')?.addEventListener('click',()=>{const sub=document.getElementById('ccSubnav');button('Sync',()=>{panel.hidden=true;sync.click();for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.tab==='Settings'))},sub)});
 // Keep delayed scene receipts visible without moving the user out of Gaming.
 new MutationObserver(()=>{if(!panel.hidden&&selected&&!busy){const message=document.querySelector('.customSceneStatus')?.textContent;if(message&&message!==status){status=message;const live=panel.querySelector('[role="status"]');if(live)live.textContent=status}}}).observe(document.getElementById('content')||root,{childList:true,subtree:true,characterData:true});
 window.addEventListener('cc-native-view',()=>{panel.hidden=true});
 if(!readOnlyReview)import('./firebase.js').then(({auth,onAuthStateChanged})=>onAuthStateChanged(auth,()=>{accountGeneration++;apps=[];snapshot=null;selected=null;status='Load installed games to check your Xbox connection.';if(!panel.hidden)render()})).catch(()=>{});
 if(readOnlyReview){const reviewNotice=el('p','Review uses the real Game Pass catalog. Console commands and account data require your connected controller.');reviewNotice.style.cssText='max-width:480px;margin:12px auto;padding:0 14px;color:#a9bed1';root.before(reviewNotice);}
}

