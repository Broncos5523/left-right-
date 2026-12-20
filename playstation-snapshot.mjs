// Public display fields only. Raw PSN responses and credentials stay on the host.
export const PLAYSTATION_RECEIPT_ID='playstation-snapshot-v1';
export const PLAYSTATION_FRESH_MS=120000;
const text=(v,max=160)=>typeof v==='string'?v.slice(0,max):null;
function integer(v){if(typeof v==='string'&&/^\d{1,8}$/.test(v))v=Number(v);return Number.isSafeInteger(v)&&v>=0?v:null}
export function imageUrl(v){try{const u=new URL(v);if(u.protocol==='http:'&&u.hostname==='static-resource.np.community.playstation.net')u.protocol='https:';return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048?u.href:null}catch{return null}}
function game(v){
 if(!v||typeof v!=='object')return null;
 const name=text(v.name||v.titleName),id=text(v.titleId||v.npTitleId,100);
 if(!name||!id)return null;
 const tr=v.trophies,e=integer(tr?.earned),total=integer(tr?.total),pr=integer(tr?.progress);
 const trophies=e!==null&&total>0&&e<=total?{earned:e,total,progress:pr!==null&&pr<=100?pr:null}:null;
 const at=Number.isSafeInteger(v.lastPlayedAt)?v.lastPlayedAt:Date.parse(v.lastPlayedDateTime);
 return {id,name,coverUrl:imageUrl(v.image?.url||v.npTitleIconUrl||v.conceptIconUrl),platform:text(v.launchPlatform||v.platform||v.format,30),lastPlayedAt:Number.isFinite(at)?at:null,playSeconds:integer(v.playSeconds),trophies,conceptId:typeof v.conceptId==='number'?integer(v.conceptId):text(v.conceptId,80),type:text(v.type||v.category,30)};
}
export function normalizePlayStationSnapshot(raw,now=Date.now()){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid PlayStation snapshot');
 const observedAt=integer(raw.observedAt);
 if(!observedAt||observedAt>now+5000)throw Error('Invalid PlayStation observation time');
 const p=raw.profile||{},t=raw.trophies||{},presence=raw.presence?.basicPresence||{},consoleInfo=raw.console||{};
 const recentSource=raw.recent?.data?.gameLibraryTitlesRetrieve?.games;
 const recentGames=(Array.isArray(recentSource)?recentSource:[]).slice(0,100).map(game).filter(Boolean).sort((a,b)=>(b.lastPlayedAt||0)-(a.lastPlayedAt||0));
 const reportedState=presence.onlineStatus||presence.primaryPlatformInfo?.onlineStatus;
 const accountState=['online','offline'].includes(reportedState)?reportedState:'unknown';
 const primary=String(presence.primaryPlatformInfo?.platform||presence.platform||'').toLowerCase();
 const currentSource=accountState==='online'&&primary==='ps5'&&Array.isArray(presence.gameTitleInfoList)?presence.gameTitleInfoList.find(v=>String(v.launchPlatform||primary).toLowerCase()==='ps5'):null;
 let currentGame=game(currentSource);
 if(currentGame&&!currentGame.coverUrl)currentGame={...currentGame,coverUrl:recentGames.find(v=>v.id===currentGame.id)?.coverUrl||null};
 return {version:1,observedAt,onlineId:text(p.onlineId,64),avatarUrl:imageUrl(p.avatarUrl),trophyLevel:integer(t.trophyLevel),accountState,consoleName:text(consoleInfo.name,64),consoleState:consoleInfo.reachable===true&&['on','rest'].includes(consoleInfo.power)?consoleInfo.power:'unknown',currentGame,recentGames,...normalizePlayStationLibraries(raw.extended,now)};
}
export function playStationIsFresh(snapshot,now=Date.now()){
 return Number.isSafeInteger(snapshot?.observedAt)&&snapshot.observedAt<=now+5000&&now-snapshot.observedAt<PLAYSTATION_FRESH_MS;
}
export function playStationActivity(snapshot,now=Date.now()){
 if(!snapshot)return null;
 if(playStationIsFresh(snapshot,now)&&snapshot.currentGame)return {mode:'current',game:snapshot.currentGame};
 // Last-played labels are grounded in actual game observations, never a launch command.
 const candidates=[...(snapshot.recentGames||[])];
 if(snapshot.currentGame)candidates.push({...snapshot.currentGame,lastPlayedAt:snapshot.observedAt});
 const previous=candidates.sort((a,b)=>(b.lastPlayedAt||0)-(a.lastPlayedAt||0))[0];
 return previous?{mode:'last',game:previous}:null;
}

// Only explicitly returned library/installation evidence is accepted here.
export function normalizePlayStationLibraries(raw,now=Date.now()){
 const output={storage:null};
 for(const key of ['owned','plus','installed','played']){
  const v=raw?.[key];
  if(!v||!['ready','partial','stale','unavailable'].includes(v.status))continue;
  const observedAt=integer(v.observedAt),valid=observedAt&&observedAt<=now+5000;
  const games=valid&&Array.isArray(v.games)?v.games.slice(0,1200).map(value=>{
   const normalized=game(value);if(!normalized)return null;
   return {...normalized,sizeBytes:integer(value.sizeBytes)};
  }).filter(Boolean):[];
  output[key]={status:valid?v.status:'unavailable',observedAt:valid?observedAt:null,games};
 }
 // Installed-title sizes are NOT console used capacity (system/other data excluded).
 const installed=output.installed;
 if(installed&&['ready','stale'].includes(installed.status)&&installed.games.length&&installed.games.every(v=>v.sizeBytes!==null)){
  const bytes=installed.games.reduce((sum,v)=>sum+v.sizeBytes,0);
  if(Number.isSafeInteger(bytes))output.storage={kind:'installedTitles',bytes,observedAt:installed.observedAt,stale:installed.status==='stale'};
 }
 return output;
}
