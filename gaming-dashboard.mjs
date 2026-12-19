
const root=document.getElementById('ccApproved');
const nav=root?.querySelector('nav');
const sync=nav?.querySelector('[data-tab="Sync"]');
if(root&&sync){
 const readOnlyReview=root.dataset.readOnlyReview==='true';
 const gaming=sync.cloneNode(true);gaming.dataset.tab='Gaming';gaming.replaceChildren(Object.assign(document.createElement('b'),{textContent:'🎮'}),document.createTextNode('Gaming'));sync.replaceWith(gaming);
 nav.querySelector('[data-tab="Control"]')?.after(gaming);
 const panel=document.createElement('section');panel.id='ccGaming';panel.hidden=true;root.querySelector('main').after(panel);
 const style=document.createElement('link');style.rel='stylesheet';style.href='./gaming-dashboard.css?v=2';document.head.append(style);
 let page='home',consoleId='xbox',library='Installed',apps=[],catalog=[],catalogUpdated=null,installedOnly=false,selected=null,snapshot=null,busy=false,query='',favoritesOnly=false,sort='az',status='Load your installed games to get started.';
 const favoritesKey='mcsb-gaming-favorites-v1';let favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem(favoritesKey)||'[]'))}catch{}
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const art=(x,y,w,h,cls='')=>{const node=el('span');node.className='sprite '+cls;node.style.cssText='aspect-ratio:'+w+'/'+h+';background-image:url(./assets/gaming-approved/dashboard.webp);background-size:'+(89800/w)+'% '+(175100/h)+'%;background-position:'+(100*x/(898-w))+'% '+(100*y/(1751-h))+'%';return node};
 function button(text,fn,parent,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;parent.append(b);return b}
 async function refreshXbox(){const r=await command('Apps');snapshot=Number.isSafeInteger(r.snapshot?.observedAt)?r.snapshot:null;apps=(r.apps||[]).filter(a=>/^[a-zA-Z0-9]{8,32}$/.test(a.id)&&typeof a.name==='string'&&(!a.type||/game/i.test(a.type)));status=apps.length+' installed titles'+(r.truncated?' (first results only)':'');const loadedApps=apps;import('./xbox-catalog-art.mjs').then(m=>m.loadXboxArt(loadedApps.map(a=>a.id))).then(artwork=>{if(apps!==loadedApps)return;apps=apps.map(a=>({...a,coverUrl:artwork[a.id]||a.coverUrl}));if(selected)selected=apps.find(a=>a.id===selected.id)||selected;if(!panel.hidden&&!busy)render()}).catch(()=>{})}
 function chooseLibrary(label){page='library';library=label;selected=null;if(label==='Game Pass'&&!catalog.length)return run(async()=>{const m=await import('./xbox-gamepass-catalog.mjs');const data=await m.loadGamePassCatalog();catalog=data.games;catalogUpdated=data.updatedAt;status=catalog.length+' catalog titles.'});render();window.scrollTo(0,0)}
 async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){status=e.message||String(e)}finally{busy=false;render()}}
 let accountGeneration=0;
 async function command(key){if(readOnlyReview)throw Error('Use your connected controller for console commands.');const generation=accountGeneration;const client=await import('./hardware-device-client.mjs?v=upper-samsung-r2');const receipt=await client.waitForReceipt(await client.request('xbox',key),175000);if(generation!==accountGeneration)throw Error('Controller account changed. Refresh Xbox to load this account.');if(receipt.status!=='accepted')throw Error(receipt.message||'Xbox command rejected');return receipt}
 function render(){
 panel.replaceChildren();panel.append(art(37,11,828,94,'gamingBrand'));
 if(page==='home'){
  const consoles=el('div');consoles.className='consoles';panel.append(consoles);
  for(const [id,label,x] of [['xbox','Xbox',20],['ps','PlayStation',460]]){const b=button('',()=>{consoleId=id;selected=null;render()},consoles,busy);b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(id===consoleId));b.append(art(x,139,419,167))}
  if(consoleId!=='xbox'){panel.append(el('p','PlayStation account and console connection pending.'));return}
  const profile=el('div');profile.className='profile';const avatar=el('div');avatar.className='avatar'+(snapshot?.accountState==='Online'?' online':'');avatar.append(art(42,352,137,138));const data=el('div');data.className='profileData';data.append(el('h2',snapshot?.gamertag||'Broncos5523'));const meta=el('p','Ⓖ '+(snapshot?.gamerscore??'—')+'  •  ');const presence=el('span',snapshot?.accountState||'Not connected');if(snapshot?.accountState==='Online')presence.className='online';meta.append(presence);data.append(meta);profile.append(avatar,data);
  const power=button('⏻',()=>run(async()=>{await command('PowerOn');status='Xbox acknowledged power on.'}),profile,busy||readOnlyReview);power.className='power';power.setAttribute('aria-label','Xbox power on');panel.append(profile);
  const featured=button('',()=>chooseLibrary('Installed'),panel,busy);featured.className='featured';
  if(snapshot?.currentTitle&&!/madden.*27/i.test(snapshot.currentTitle)){featured.classList.add('dynamic');featured.append(el('strong',snapshot.currentTitle));const active=apps.find(a=>a.name===snapshot.currentTitle);if(active?.coverUrl){const image=el('img');image.src=active.coverUrl;image.alt='';featured.append(image)}}else featured.append(art(11,534,874,366));const kicker=el('span',snapshot?.currentTitle?'NOW PLAYING':'GAME NIGHT');kicker.className='heroKicker';featured.append(kicker);
  const caption=el('span',snapshot?.currentTitle||'Madden theme · Current activity unavailable');caption.className='heroCaption';featured.append(caption);featured.setAttribute('aria-label',snapshot?.currentTitle||'Browse installed games');
  const libraries=el('div');libraries.className='libraries';panel.append(libraries);
  for(const [label,caption,x] of [['Installed','Installed Games',12],['Owned','Owned Games',309],['Game Pass','Game Pass',606]]){const b=button('',()=>chooseLibrary(label),libraries,busy);b.setAttribute('aria-label',caption);b.append(art(x,931,279,405),el('span',caption))}
  const storage=el('div');storage.className='storage';const storageLabel=el('div');storageLabel.className='storageLabel';storageLabel.append(el('strong','Console storage'),el('span','Unavailable'));const track=el('div');track.className='storageTrack';track.setAttribute('role','img');track.setAttribute('aria-label','Storage data unavailable');storage.append(storageLabel,track);panel.append(storage);
  const tools=el('div');tools.className='connectionTools';panel.append(tools);button('Refresh Xbox',()=>run(refreshXbox),tools,busy||readOnlyReview);
  const live=el('p',busy?'Loading…':readOnlyReview?'Design review · Account values are not connected.':status);live.className='statusLine';live.setAttribute('role','status');panel.append(live);return;
 }
 const heading=el('div');heading.className='pageTitle';button('‹',()=>{page='home';selected=null;render();window.scrollTo(0,0)},heading,busy).setAttribute('aria-label','Gaming dashboard');heading.append(el('h2',library==='Installed'?'Installed Games':library==='Owned'?'Owned Games':'Game Pass'));panel.append(heading);
 if(library==='Installed'){const tools=el('div');tools.className='tools';panel.append(tools);button('Refresh Xbox',()=>run(refreshXbox),tools,busy||readOnlyReview)}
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
}

