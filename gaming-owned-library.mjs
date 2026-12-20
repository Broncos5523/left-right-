// Keep acquisition evidence separate from installation and play observations.
const excludedTypes=new Set(['addon','add-on','dlc','demo','trial','beta','app','application','bundle','consumable','durable']);
const nameKey=s=>String(s||'').replace(/[®™]/g,'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function generation(game){
 const p=String(game?.platform||game?.category||'').toLowerCase();
 if(/ps5/.test(p))return 'PS5';if(/ps4/.test(p))return 'PS4';
 if(/series/.test(p))return 'Xbox Series';if(/xbox[ _-]*one|xboxone/.test(p))return 'Xbox One';
 if(/360/.test(p))return 'Xbox 360';return game?.platform||'Unknown';
}
export function isFullGame(game){
 if(!game||typeof game.name!=='string'||!game.name.trim())return false;
 return !excludedTypes.has(String(game.productType||game.type||game.category||'').trim().toLowerCase())&&!/\b(?:demo|beta|trial|add[ -]on|dlc)\b/i.test(game.name);
}
export function mergeOwnedLibrary({purchased=[],played=[],confirmed=[],excluded=[],assumePlayedOwned=false}={}){
 const out=new Map(),blocked=new Set(excluded), aliases=new Map();
 const add=(game,source)=>{
  if(!isFullGame(game))return;
  const id=game.id||game.titleId, p=generation(game);
  if(typeof id!=='string'||!id||blocked.has(id)||blocked.has(id+'|'+p)||blocked.has('name:'+nameKey(game.name)+'|'+p))return;
  const signature=nameKey(game.name)+'|'+p;
  const sameEdition=(/^(CUSA|PPSA)\d{5}(?:_00)?$/i.test(id)?id.toUpperCase().replace(/_00$/,''):id)+'|'+p;
  const known=aliases.get(signature);
  // Only manual records may be matched to provider rows by exact title and generation.
  const key=out.has(sameEdition)?sameEdition:known&&(source==='confirmed'||out.get(known)?.id?.startsWith('manual:'))?known:sameEdition;
  const prior=out.get(key);
  out.set(key,prior?{...game,...prior,id:prior.id.startsWith('manual:')&&!id.startsWith('manual:')?id:prior.id,
    coverUrl:prior.coverUrl||game.coverUrl||null,conceptId:prior.conceptId??game.conceptId??null,lastPlayedAt:prior.lastPlayedAt??game.lastPlayedAt??null,
    playSeconds:prior.playSeconds??game.playSeconds??null,trophies:prior.trophies??game.trophies??null,
    sources:[...new Set([...prior.sources,source])]}:{...game,id,sources:[source]});
  if(!known||source!=='confirmed')aliases.set(signature,key);
 };
 for(const game of purchased)add(game,'purchase');
 for(const game of confirmed)add(game,'confirmed');
 if(assumePlayedOwned)for(const game of played)add(game,'played-assumed');
 return [...out.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
export const exclusionKey=game=>'name:'+nameKey(game.name)+'|'+generation(game);
export function browseGames(games,{query='',platform='',sort='az'}={}){
 const q=nameKey(query);
 return games.filter(g=>isFullGame(g)&&(!platform||generation(g)===platform||g.platforms?.includes?.(platform))&&(!q||nameKey(g.name).includes(q))).sort((a,b)=>{
  const title=a.name.localeCompare(b.name);
  if(sort==='za')return -title;
  if(sort==='recent')return (b.lastPlayedAt||0)-(a.lastPlayedAt||0)||title;
  if(sort==='playtime')return (b.playSeconds??-1)-(a.playSeconds??-1)||title;
  return title;
 });
}
export function groupGameEditions(games,{preferExact=false}={}){
 const out=new Map();
 for(const g of games){
  const k=g.crossGenSetId?'xbox-set:'+g.crossGenSetId:g.conceptId?'concept:'+g.conceptId:preferExact?'id:'+g.id:'name:'+nameKey(g.name);
  if(!out.has(k))out.set(k,[]);
  out.get(k).push(g);
 }
 return [...out.values()].map(editions=>({name:editions[0].name,coverUrl:editions.find(g=>g.coverUrl)?.coverUrl||null,editions}));
}
export function ownedPreferences(storage,key){
 const empty={confirmed:[],excluded:[]};
 if(!key)return {load:()=>empty,save:()=>false};
 return {
  load(){try{const v=JSON.parse(storage.getItem(key));return {confirmed:Array.isArray(v?.confirmed)?v.confirmed.filter(isFullGame).slice(0,1000):[],excluded:Array.isArray(v?.excluded)?v.excluded.filter(id=>typeof id==='string').slice(0,1000):[]}}catch{return empty}},
  save(value){try{storage.setItem(key,JSON.stringify(value));return true}catch{return false}}
 };
}
export function addPhysicalGame(prefs,name,platform){
 name=String(name||'').trim().slice(0,160);
 const game={id:'manual:'+nameKey(name),name,platform};
 if(!isFullGame(game)||!nameKey(name)||!platform)return prefs;
 const key=exclusionKey(game);
 return {confirmed:[...prefs.confirmed.filter(g=>exclusionKey(g)!==key),game],excluded:prefs.excluded.filter(k=>k!==key)};
}
export function renderOwnedTools({parent,el,button,prefs,platforms,onChange}){
 const details=el('details');details.className='gameInformation';
 details.append(el('summary','Manage physical games and exclusions'));
 const name=el('input');name.placeholder='Game title';name.setAttribute('aria-label','Physical game title');
 const platform=el('select');platform.setAttribute('aria-label','Console generation');
 for(const p of platforms){const option=el('option',p);option.value=p;platform.append(option)}
 const row=el('div');row.className='searchRow';row.append(name,platform);
 button('Add physical game',()=>{const current=prefs.load(),next=addPhysicalGame(current,name.value,platform.value);if(next!==current&&prefs.save(next))onChange()},row);
 details.append(row,el('p','These choices apply to this signed-in profile on this browser.'));
 const exclusions=prefs.load().excluded;
 if(exclusions.length)button('Restore excluded titles',()=>{const current=prefs.load();if(prefs.save({...current,excluded:[]}))onChange()},details);
 parent.append(details);
}
