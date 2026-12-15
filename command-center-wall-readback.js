/* Command Center 2.0 assignment previews: read-only UI, no hardware writes. */
(()=>{
'use strict';
const ROOT='#ccApproved .wall, #tabPanel .wall';
const keys=['topl','topr','main','left','right','analytics','portrait','upcoming','side','left19','right19','right65','corner'];
const portrait=new Set(['left','right','portrait','upcoming','left19','right19']);
const sideKey={left:'left',right:'right',analytics:'analytics',third:'portrait'};
const cableKey={'Top Left':'topl','Top Right':'topr','Center':'main','Side':'side'};
const deviceKey={'left-19':'left19','right-19':'right19','right-65':'right65','apple-tv':'corner'};
const boardIds={live:'live-lookin',upcoming:'upcoming',rotation:'deep-dive','deep-dive':'deep-dive',wrestling:'wrestling','broncos-legends':'broncos-legends','broncos-moments':'broncos-greatest-moments','gta-map':'gta-leonida-map'};
const base='./assets/gamecenter/';
const art={
 'live-lookin':['live-lookin-portrait.png','live-lookin-banner.jpg'],
 upcoming:['upcoming-games-portrait.png','upcoming-games-banner.jpg'],
 'deep-dive':['league-deep-dive-portrait.png','league-deep-dive-banner.jpg'],
 wrestling:['inside-squared-circle-portrait.png','inside-squared-circle-banner.jpg'],
 'broncos-legends':[null,'broncos-legends-banner.png'],
 'broncos-greatest-moments':[null,'broncos-greatest-moments-banner.jpg'],
 'gta-leonida-map':[null,'gta-vi-custom-landscape.webp']
};
const scenes={'first-amendment-audits':'Time to Audit','watch-wwe':'Wrestling','xbox-and-chill':'Xbox & Chill','nba-2k27':'NBA 2K27','play-madden':'Madden 27'};
const state={}, games=new Map(), pendingGames=new Set(), storage='mcsb-native-wall-readback-v1';
function validLogo(u){return typeof u==='string'&&/^https:\/\/(?:a\.espncdn\.com|a\.espn\.com)\/(?:i|combiner)\//i.test(u)?u:''}
function save(){try{localStorage.setItem(storage,JSON.stringify(state))}catch{}}
function remember(key,item){if(!keys.includes(key))return;state[key]=item;save();paint(key)}
function gameFor(a){const id=String(a?.eventId||'');return games.get(id)||(window.ManCaveRealGames?.state?.games||[]).find(g=>String(g.eventId)===id)||null}
function recoverGame(a){const id=String(a?.eventId||'');if(!/^\d{5,15}$/.test(id)||gameFor(a)||pendingGames.has(id))return;const code=String(a?.game||'').split('-')[0]||({NFL:'nfl',NBA:'nba',NHL:'nhl',MLB:'mlb',WNBA:'wnba',NCAAF:'cfb',NCAAB:'cbb'})[a?.league];const path={nfl:'football/nfl',nba:'basketball/nba',nhl:'hockey/nhl',mlb:'baseball/mlb',wnba:'basketball/wnba',cfb:'football/college-football',cbb:'basketball/mens-college-basketball'}[code];if(!path)return;pendingGames.add(id);fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/summary?event='+id).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then(j=>{const c=j.header?.competitions?.[0]?.competitors||[];const team=t=>({name:t?.team?.shortDisplayName||t?.team?.displayName,fullName:t?.team?.displayName,abbr:t?.team?.abbreviation,logo:t?.team?.logo||t?.team?.logos?.[0]?.href});const away=team(c.find(x=>x.homeAway==='away')),home=team(c.find(x=>x.homeAway==='home'));if(!away.fullName||!home.fullName)return;games.set(id,{eventId:id,away,home});for(const k of keys)if(String(state[k]?.assignment?.eventId)===id){state[k].game=games.get(id);paint(k)}save()}).catch(()=>{}).finally(()=>pendingGames.delete(id))}
function text(s,t){const el=document.createElement('span');el.className='ccAssignmentText';el.textContent=t;s.append(el)}
function image(s,path,title,fallback){ const img=document.createElement('img');img.src=path;img.alt=title;img.decoding='async';img.className='ccAssignmentArt';img.onerror=()=>{if(!img.isConnected)return;img.remove();if(fallback)image(s,fallback,title);else text(s,title)};s.append(img)}
function logo(s,t){const el=document.createElement('div');el.className='ccAssignmentTeam';const url=validLogo(t?.logo);if(url){const img=document.createElement('img');img.src=url;img.alt=t.name||t.fullName||'Team';img.onerror=()=>{img.remove();const b=document.createElement('b');b.textContent=t.abbr||t.name||t.fullName;el.append(b)};el.append(img)}else{const b=document.createElement('b');b.textContent=t?.abbr||t?.name||t?.fullName||'Team';el.append(b)}s.append(el)}
function artFor(key,a){
 const p=portrait.has(key);
 if(a.type==='live'||a.type==='live-lookin'||(a.type==='board'&&['live','live-lookin','live-games'].includes(a.board)))return base+'screen-wall-live-games.webp';
 if(a.type==='scene-artwork'&&scenes[a.scene]){
  if(!p&&a.scene==='first-amendment-audits')return './assets/scene-buttons/time-to-audit.jpeg';
  const screen=p?(key==='right'||key==='right19'?'right-wing':'left-wing'):'landscape-32';
  return './'+window.ManCaveSceneCatalog?.asset(a.scene,screen)?.path;
 }
 if(a.type==='gta-gallery'||a.type==='gta6'||(/^gta-/.test(a.type)&&a.type!=='gta-map')){
  if(p){const n=a.view==='static'&&a.photo>=1&&a.photo<=21?Number(a.photo):key==='right'?21:20;return './assets/gta-vi-slideshow/'+String(n).padStart(2,'0')+(n>19?'.webp':'.jpg')}
  return base+'gta-vi-custom-landscape.webp';
 }
 if(a.type==='glance')return base+(p?'glance-zone-portrait.png':'glance-zone-landscape.png');
 const id=boardIds[a.type==='board'?a.board:a.type]||a.board;
 const pair=art[id];return pair?base+(pair[p?0:1]||pair[1]):null;
}
function paint(key){for(const wall of document.querySelectorAll(ROOT)){
 const screen=wall.querySelector('.tv.'+key+' .screen');if(!screen)continue;
 const item=state[key];if(!item)continue;
 screen.classList.add('ccAssignmentPreview');screen.classList.remove('mock');screen.replaceChildren();
 const a=item.assignment,title=item.label||a?.type||'No assignment';screen.title=title+' · assignment preview, not physical playback';
 screen.dataset.assignmentType=a?.type||item.kind||'none';
 if(a?.type==='team'||a?.type==='analytics'||item.kind==='game'){
  const g=item.game||gameFor(a);
  if(a?.type==='team'){const team=g&&[g.away,g.home].find(t=>t?.fullName===a.team||t?.name===a.team);logo(screen,team||{name:a.team});}
  else if(g){logo(screen,g.away);const vs=document.createElement('span');vs.textContent='VS';vs.className='ccAssignmentVs';screen.append(vs);logo(screen,g.home)}
  else if(a?.away&&a?.home){logo(screen,{name:a.away});text(screen,'VS');logo(screen,{name:a.home})}else text(screen,title);
 }else if((a?.type==='app'||item.kind==='network')&&/^xfinity\s*stream$/i.test(title.trim())){image(screen,base+'screen-wall-xfinity-stream.jpeg',title)}
 else if(a){const path=artFor(key,a);if(path&&!path.endsWith('undefined'))image(screen,path,title,path===base+'screen-wall-live-games.webp'?base+(portrait.has(key)?'live-lookin-portrait.png':'live-lookin-banner.jpg'):path.includes('gta-vi-custom-landscape')?base+'gta-vi-banner.svg':/slideshow\/(20|21)\.webp$/.test(path)?'./assets/gta-vi-slideshow/'+(key==='right'?'19':'18')+'.jpg':null);else text(screen,title)}
 else if(item.kind==='network'){const badge=window.ManCaveNetworkLogos?.badge?.({name:title,status:'ready'});if(badge)screen.innerHTML=badge;else text(screen,title)}
 else text(screen,title);
 }}
function paintAll(){keys.forEach(paint)}
function boardUpdate(d){const key=sideKey[d?.side];if(!key)return;const a=d.assignment;const g=a?.eventId?(gameFor(a)||(String(state[key]?.game?.eventId)===String(a.eventId)?state[key].game:null)):null;if(g)games.set(String(a.eventId),g);remember(key,{assignment:a||null,label:d.label||'No assignment',...(g?{game:g}:{})});if(a?.eventId&&!g)recoverGame(a)}
function gameUpdate(d){const g=d?.game;if(!g?.away||!g?.home)return;games.set(String(g.eventId),g);
 for(const c of d.cable||[])if(cableKey[c])remember(cableKey[c],{kind:'game',game:g,label:g.away.name+' vs '+g.home.name});
 for(const key of ['left','right'])if(d.wings?.[key]){const t=d.wings.swap?(key==='left'?g.home:g.away):(key==='left'?g.away:g.home);remember(key,{assignment:{type:'team',team:t.fullName||t.name,eventId:g.eventId},game:g,label:t.fullName||t.name})}
 if(d.analytics)remember('analytics',{assignment:{type:'analytics',eventId:g.eventId,away:g.away.fullName,home:g.home.fullName},game:g,label:g.away.name+' vs '+g.home.name});
}
function appUpdate(d){const key=deviceKey[d?.device];if(!key||!d?.name)return;remember(key,{assignment:{type:/glance/i.test(d.name)?'glance':'app'},label:d.name})}
function sceneUpdate(d){const s=d?.scene;for(const step of d?.steps||[]){if(step.status!=='accepted')continue;if(step.label==='Left 19 GLANCE')appUpdate({device:'left-19',name:'GLANCE'});if(step.label==='Right 19 GLANCE')appUpdate({device:'right-19',name:'GLANCE'});if(step.label==='Right 65')appUpdate({device:'right-65',name:s==='nfl-game-day'?'YouTube':'Xfinity Stream'});if(step.label==='Portrait board')remember('portrait',{assignment:{type:'rotation'},label:'League Deep Dive'});if(step.label==='Xbox Network Game Launch'||step.label==='Xbox Network Power On'){remember('main',{assignment:s==='gta6'?{type:'gta-gallery'}:{type:'scene-artwork',scene:s},label:s==='gta6'?'GTA VI':scenes[s]||'Xbox'});}}}
try{const saved=JSON.parse(localStorage.getItem(storage)||'{}');for(const k of keys)if(saved[k]){state[k]=saved[k];if(saved[k].game?.eventId)games.set(String(saved[k].game.eventId),saved[k].game)}}catch{}
const style=document.createElement('style');style.textContent='.ccAssignmentPreview{display:flex!important;align-items:center;justify-content:center;gap:3%;background:#07121f!important;position:relative;padding:0!important}.ccAssignmentPreview .ccAssignmentArt{display:block;width:100%!important;height:100%!important;object-fit:contain!important}.ccAssignmentTeam{min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;flex:1;height:88%;padding:3%;overflow:hidden}.ccAssignmentTeam img{width:100%;height:100%;object-fit:contain!important}.ccAssignmentTeam b,.ccAssignmentText{font-size:clamp(6px,1.7vw,12px);line-height:1.1;text-align:center;overflow-wrap:anywhere;color:#eff7ff}.ccAssignmentVs{font-size:clamp(6px,1.2vw,10px);color:#d1b069}';document.head.append(style);
window.addEventListener('man-cave-board-update',e=>boardUpdate(e.detail));
window.addEventListener('mancave-game-command-accepted',e=>gameUpdate(e.detail));
window.addEventListener('mancave-network-command-accepted',e=>{for(const c of e.detail?.cable||[])if(cableKey[c])remember(cableKey[c],{kind:'network',label:e.detail.network})});
window.addEventListener('mancave-real-games-change',()=>{for(const k of keys)if(state[k]?.assignment?.eventId)paint(k)});
window.addEventListener('mancave-native-app-accepted',e=>appUpdate(e.detail));
window.addEventListener('mancave-native-scene-receipt',e=>sceneUpdate(e.detail));
window.addEventListener('mancave-native-audit-accepted',()=>remember('main',{kind:'network',label:'YouTube'}));
window.addEventListener('mancave-native-wall-mounted',paintAll);
// Import the existing controller's accepted cable assignments, not its demo graphics.
for(const [name,item] of Object.entries(window.ManCaveWallSync?.read?.().cable||{})){const k=cableKey[name];if(k&&!state[k]){if(item.game)remember(k,{kind:'game',game:item.game,label:item.game.away.name+' vs '+item.game.home.name});else if(item.kind==='network')remember(k,{kind:'network',label:item.network})}}
window.ManCaveNativeWall=Object.freeze({paintAll,read:()=>JSON.parse(JSON.stringify(state))});
paintAll();
})();
