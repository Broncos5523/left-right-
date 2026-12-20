import {mergeOwnedLibrary,browseGames,generation,groupGameEditions,exclusionKey,ownedPreferences,renderOwnedTools} from './gaming-owned-library.mjs';
import {createPlayStationDashboard} from './playstation-dashboard.mjs?v=gaming-library-3';

import {featuredActivity,gameTheme} from './gaming-activity.mjs?v=1';
const root=document.getElementById('ccApproved');
const nav=root?.querySelector('nav');
const sync=nav?.querySelector('[data-tab="Sync"]');
if(root&&sync){
 const readOnlyReview=root.dataset.readOnlyReview==='true';
 const gaming=sync.cloneNode(true);gaming.dataset.tab='Gaming';gaming.replaceChildren(Object.assign(document.createElement('b'),{textContent:'🎮'}),document.createTextNode('Gaming'));sync.replaceWith(gaming);
 nav.querySelector('[data-tab="Control"]')?.after(gaming);
 const panel=document.createElement('section');panel.id='ccGaming';panel.hidden=true;root.querySelector('main').after(panel);
 const style=document.createElement('link');style.rel='stylesheet';style.href='./gaming-dashboard.css?v=side-tv-home-1';document.head.append(style);
 let page='home',consoleId='xbox',library='Installed',apps=[],catalog=[],catalogUpdated=null,installedOnly=false,selected=null,snapshot=null,busy=false,query='',favoritesOnly=false,sort='az',status='Load your installed games to get started.';
 const favoritesKey='mcsb-gaming-favorites-v1';let favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem(favoritesKey)||'[]'))}catch{}
 const metadata=new Map();
 let activity=null,ownerUid='';
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const art=(x,y,w,h,cls='')=>{const node=el('span');node.className='sprite '+cls;node.style.cssText='aspect-ratio:'+w+'/'+h+';background-image:url(./assets/gaming-approved/dashboard.webp);background-size:'+(89800/w)+'% '+(175100/h)+'%;background-position:'+(100*x/(898-w))+'% '+(100*y/(1751-h))+'%';return node};
 function button(text,fn,parent,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;parent.append(b);return b}
 const playstation=createPlayStationDashboard({panel,el,button,art,readOnlyReview,isVisible:()=>!panel.hidden&&consoleId==='ps'});
 function ensureDetails(game){if(!game?.id||metadata.has(game.id))return;metadata.set(game.id,null);import('./xbox-game-details.mjs').then(m=>m.loadGameDetails(game.id)).then(detail=>{metadata.set(game.id,detail);if((selected?.id===game.id||activity?.game.id===game.id)&&!panel.hidden&&!busy)render()}).catch(()=>metadata.delete(game.id))}
 function selectGame(game){selected=game;render();window.scrollTo(0,0);if(!game.id.startsWith('manual:'))ensureDetails(game)}
 async function refreshXbox(){
  const r=await command('Apps'),generation=accountGeneration;
  const libraryModule=await import('./xbox-installed-library.mjs?v=gaming-library-2');
  const verified=await libraryModule.loadInstalledGames(Array.isArray(r.apps)?r.apps:[]);
  if(generation!==accountGeneration)throw Error('Controller account changed. Refresh Xbox again.');
  snapshot=Number.isSafeInteger(r.snapshot?.observedAt)?r.snapshot:null;
  apps=verified.games;selected=selected?(apps.find(a=>a.id===selected.id)||selected):null;
  let previous=null;const activityKey=ownerUid&&snapshot?.gamertag?'mcsb-last-played-v1:'+ownerUid+':'+snapshot.gamertag:null;
  try{if(activityKey)previous=JSON.parse(localStorage.getItem(activityKey)||'null')}catch{}
  activity=featuredActivity(snapshot,apps,previous);
  if(activity){ensureDetails(activity.game);try{if(activityKey)localStorage.setItem(activityKey,JSON.stringify({game:{id:activity.game.id,name:activity.game.name},at:activity.at}))}catch{}}
  status=apps.length+' installed games · '+verified.addons.length+' add-ons hidden · '+verified.applications.length+' apps hidden'+(verified.unknown.length?' · '+verified.unknown.length+' products could not be verified':'')+(r.truncated?' · Inventory truncated':'');
 }
 const prefs=()=>ownedPreferences(window.localStorage,ownerUid?'mcsb-owned-v1:xbox:'+ownerUid:null);
 let libraryPlatform='';
 function chooseLibrary(label){page='library';library=label;selected=null;query='';libraryPlatform='';installedOnly=false;favoritesOnly=false;if(label==='Game Pass'&&!catalog.length)return run(async()=>{const m=await import('./xbox-gamepass-catalog.mjs?v=gaming-library-2');const data=await m.loadGamePassCatalog();catalog=data.games;catalogUpdated=data.updatedAt;status=catalog.length+' catalog titles.'});render();window.scrollTo(0,0)}
 async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){status=e.message||String(e)}finally{busy=false;render()}}
 let accountGeneration=0;
 async function command(key){if(readOnlyReview)throw Error('Use your connected controller for console commands.');const generation=accountGeneration;const client=await import('./hardware-device-client.mjs?v=upper-samsung-r2');const receipt=await client.waitForReceipt(await client.request('xbox',key),175000);if(generation!==accountGeneration)throw Error('Controller account changed. Refresh Xbox to load this account.');if(receipt.status!=='accepted')throw Error(receipt.message||'Xbox command rejected');return receipt}
 function render(){
 panel.dataset.console=consoleId;panel.replaceChildren();panel.append(art(37,11,828,94,'gamingBrand'));
 if(page==='home'){
  const consoles=el('div');consoles.className='consoles';panel.append(consoles);
  for(const [id,label,x] of [['xbox','Xbox',20],['ps','PlayStation',460]]){const b=button('',()=>{consoleId=id;selected=null;render()},consoles,busy);b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(id===consoleId));b.append(art(x,139,419,167))}
  if(consoleId!=='xbox'){playstation.render();return}
  const profile=el('div');profile.className='profile';const avatar=el('div');avatar.className='avatar'+(snapshot?.accountState==='Online'?' online':'');const avatarFallback=art(42,352,137,138);avatar.append(avatarFallback);if(snapshot?.gamerpic){const pic=el('img');pic.src=snapshot.gamerpic;pic.alt='Xbox profile picture';pic.onerror=()=>pic.replaceWith(avatarFallback);avatar.replaceChildren(pic)}const data=el('div');data.className='profileData';data.append(el('h2',snapshot?.gamertag||'Broncos5523'));const meta=el('p','Ⓖ '+(snapshot?.gamerscore??'—')+'  •  ');const presence=el('span',snapshot?.accountState||(snapshot?'Unavailable':'Not connected'));if(snapshot?.accountState==='Online')presence.className='online';meta.append(presence);data.append(meta);profile.append(avatar,data);
  const power=button('⏻',()=>run(async()=>{await command('PowerOn');status='Xbox acknowledged power on.'}),profile,busy||readOnlyReview);power.className='power';power.setAttribute('aria-label','Xbox power on');panel.append(profile);
  const current=featuredActivity(snapshot,apps,activity),game=current?.game,detail=game?metadata.get(game.id):null,theme=gameTheme(game,detail);
  const featured=button('',()=>{if(!game){chooseLibrary('Installed');return}page='library';library=apps.some(a=>a.id===game.id)?'Installed':'Recent';selectGame(game)},panel,busy);featured.className='featured gameBanner';
  if(game&&theme.kind==='madden27')featured.append(art(11,534,874,366));
  else if(game&&theme.url){const image=el('img');image.className='bannerImage';image.src=theme.url;image.alt='';image.onerror=()=>image.remove();featured.append(image)}
  if(!game||!theme.branded){const shade=el('span');shade.className='bannerShade';featured.append(shade);const title=el('strong',game?.name||'Your gaming activity');title.className='bannerGameTitle';featured.append(title)}
  const kicker=el('span',current?.mode==='current'?'NOW PLAYING':game?'LAST PLAYED':'GAME ACTIVITY');kicker.className='heroKicker';featured.append(kicker);
  const caption=el('span',game?(current.mode==='current'?'Xbox activity · Checked '+new Date(current.at).toLocaleTimeString():'Last reported played · '+new Date(current.at).toLocaleString()):'Refresh Xbox to load current or last-played activity');caption.className='heroCaption';featured.append(caption);featured.setAttribute('aria-label',game?'Open '+game.name:'Browse installed games');
  const libraries=el('div');libraries.className='libraries';panel.append(libraries);
  for(const [label,caption,x] of [['Installed','Installed Games',12],['Owned','Owned Games',309],['Game Pass','Game Pass',606]]){const b=button('',()=>chooseLibrary(label),libraries,busy);b.setAttribute('aria-label',caption);b.append(art(x,931,279,405),el('span',caption))}
  const storage=el('div');storage.className='storage';const storageLabel=el('div');storageLabel.className='storageLabel';const st=snapshot?.storage,hasStorage=Number.isSafeInteger(st?.totalBytes)&&st.totalBytes>0&&Number.isSafeInteger(st?.freeBytes)&&st.freeBytes>=0&&st.freeBytes<=st.totalBytes;const gb=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(n/1e9)+' GB';storageLabel.append(el('strong',hasStorage&&st.deviceCount>1?'Console storage · all drives':'Console storage'),el('span',hasStorage?gb(st.freeBytes)+' free':'Unavailable'));const track=el('div');track.className='storageTrack';track.setAttribute('role','img');track.setAttribute('aria-label',hasStorage?gb(st.freeBytes)+' free of '+gb(st.totalBytes):'Storage data unavailable');if(hasStorage){const fill=el('span');fill.style.width=((st.totalBytes-st.freeBytes)/st.totalBytes*100)+'%';track.append(fill);track.title=gb(st.totalBytes-st.freeBytes)+' used of '+gb(st.totalBytes)}storage.append(storageLabel,track);if(hasStorage)storage.append(el('p',gb(st.totalBytes-st.freeBytes)+' used of '+gb(st.totalBytes)));panel.append(storage);
  const tools=el('div');tools.className='connectionTools';panel.append(tools);button('Refresh Xbox',()=>run(refreshXbox),tools,busy||readOnlyReview);
  const profileIssue=snapshot&&!snapshot.gamertag?' Profile lookup: '+(snapshot.profileStatus||'unavailable')+'.':'';const live=el('p',busy?'Loading…':readOnlyReview?'Design review · Account values are not connected.':status+profileIssue);live.className='statusLine';live.setAttribute('role','status');panel.append(live);return;
 }
 const heading=el('div');heading.className='pageTitle';button('‹',()=>{if(selected){selected=null;if(library==='Recent')page='home'}else page='home';render();window.scrollTo(0,0)},heading,busy).setAttribute('aria-label',selected?'Back to library':'Gaming dashboard');heading.append(el('h2',library==='Installed'?'Installed Games':library==='Owned'?'Owned Games':library==='Recent'?'Recent Game':'Game Pass'));panel.append(heading);
 if(library==='Installed'){const tools=el('div');tools.className='tools';panel.append(tools);button('Refresh Xbox',()=>run(refreshXbox),tools,busy||readOnlyReview)}
 const live=el('p',busy?'Loading…':status);live.setAttribute('role','status');live.setAttribute('aria-live','polite');panel.append(live);
 if(library==='Owned'){panel.append(el('p','Owned library connection pending. Installed titles do not establish ownership.'));return}
 if(library==='Game Pass'&&!selected)panel.append(el('p','US console catalog · Updated '+(catalogUpdated?new Date(catalogUpdated).toLocaleString():'pending')+'. Availability depends on your subscription tier.'));
 if(selected){
 if(selected.editions?.length>1){const editions=el('div');editions.className='tools';editions.setAttribute('aria-label','Game editions');for(const edition of selected.editions){const b=button(edition.name,()=>selectGame({...edition,editions:selected.editions}),editions,busy);b.setAttribute('aria-pressed',String(edition.id===selected.id))}panel.append(editions);}
 const detail=metadata.get(selected.id),titleId=selected.xboxTitleId||(selected.id===snapshot?.currentProductId?snapshot.currentTitleId:selected.id===snapshot?.lastProductId?snapshot.lastTitleId:null);
 const progress=titleId?snapshot?.titleProgress?.find(row=>row.titleId===titleId):null;const installed=apps.some(a=>a.id===selected.id);
 const favorite=button(favorites.has(selected.id)?'♥':'♡',()=>{favorites.has(selected.id)?favorites.delete(selected.id):favorites.add(selected.id);try{localStorage.setItem(favoritesKey,JSON.stringify([...favorites]))}catch{}render()},heading,busy);favorite.className='favoriteIcon';favorite.setAttribute('aria-label','Favorite game');favorite.setAttribute('aria-pressed',String(favorites.has(selected.id)));
 const hero=el('div');hero.className='detailHero';if(detail?.heroUrl){const img=el('img');img.className='detailBackdrop';img.src=detail.heroUrl;img.alt='';hero.append(img)}
 const identity=el('div');identity.className='detailIdentity';const coverUrl=detail?.coverUrl||selected.coverUrl;if(coverUrl){const cover=el('img');cover.className='detailCover';cover.alt=selected.name+' cover';cover.src=coverUrl;cover.onerror=()=>cover.remove();identity.append(cover)}const copy=el('div');copy.append(el('h2',selected.name),el('p',detail?.publisher||'Xbox'));if(installed){const badge=el('span','✓ Installed');badge.className='detailInstalled';copy.append(badge)}identity.append(copy);hero.append(identity);panel.append(hero);
 const actions=el('div');actions.className='actions';panel.append(actions);
 button('PLAY',()=>run(async()=>{await command('Launch:'+selected.id);status='Xbox acknowledged '+selected.name+'.'}),actions,busy||!installed).className='play';
 button('GAME NIGHT',()=>run(async()=>{if(!window.ManCaveScenes?.selectScene)throw Error('Scene controls are loading. Try again.');const picker=await import('./xbox-chill-picker.mjs?v=upper-samsung-r2');picker.saveGame(selected);await window.ManCaveScenes.selectScene('xbox-and-chill');status=document.querySelector('.customSceneStatus')?.textContent||'Review your scene connection before launching Game Night.'}),actions,busy||!installed);
 if(installed&&ownerUid&&library!=='Owned')button('Mark as owned',()=>{const p=prefs(),v=p.load(),k=exclusionKey(selected);if(p.save({confirmed:[...v.confirmed.filter(g=>g.id!==selected.id),{id:selected.id,name:selected.name,platform:selected.platform||null,coverUrl:selected.coverUrl||null}],excluded:v.excluded.filter(x=>x!==k)})){status='Saved to Owned Games.';render()}},panel);
 if(library==='Owned'&&ownerUid)button('Exclude from Owned Games',()=>{const p=prefs(),v=p.load();if(p.save({...v,excluded:[...new Set([...v.excluded,exclusionKey(selected)])]})){selected=null;render()}},panel);
 if(!installed)panel.append(el('p','Load installed games to verify this title is ready to launch.'));
 if(!selected.id.startsWith('manual:')&&(library==='Game Pass'||!installed)){const store=el('a','View in Xbox Store');store.href='https://www.xbox.com/en-US/games/store/game/'+selected.id;store.target='_blank';store.rel='noopener noreferrer';panel.append(store)}
 const actionNotes=el('div');actionNotes.className='actionNotes';actionNotes.append(el('span','Xbox only'),el('span','Xbox + existing boards'));actions.after(actionNotes);
 actionNotes.after(live);if(!busy&&/^\d+ catalog titles\./.test(status))live.hidden=true;
 panel.append(el('h3','My stats'));const stats=el('div');stats.className='gameStats';const last=titleId&&titleId===snapshot?.lastTitleId&&Number.isFinite(Date.parse(snapshot.lastPlayedAt))?new Date(snapshot.lastPlayedAt).toLocaleDateString():'—';for(const [label,value] of [['Time played','—'],['Last played',last],['Gamerscore',progress?.score==null?'—':progress.max==null?String(progress.score):progress.score+' / '+progress.max],['Achievements',progress?.earned==null?'—':String(progress.earned)]]){const stat=el('div');stat.append(el('strong',value),el('span',label));stats.append(stat)}panel.append(stats);
 if(detail?.screenshots?.length){panel.append(el('h3','Media'));const media=el('div');media.className='gameMedia';for(const src of detail.screenshots){const img=el('img');img.src=src;img.alt=selected.name+' screenshot';img.loading='lazy';media.append(img)}panel.append(media)}
 const information=el('details');information.className='gameInformation';information.append(el('summary','Game information'),el('p',detail?.description||'Game information is loading or unavailable.'));panel.append(information);
 return}
 if(library==='Owned'){panel.append(el('p','Physical games you add here. Xbox purchases and subscription ownership are not available from the connected console.'));if(ownerUid)renderOwnedTools({parent:panel,el,button,prefs:prefs(),platforms:['Xbox Series','Xbox One','Xbox 360','Xbox'],onChange:render});}
 const searchRow=el('div');searchRow.className='searchRow';panel.append(searchRow);const search=el('input');search.type='search';search.placeholder=library==='Game Pass'?'Search Game Pass':library==='Owned'?'Search owned games':'Search installed games';search.setAttribute('aria-label',search.placeholder);search.value=query;searchRow.append(search);
 const filters=el('div');filters.className='tools';panel.append(filters);
 for(const label of ['All games','Installed','Favorites']){const b=button(label,()=>{installedOnly=label==='Installed';favoritesOnly=label==='Favorites';render()},filters,busy);b.setAttribute('aria-pressed',String(label==='Installed'?installedOnly:label==='Favorites'?favoritesOnly:!installedOnly&&!favoritesOnly))}
 const order=el('select');order.setAttribute('aria-label','Sort games');for(const [value,label] of [['az','A–Z'],['za','Z–A']]){const o=el('option',label);o.value=value;order.append(o)}order.value=sort;order.onchange=()=>{sort=order.value;paint()};searchRow.append(order);
 const source=library==='Game Pass'?catalog:library==='Owned'?mergeOwnedLibrary(prefs().load()):apps;
 const knownGenerations=Array.from(new Set(source.flatMap(g=>g.platforms?.length?g.platforms:[generation(g)]))).filter(p=>p!=='Unknown');if(knownGenerations.length){const gen=el('select');gen.setAttribute('aria-label','Playable on');for(const [value,label] of [['','All generations'],...knownGenerations.map(p=>[p,p])]){const opt=el('option',label);opt.value=value;gen.append(opt)}gen.value=libraryPlatform;gen.onchange=()=>{libraryPlatform=gen.value;paint()};searchRow.append(gen);}
 const grid=el('div');grid.className='covers';panel.append(grid);
 function paint(){grid.replaceChildren();const games=browseGames(source,{query,sort,platform:libraryPlatform}).filter(a=>(!favoritesOnly||favorites.has(a.id))&&(!installedOnly||apps.some(i=>i.id===a.id)));const groups=groupGameEditions(games,{preferExact:true});for(const group of groups){const game=group.editions.find(g=>apps.some(a=>a.id===g.id))||group.editions[0];const b=button('',()=>selectGame({...game,editions:group.editions}),grid,busy);b.className='cover';b.setAttribute('aria-label',game.name);const fallback=el('div',game.name);fallback.className='no-art';b.append(fallback);const image=game.image||game.imageUrl||game.coverUrl;if(typeof image==='string'&&/^https:\/\//.test(image)){const img=el('img');img.alt='';img.loading='lazy';img.src=image;img.onerror=()=>img.replaceWith(fallback);fallback.replaceWith(img)}if(apps.some(a=>a.id===game.id)){const badge=el('span','✓ Installed');badge.className='installedBadge';b.append(badge)}}if(!games.length)grid.append(el('p',source.length?'No matching games.':library==='Game Pass'?'Game Pass catalog not loaded.':library==='Owned'?'No physical games added on this browser.':'Your installed games will appear here.'))}
 search.oninput=()=>{query=search.value;paint()};paint();
 }
 function refreshActivityIfNeeded(){if(consoleId==='ps')return;if(!readOnlyReview&&ownerUid&&!busy&&!panel.hidden&&page==='home'&&document.visibilityState!=='hidden'&&(!snapshot||Date.now()-snapshot.observedAt>=60000))return run(refreshXbox)}
 function open(){consoleId='xbox';page='home';playstation.home();for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-current',String(b===gaming));root.querySelector('main').hidden=true;document.getElementById('ccNativeShell').hidden=true;document.getElementById('ccSubnav').hidden=true;document.getElementById('ccHardwareDetail')?.setAttribute('hidden','');panel.hidden=false;render();refreshActivityIfNeeded()}
 gaming.onclick=open;
 nav.addEventListener('click',e=>{const target=e.target.closest('button');if(target&&target!==gaming){panel.hidden=true;gaming.setAttribute('aria-current','false')}});
 // Preserve the complete existing Sync screen through Settings.
 nav.querySelector('[data-tab="Settings"]')?.addEventListener('click',()=>{const sub=document.getElementById('ccSubnav');button('Sync',()=>{panel.hidden=true;sync.click();for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.tab==='Settings'))},sub)});
 // Keep delayed scene receipts visible without moving the user out of Gaming.
 new MutationObserver(()=>{if(!panel.hidden&&selected&&!busy){const message=document.querySelector('.customSceneStatus')?.textContent;if(message&&message!==status){status=message;const live=panel.querySelector('[role="status"]');if(live)live.textContent=status}}}).observe(document.getElementById('content')||root,{childList:true,subtree:true,characterData:true});
 window.addEventListener('cc-native-view',()=>{panel.hidden=true});
 if(!readOnlyReview)import('./firebase.js').then(({auth,onAuthStateChanged})=>onAuthStateChanged(auth,user=>{accountGeneration++;ownerUid=user&&!user.isAnonymous?user.uid:'';apps=[];snapshot=null;activity=null;selected=null;status='Load installed games to check your Xbox connection.';if(!panel.hidden){render();refreshActivityIfNeeded()}})).catch(()=>{});
 if(!readOnlyReview){setInterval(refreshActivityIfNeeded,60000);document.addEventListener('visibilitychange',refreshActivityIfNeeded)}
}

