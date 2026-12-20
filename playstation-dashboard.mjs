import {PS_PLUS_FINDER,PS_PLUS_TIERS,PS_PLUS_MAX_BYTES,parsePlayStationPlusCatalog,playStationPlusStorage,publicPlayStationPlusGames,playStationPlusSnapshotAge} from './playstation-plus-catalog.mjs';
import {mergeOwnedLibrary,browseGames,generation,groupGameEditions,exclusionKey,ownedPreferences,renderOwnedTools} from './gaming-owned-library.mjs';
import {PLAYSTATION_RECEIPT_ID,playStationActivity,playStationIsFresh} from './playstation-snapshot.mjs';
// Shared Xbox panel geometry and helpers; all PlayStation state stays separate.
export function createPlayStationDashboard({panel,el,button,art,readOnlyReview,isVisible}){
 let snapshot=null,status='Connect the existing companion to load PlayStation.',page='home',selected=null,accountGeneration=0,unsubscribe=()=>{},subscribe=null,ownerUid='',query='',order='az',platform='',plusView='all',plusNotice='',plusSort='az';
 const img=(src,cls,alt='')=>{const node=el('img');node.src=src;node.className=cls;node.alt=alt;node.referrerPolicy='no-referrer';node.onerror=()=>node.remove();return node};
 const repaint=()=>{if(isVisible()&&!((panel.contains(document.activeElement)&&['INPUT','SELECT'].includes(document.activeElement?.tagName))||panel.querySelector('.psPlusOptions[open]')))render()};
 const catalogs=()=>playStationPlusStorage(window.localStorage,ownerUid);
 const preferences=()=>ownedPreferences(window.localStorage,ownerUid?'mcsb-owned-v1:ps:'+ownerUid:null);
 function showLibrary(label){page=label;selected=null;query='';platform='';plusView='all';plusNotice='';plusSort='az';render();window.scrollTo(0,0)}
 function refresh(){
  if(!subscribe)return;
  unsubscribe();status='Reconnecting to PlayStation status…';subscribe();repaint();
 }
 function renderPlus(content){
  content.dataset.psPlusView='';
  const catalogStore=catalogs(),catalog=catalogStore.load();
  const fromCatalog=plusView!=='claims';
  const selectedTiers=plusView==='all'?PS_PLUS_TIERS:[plusView];
  const activeTiers=fromCatalog&&catalog?selectedTiers.filter(tier=>catalog.coverage[tier]!=='not-included'):[];
  const source=fromCatalog?activeTiers.flatMap(tier=>publicPlayStationPlusGames(catalog,tier)):(snapshot?.plus?.games||[]);
  const row=el('div');row.className='psPlusIntro';
  const total=groupGameEditions(source).length;
  const count=el('p',total+(fromCatalog?' catalog titles.':' claimed titles.'));
  count.setAttribute('role','status');row.append(count);
  const options=el('details');options.className='psPlusOptions';
  options.append(el('summary','Catalog info'));
  const info=el('div');info.className='gameInformation';
  const external=(name,url)=>{const a=el('a',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
  if(catalog){
   const attribution=el('p',catalog.source.license+' · ');
   attribution.append(external(catalog.source.name,catalog.source.url));
   if(catalog.source.artwork)attribution.append(' · Cover art: ',external(catalog.source.artwork.name,catalog.source.artwork.url));
   info.append(attribution);
  }
  info.append(external('Browse the official US PlayStation catalog',PS_PLUS_FINDER));
  if(ownerUid){
   const file=el('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','Approved US PlayStation Plus JSON');
   const fileLabel=el('label',catalog?'Replace catalog file':'Import catalog file');fileLabel.append(file);
   const notice=el('p',plusNotice);notice.setAttribute('role','status');info.append(fileLabel,notice);
   file.onchange=async()=>{
    const chosen=file.files?.[0],scope=ownerUid;if(!chosen)return;
    try{
     if(chosen.size>PS_PLUS_MAX_BYTES)throw Error('This catalog file is too large.');
     const next=parsePlayStationPlusCatalog(JSON.parse(await chosen.text()));
     if(scope!==ownerUid)return;
     if(!catalogStore.save(next))throw Error('The catalog file could not be saved in this browser.');
     plusNotice='Saved in this browser. No account changes.';plusView='all';query='';platform='';render();
    }catch(error){notice.textContent=error instanceof SyntaxError?'This file is not valid JSON.':error.message||'The catalog file could not be loaded.'}
   };
   if(catalog)button('Remove saved catalog',()=>{if(catalogStore.remove()){plusNotice='Saved catalog removed.';plusView='all';query='';platform='';render()}},info);
  }
  options.append(info);row.append(options);content.append(row);
  if(fromCatalog&&catalog){
   const stale=playStationPlusSnapshotAge(catalog)==='stale';
   const partial=activeTiers.some(t=>catalog.coverage[t]==='partial')||activeTiers.length!==selectedTiers.length;
   content.append(el('p','US '+(partial?'partial catalog':'catalog')+' · '+new Date(catalog.asOf).toLocaleDateString()+'. '+(stale?'Older snapshot. Check PlayStation for current availability.':plusView==='Premium'?'Premium-only titles. Availability depends on your subscription.':'Availability depends on your subscription tier.')));
  }else if(!fromCatalog)content.append(el('p','Your account’s claimed Plus games, not the subscription catalog.'));
  const searchRow=el('div');searchRow.className='searchRow';
  const search=el('input');search.type='search';search.placeholder='Search PS Plus';search.setAttribute('aria-label','Search PS Plus');search.value=query;
  const sort=el('select');sort.setAttribute('aria-label','Sort games');for(const [v,label] of [['az','A–Z'],['za','Z–A']]){const o=el('option',label);o.value=v;sort.append(o)}sort.value=plusSort;
  const gen=el('select');gen.setAttribute('aria-label','Playable on');
  const available=[...new Set(source.flatMap(g=>g.platforms?.length?g.platforms:[generation(g)]))].filter(p=>p!=='Unknown');
  for(const value of ['',...available]){const o=el('option',value||'All gen.');o.value=value;gen.append(o)}
  gen.value=available.includes(platform)?platform:'';gen.disabled=!available.length;
  searchRow.append(search,sort,gen);content.append(searchRow);
  const filters=el('div');filters.className='tools psPlusFilters';filters.setAttribute('aria-label','PlayStation Plus library view');
  for(const [value,label] of [['all','All games'],...PS_PLUS_TIERS.map(t=>[t,t]),['claims','Claims']]){
   const b=button(label,()=>{plusView=value;platform='';selected=null;render()},filters);
   if(value==='claims')b.setAttribute('aria-label','My claims');
   b.setAttribute('aria-pressed',String(value===plusView));
  }
  content.append(filters);
  const grid=el('div');grid.className='covers';content.append(grid);
  function paint(){
   grid.replaceChildren();
   const games=groupGameEditions(browseGames(source,{query,platform:gen.value,sort:plusSort}));
   for(const game of games){
    const b=button('',()=>{selected={...game.editions[0],editions:game.editions};render();window.scrollTo(0,0)},grid);
    b.className='cover';b.setAttribute('aria-label',game.name);
    const fallback=el('div',game.name);fallback.className='no-art';b.append(fallback);
    if(game.coverUrl){
     const cover=img(game.coverUrl,'',game.name);cover.loading='lazy';cover.decoding='async';
     cover.onerror=()=>cover.replaceWith(fallback);fallback.replaceWith(cover);
    }
   }
   if(!games.length){
    const message=source.length?'No matching games.':fromCatalog?(catalog?'No active listings in this tier.':'Open Catalog info to import your US catalog file.'):'No claims returned for this account.';
    const empty=el('p',message);empty.className='psPlusEmpty';grid.append(empty);
   }
  }
  search.oninput=()=>{query=search.value;paint()};sort.onchange=()=>{plusSort=sort.value;paint()};gen.onchange=()=>{platform=gen.value;paint()};paint();
 }
 function render(){
  panel.querySelector('[data-ps-content]')?.remove();
  const content=el('div');content.dataset.psContent='';if(page==='PlayStation Plus')content.dataset.psPlusView='';panel.append(content);
  if(page!=='home'){
   const title=el('div');title.className='pageTitle';button('‹',()=>{if(selected)selected=null;else page='home';render()},title).setAttribute('aria-label','Back');title.append(el('h2',selected?.name||page));content.append(title);
   if(selected){
    const hero=el('div');hero.className='detailHero';if(selected.coverUrl)hero.append(img(selected.coverUrl,'detailBackdrop'));
    const identity=el('div');identity.className='detailIdentity';identity.append(el('h2',selected.name));hero.append(identity);content.append(hero);
    if(selected.catalogOnly){const detail=el('p',selected.tier+' · '+({download:'Download',stream:'Streaming only','download-and-stream':'Download or stream'}[selected.access])+' · '+selected.platforms.join(' / '));content.append(detail,el('p','Catalog listing only. Your subscription and access are not confirmed.'));if(selected.endsAt)content.append(el('p','Listing ends · '+new Date(selected.endsAt).toLocaleString()));return;}
    if(Number.isSafeInteger(selected.sizeBytes))content.append(el('p','Installed size · '+(selected.sizeBytes/1e9).toFixed(1)+' GB'));
    for(const edition of selected.editions||[]){if(edition.id!==selected.id||edition.platform!==selected.platform)button(generation(edition),()=>{selected={...edition,editions:selected.editions};render()},content)}
    if(Number.isSafeInteger(selected.playSeconds))content.append(el('p','Time played · '+(selected.playSeconds/3600).toFixed(1)+' hours'));
    else content.append(el('p','Time played unavailable'));
    if(selected.sources?.length){const sourceLabels={purchase:'Digital purchase',confirmed:'Manually confirmed', 'played-assumed':'Played (presumed owned)'};content.append(el('p',selected.sources.map(x=>sourceLabels[x]||x).join(' · ')));}
    const trophies=selected.trophies;if(trophies)content.append(el('p','Trophies · '+trophies.earned+' / '+trophies.total+(trophies.progress===null?'':' · '+trophies.progress+'% trophy progress')));
    else content.append(el('p','Trophy progress unavailable'));
    if(selected.lastPlayedAt)content.append(el('p','Last played · '+new Date(selected.lastPlayedAt).toLocaleString()));
    if(ownerUid&&page==='Owned Games')button('Exclude from Owned Games',()=>{const prefs=preferences(),v=prefs.load(),key=exclusionKey(selected);if(prefs.save({...v,excluded:[...new Set([...v.excluded,key])]})){selected=null;render()}},content);
    content.append(el('p','Start this game on your PS5. Remote game launching is not connected.'));return;
   }
   if(page==='PlayStation Plus'){renderPlus(content);return;}
   const libraryKey={'Owned Games':'owned','Installed Games':'installed'}[page];
   let library=libraryKey?snapshot?.[libraryKey]:null;
   if(page==='Owned Games'&&(snapshot||ownerUid)){const v=preferences().load(),history=snapshot?.played;const games=mergeOwnedLibrary({purchased:library?.games||[],played:history?.games?.length||history?.status==='ready'?history.games:snapshot?.recentGames||[],...v,assumePlayedOwned:true});library={...library,games,status:history?.status==='ready'&&library?.status==='ready'?'ready':'partial',observedAt:history?.observedAt||library?.observedAt};}
   if(page==='Owned Games'&&ownerUid)renderOwnedTools({parent:content,el,button,prefs:preferences(),platforms:['PS5','PS4'],onChange:render});
   if(page==='Recently Played'||library){
    if(library&&!library.publicCatalog){
     const notes=page==='Owned Games'?'Digital purchases, manually added physical games, and available PS4/PS5 play history. Play history is presumed ownership, not purchase proof.':page==='PlayStation Plus'?'Your account’s claimed Plus titles. This is not the full Extra/Premium catalogue; access depends on your subscription.':'Installed titles reported by PSN for PS5-095. Sony may include media apps.';
     content.append(el('p',notes));
     const checked=library.observedAt?' · Checked '+new Date(library.observedAt).toLocaleString():'';
     content.append(el('p',(library.status==='stale'?'Saved library · refresh unavailable':library.status==='partial'?'Partial library':library.status==='unavailable'?'Library unavailable':(library.games?.length||0)+' titles')+checked));
    }
    const source=library?(library.games||[]):(snapshot?.recentGames||[]);const searchRow=el('div');searchRow.className='searchRow';const search=el('input');search.type='search';search.placeholder='Search games';search.setAttribute('aria-label','Search PlayStation games');search.value=query;const gen=el('select');gen.setAttribute('aria-label','Console generation');const sort=el('select');sort.setAttribute('aria-label','Sort games');for(const [value,label] of [['','All generations'],...Array.from(new Set(source.flatMap(g=>g.platforms?.length?g.platforms:[generation(g)]))).map(p=>[p,p])]){const o=el('option',label);o.value=value;gen.append(o)}for(const [value,label] of [['az','A–Z'],['za','Z–A'],['recent','Recently played'],['playtime','Time played']]){const o=el('option',label);o.value=value;sort.append(o)}gen.value=platform;sort.value=order;searchRow.append(search,gen,sort);content.append(searchRow);const grid=el('div');grid.className='covers';content.append(grid);
    function paint(){grid.replaceChildren();const games=groupGameEditions(browseGames(source,{query,platform,sort:order}));for(const game of games){const b=button('',()=>{selected={...game.editions[0],editions:game.editions};render()},grid);b.className='cover';b.setAttribute('aria-label',game.name);const fallback=el('div',game.name);fallback.className='no-art';b.append(fallback);if(game.coverUrl){const cover=img(game.coverUrl,'',game.name);cover.onerror=()=>cover.replaceWith(fallback);fallback.replaceWith(cover)}}
    if(!games.length)grid.append(el('p',source.length?'No matching games.':library?library.status==='unavailable'?'PSN did not return this library. Your profile and recent games remain connected.':library.publicCatalog?'No active listings in this tier in the saved snapshot.':'No titles returned for this library.':'No recent games were returned by the connected snapshot.'));}
    search.oninput=()=>{query=search.value;paint()};gen.onchange=()=>{platform=gen.value;paint()};sort.onchange=()=>{order=sort.value;paint()};paint();
   }else{
    const descriptions={'Installed Games':'PS5 installed inventory is unavailable. Recently played games do not establish what is installed.','Owned Games':'Owned-game retrieval has not been verified for this account. Recently played games do not establish ownership.','PlayStation Plus':'PlayStation Plus library access has not been connected. Game access depends on your subscription and region.'};
    content.append(el('p',descriptions[page]));button('Recently Played',()=>showLibrary('Recently Played'),content);
   }
   return;
  }
  const fresh=playStationIsFresh(snapshot),online=fresh&&snapshot.accountState==='online';
  const profile=el('div');profile.className='profile';const avatar=el('div');avatar.className='avatar'+(online?' online':'');
  const fallback=el('span','PS5');fallback.className='psAvatar';avatar.append(fallback);
  if(snapshot?.avatarUrl){const picture=img(snapshot.avatarUrl,'','PlayStation profile picture');picture.onerror=()=>picture.replaceWith(fallback);avatar.replaceChildren(picture)}
  const data=el('div');data.className='profileData';data.append(el('h2',snapshot?.onlineId||'Bigaz5523'));
  const meta=el('p','🏆 '+(snapshot?.trophyLevel??'—')+'  •  '),presence=el('span',fresh?(online?'Online':snapshot.accountState==='offline'?'Offline':'Unavailable'):snapshot?'Status stale':'Not connected');if(online)presence.className='online';meta.append(presence);data.append(meta);profile.append(avatar,data);
  const power=button('⏻',()=>{},profile,true);power.className='power';power.setAttribute('aria-label','PS5 wake not connected');power.title='Remote PS5 wake is not connected';content.append(profile);
  const activity=playStationActivity(snapshot),game=activity?.game;
  const featured=button('',()=>{page='Recently Played';selected=game||null;render()},content);featured.className='featured gameBanner';
  if(game?.coverUrl)featured.append(img(game.coverUrl,'bannerImage'));
  const shade=el('span');shade.className='bannerShade';const name=el('strong',game?.name||'PlayStation 5');name.className='bannerGameTitle';const kicker=el('span',activity?.mode==='current'?'NOW PLAYING':game?'LAST PLAYED':'GAME ACTIVITY');kicker.className='heroKicker';const caption=el('span',snapshot?'PSN activity · Checked '+new Date(snapshot.observedAt).toLocaleString():'Current or last-played game appears after connection');caption.className='heroCaption';featured.append(shade,name,kicker,caption);
  const libraries=el('div');libraries.className='libraries';content.append(libraries);
  for(const [index,label] of ['Installed Games','Owned Games','PlayStation Plus'].entries()){
   const b=button('',()=>showLibrary(label),libraries);b.setAttribute('aria-label',label);const tile=el('span');tile.className='sprite psLibraryTile';tile.style.backgroundPosition=(index*50)+'% center';b.append(tile,el('span',label));
  }
  const storage=el('div');storage.className='storage';const label=el('div');label.className='storageLabel';label.append(el('strong',snapshot?.storage?'Installed titles':'Console storage'),el('span',snapshot?.storage?(snapshot.storage.bytes/1e9).toFixed(1)+' GB':'Unavailable'));const track=el('div');track.className='storageTrack';track.setAttribute('role','img');track.setAttribute('aria-label','Storage data unavailable');storage.append(label,track);if(snapshot?.storage){track.setAttribute('aria-label','Installed-title sizes only; total capacity unavailable');storage.append(el('p','Reported title sizes · Total capacity and free space unavailable'+(snapshot.storage.stale?' · Saved data':'')))}content.append(storage);
  const tools=el('div');tools.className='connectionTools';content.append(tools);button('Refresh PlayStation',refresh,tools,readOnlyReview||!subscribe);button('Recently Played',()=>showLibrary('Recently Played'),tools);
  const consoleState=fresh?snapshot.consoleState==='on'?'On':snapshot.consoleState==='rest'?'Rest mode':'Unknown':'Unavailable';
  const state=el('p',(snapshot?.consoleName||'PS5-095')+' · '+consoleState);state.className='statusLine';content.append(state);
  const live=el('p',readOnlyReview?'Design review · Account values are not connected.':status);live.className='statusLine';live.setAttribute('role','status');live.setAttribute('aria-live','polite');content.append(live);
 }
 if(!readOnlyReview)import('./firebase.js').then(({db,auth,ref,onValue,onAuthStateChanged})=>{
  onAuthStateChanged(auth,user=>{
   accountGeneration++;plusView='all';plusNotice='';plusSort='az';ownerUid=user&&!user.isAnonymous?user.uid:'';const generation=accountGeneration;unsubscribe();snapshot=null;page='home';selected=null;subscribe=null;
   if(!user||user.isAnonymous){status='Sign in to your controller to load PlayStation.';repaint();return}
   subscribe=()=>{unsubscribe=onValue(ref(db,'hardwareDevices/'+user.uid+'/receipts/'+PLAYSTATION_RECEIPT_ID),value=>{
    if(generation!==accountGeneration)return;
    const receipt=value.val();
    if(receipt?.id===PLAYSTATION_RECEIPT_ID&&receipt.status==='accepted'&&receipt.snapshot?.version===1){snapshot=receipt.snapshot;status='Automatic updates every minute. Refresh reconnects to the latest saved status.'}
    else if(receipt?.status==='unavailable'){snapshot=null;status='PlayStation refresh unavailable. Check the local snapshot connection.'}
    else{snapshot=null;status='PlayStation companion update is not installed yet.'}
    repaint();
   },()=>{if(generation===accountGeneration){snapshot=null;status='PlayStation status could not be read.';repaint()}})};
   subscribe();repaint();
  });
 }).catch(()=>{status='PlayStation account connection could not load.';repaint()});
 // Expire online/current labels even if publication stops while the page is open.
 if(!readOnlyReview)setInterval(repaint,30000);
 return {render,home(){page='home';selected=null}};
}
