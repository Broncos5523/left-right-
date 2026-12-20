// An approved snapshot is input data, not a Sony crawler or an entitlement feed.
export const PS_PLUS_FINDER='https://www.playstation.com/en-us/ps-plus/games/';
export const PS_PLUS_TIERS=['Essential','Extra','Premium'];
export const PS_PLUS_MAX_BYTES=2_000_000;
const platforms=new Set(['PS4','PS5','PS3','PS2','PS1','PSP']);
const coverageOptions=new Set(['complete','partial','not-included']);
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
function publicUrl(value){
 try{
  const u=new URL(value);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.href.length<=2048&&
   /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)&&!u.hostname.endsWith('.local')?u.href:null;
 }catch{return null}
}
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)?Date.parse(v):NaN;
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_:-]{1,110}$/.test(v)?v:null;
export function parsePlayStationPlusCatalog(raw,{now=Date.now()}={}){
 const asOf=timestamp(raw?.asOf),name=clean(raw?.source?.name,100),url=publicUrl(raw?.source?.url),license=clean(raw?.source?.license,180);
 if(raw?.version!==1||raw.market!=='US'||!Number.isFinite(asOf)||asOf>now+300000||!name||!url||!license||!Array.isArray(raw.games)||raw.games.length>2500)throw Error('Not a supported, dated US PlayStation Plus catalog.');
 const artworkName=clean(raw.source.artwork?.name,100),artworkUrl=publicUrl(raw.source.artwork?.url);
 const artwork=raw.source.artworkAllowed===true&&artworkName&&artworkUrl?{name:artworkName,url:artworkUrl}:null;
 const coverage=Object.fromEntries(PS_PLUS_TIERS.map(t=>[t,raw.coverage?.[t]]));
 if(PS_PLUS_TIERS.some(t=>!coverageOptions.has(coverage[t])))throw Error('Declare coverage separately for Essential, Extra and Premium.');
 const seen=new Set(),games=[];let excluded=0;
 for(const row of raw.games){
  const key=id(row?.id),title=clean(row?.name,180),tier=row?.tier,access=row?.access;
  if(tier==='trial'||['trial','demo','dlc','addon'].includes(row?.kind)){excluded++;continue}
  if(!key||!title||!PS_PLUS_TIERS.includes(tier)||coverage[tier]==='not-included'||row.kind!=='game'||!['download','stream','download-and-stream'].includes(access))throw Error('A catalog row has an invalid title, tier or access type.');
  const platformsFound=Array.isArray(row.platforms)?[...new Set(row.platforms)]:[];
  if(!platformsFound.length||platformsFound.some(p=>!platforms.has(p)))throw Error('A catalog row is missing a verified console generation.');
  const start=row.startsAt==null?null:timestamp(row.startsAt),end=row.endsAt==null?null:timestamp(row.endsAt);
  if(start!==null&&!Number.isFinite(start)||end!==null&&!Number.isFinite(end)||start!==null&&end!==null&&start>=end||tier==='Essential'&&(start===null||end===null))throw Error('An Essential game requires a dated claim window.');
  const coverUrl=raw.source.artworkAllowed===true?publicUrl(row.coverUrl):null;
  const candidate={id:key,name:title,tier,access,platforms:platformsFound,kind:'game',
   startsAt:start===null?null:row.startsAt,endsAt:end===null?null:row.endsAt,...(coverUrl?{coverUrl}:{}),...(id(row.conceptId)?{conceptId:row.conceptId}:{})};
  const identity=tier+'|'+key;
  if(seen.has(identity)){excluded++;continue}
  seen.add(identity);games.push(candidate);
 }
 if(!games.length)throw Error('No full games were found. The existing library was not changed.');
 return {version:1,market:'US',asOf:raw.asOf,source:{name,url,license,artworkAllowed:raw.source.artworkAllowed===true,...(artwork?{artwork}:{})},coverage,games,excluded};
}
export function publicPlayStationPlusGames(catalog,tier,{now=Date.now()}={}){
 if(!catalog||!PS_PLUS_TIERS.includes(tier))return [];
 return catalog.games.filter(g=>g.tier===tier&&(!g.startsAt||Date.parse(g.startsAt)<=now)&&(!g.endsAt||Date.parse(g.endsAt)>now)).map(g=>({...g,catalogOnly:true,platform:g.platforms[0]}));
}
export function playStationPlusSnapshotAge(catalog,now=Date.now()){
 if(!catalog)return 'missing';
 const age=now-Date.parse(catalog.asOf);
 return !Number.isFinite(age)||age>7*86400000?'stale':'dated';
}
export function playStationPlusStorage(storage,scope){
 const key=scope?'mcsb-playstation-plus-catalog-v1:'+scope:null;
 return {
  load(){try{const raw=key&&storage.getItem(key);return raw&&raw.length<=PS_PLUS_MAX_BYTES?parsePlayStationPlusCatalog(JSON.parse(raw)):null}catch{return null}},
  save(catalog){if(!key)return false;try{const value=JSON.stringify(catalog);if(value.length>PS_PLUS_MAX_BYTES)return false; storage.setItem(key,value);return true}catch{return false}},
  remove(){if(!key)return false;try{storage.removeItem(key);return true}catch{return false}}
 };
}
