import {PLAYSTATION_RECEIPT_ID,playStationActivity,playStationIsFresh} from './playstation-snapshot.mjs';
// Shared Xbox panel geometry and helpers; all PlayStation state stays separate.
export function createPlayStationDashboard({panel,el,button,art,readOnlyReview,isVisible}){
 let snapshot=null,status='Connect the existing companion to load PlayStation.',page='home',selected=null,accountGeneration=0,sideReady=false,busy=false,unsubscribe=()=>{},subscribe=null;
 const img=(src,cls,alt='')=>{const node=el('img');node.src=src;node.className=cls;node.alt=alt;node.onerror=()=>node.remove();return node};
 const repaint=()=>{if(isVisible())render()};
 function showLibrary(label){page=label;selected=null;render();window.scrollTo(0,0)}
 function refresh(){
  if(!subscribe)return;
  unsubscribe();status='Reconnecting to PlayStation status…';subscribe();repaint();
 }
 async function control(key,scene=false){
  if(busy||!sideReady||readOnlyReview)return;const generation=accountGeneration;busy=true;repaint();
  try{
   const client=await import(scene?'./hardware-scene-client.mjs?v=side-tv-1':'./hardware-device-client.mjs?v=side-tv-1');
   const id=scene?await client.request('playstation-5'):await client.request('side-65',key);
   const receipt=await client.waitForReceipt(id,45000);if(generation!==accountGeneration)return;
   if(!['accepted','partial'].includes(receipt.status))throw Error(receipt.message||'Side TV request failed');
   status=receipt.message||(receipt.verified?'Side TV verified · '+(receipt.input||receipt.power||'Status checked'):'Check the side TV.');
  }catch(error){if(generation===accountGeneration)status=error.message||'Side TV control unavailable.'}
  finally{if(generation===accountGeneration){busy=false;repaint()}}
 }
 function render(){
  panel.querySelector('[data-ps-content]')?.remove();
  const content=el('div');content.dataset.psContent='';panel.append(content);
  if(page!=='home'){
   const title=el('div');title.className='pageTitle';button('‹',()=>{if(selected)selected=null;else page='home';render()},title).setAttribute('aria-label','Back');title.append(el('h2',selected?.name||page));content.append(title);
   if(selected){
    const hero=el('div');hero.className='detailHero';if(selected.coverUrl)hero.append(img(selected.coverUrl,'detailBackdrop'));
    const identity=el('div');identity.className='detailIdentity';identity.append(el('h2',selected.name));hero.append(identity);content.append(hero);
    if(selected.lastPlayedAt)content.append(el('p','Last played · '+new Date(selected.lastPlayedAt).toLocaleString()));
    content.append(el('p','Start this game on your PS5. Remote game launching is not connected.'));return;
   }
   if(page==='Recently Played'){
    const games=snapshot?.recentGames||[];const grid=el('div');grid.className='covers';content.append(grid);
    for(const game of games){const b=button('',()=>{selected=game;render()},grid);b.className='cover';b.setAttribute('aria-label',game.name);const fallback=el('div',game.name);fallback.className='no-art';b.append(fallback);if(game.coverUrl){const cover=img(game.coverUrl,'',game.name);cover.onerror=()=>cover.replaceWith(fallback);fallback.replaceWith(cover)}}
    if(!games.length)content.append(el('p','No recent games were returned by the connected snapshot.'));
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
  const storage=el('div');storage.className='storage';const label=el('div');label.className='storageLabel';label.append(el('strong','Console storage'),el('span','Unavailable'));const track=el('div');track.className='storageTrack';track.setAttribute('role','img');track.setAttribute('aria-label','Storage data unavailable');storage.append(label,track);content.append(storage);
  const tools=el('div');tools.className='connectionTools';content.append(tools);button('Refresh PlayStation',refresh,tools,readOnlyReview||!subscribe);button('Recently Played',()=>showLibrary('Recently Played'),tools);
  const consoleState=fresh?snapshot.consoleState==='on'?'On':snapshot.consoleState==='rest'?'Rest mode':'Unknown':'Unavailable';
  const state=el('p',(snapshot?.consoleName||'PS5-095')+' · '+consoleState);state.className='statusLine';content.append(state);
  const sceneTools=el('div');sceneTools.className='connectionTools';content.append(sceneTools);button('PlayStation 5 scene',()=>control(null,true),sceneTools,readOnlyReview||busy||!sideReady);
  const tvTools=el('div');tvTools.className='connectionTools psTVTools';content.append(tvTools);
  for(const [label,key] of [['TV On','PowerOn'],['TV Off','PowerOff'],['Roku · HDMI 1','InputHdmi1'],['PS5 · HDMI 2','InputHdmi2']])button(label,()=>control(key),tvTools,readOnlyReview||busy||!sideReady);
  content.append(el('p',sideReady?'PS5 scene controls only the side TV. Wake PS5 with its controller.':'Side TV controls need the companion update.'));
  const live=el('p',busy?'Sending side TV command…':readOnlyReview?'Design review · Account values are not connected.':status);live.className='statusLine';live.setAttribute('role','status');live.setAttribute('aria-live','polite');content.append(live);
 }
 if(!readOnlyReview)import('./firebase.js').then(({db,auth,ref,onValue,onAuthStateChanged})=>{
  onAuthStateChanged(auth,user=>{
   accountGeneration++;const generation=accountGeneration;unsubscribe();snapshot=null;sideReady=false;busy=false;page='home';selected=null;subscribe=null;
   if(!user||user.isAnonymous){status='Sign in to your controller to load PlayStation.';repaint();return}
   subscribe=()=>{const offSnapshot=onValue(ref(db,'hardwareDevices/'+user.uid+'/receipts/'+PLAYSTATION_RECEIPT_ID),value=>{
    if(generation!==accountGeneration)return;
    const receipt=value.val();
    if(receipt?.id===PLAYSTATION_RECEIPT_ID&&receipt.status==='accepted'&&receipt.snapshot?.version===1){snapshot=receipt.snapshot;status='Automatic updates every minute. Refresh reconnects to the latest saved status.'}
    else if(receipt?.status==='unavailable'){snapshot=null;status='PlayStation refresh unavailable. Check the local snapshot connection.'}
    else{snapshot=null;status='PlayStation companion update is not installed yet.'}
    repaint();
   },()=>{if(generation===accountGeneration){snapshot=null;status='PlayStation status could not be read.';repaint()}});
   const offHeartbeat=onValue(ref(db,'hardwareDevices/'+user.uid+'/heartbeat'),value=>{if(generation===accountGeneration){const v=value.val();sideReady=v?.sideTV===true&&Number.isFinite(v.at)&&Date.now()-v.at<20000;repaint()}},()=>{if(generation===accountGeneration){sideReady=false;repaint()}});
   unsubscribe=()=>{offSnapshot();offHeartbeat()};};
   subscribe();repaint();
  });
 }).catch(()=>{status='PlayStation account connection could not load.';repaint()});
 // Expire online/current labels even if publication stops while the page is open.
 if(!readOnlyReview)setInterval(repaint,30000);
 return {render,home(){page='home';selected=null}};
}
