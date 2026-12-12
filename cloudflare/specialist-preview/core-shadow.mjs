// Read-only ESPN Core candidate adapter. Does not drive production takeovers.
const ROOT='https://sports.core.api.espn.com/v2/sports/';
const SPORTS={nba:'basketball/leagues/nba',nfl:'football/leagues/nfl'};
const idOf=x=>String(x??'');
export function corePath(league,event){
 if(!Object.hasOwn(SPORTS,league)||!/^\d{5,15}$/.test(idOf(event)))throw Error('Invalid Core game');
 return ROOT+SPORTS[league]+'/events/'+event+'/competitions/'+event+'/plays';
}
export function playRef(value,root,event){
 try{
  const u=new URL(String(value).replace(/^http:/,'https:')),base=new URL(root);
  const id=u.pathname.slice(base.pathname.length+1);
  if(u.origin!==base.origin||u.username||u.password||!u.pathname.startsWith(base.pathname+'/')||!/^\d+$/.test(id)||!id.startsWith(event))return null;
  return u.href;
 }catch{return null}
}
export function candidate(league,event,play){
 const id=idOf(play?.id);
 if(!/^\d+$/.test(id)||!id.startsWith(event))return null;
 const text=String(play.text||play.type?.text||'');
 let kind='';
 if(league==='nba'){
  if(/enters the game for/i.test(text))kind='substitution';
  else if(play.scoringPlay===true&&[2,3].includes(Number(play.scoreValue))&&!/free throw/i.test(text))kind='basket';
 }else if(league==='nfl'){
  if(play.scoringPlay===true&&Number(play.scoreValue)>0)kind='score';
  else if(/interception|fumble recovery/i.test(String(play.type?.text||'')))kind='turnover-candidate';
 }
 if(!kind)return null;
 return {id,kind,play,providerAt:Number.isFinite(Date.parse(play.wallclock))?Date.parse(play.wallclock):null};
}
export async function sampleCore(league,event,read,{limit=8}={}){
 event=idOf(event);const root=corePath(league,event);
 const cap=Math.max(1,Math.min(12,Math.trunc(Number(limit)||8)));
 let list=await read(root+'?limit=1000');
 const pages=Number(list?.pageCount);
 if(Number.isSafeInteger(pages)&&pages>1&&pages<=100)list=await read(root+'?limit=1000&page='+pages);
 if(!Array.isArray(list?.items))throw Error('Invalid Core list');
 const tail=list.items.slice(-cap);
 const resolved=await Promise.all(tail.map(async item=>{
  if(item?.id)return item;
  const ref=playRef(item?.$ref,root,event);
  if(!ref)return null;
  const p=await read(ref);
  if(idOf(p?.id)!==new URL(ref).pathname.split('/').at(-1))throw Error('Core reference identity mismatch');
  return p;
 }));
 const plays=resolved.filter(p=>p&&/^\d+$/.test(idOf(p.id))&&idOf(p.id).startsWith(event));
 if(!plays.length)throw Error('No verified Core plays');
 return {league,event,plays,candidates:plays.map(p=>candidate(league,event,p)).filter(Boolean)};
}
// First observation and recovery are always baselines. No events are eligible
// for a celebration until the separate score/possession confirmation gate exists.
export class ShadowLedger {
 constructor(){this.game='';this.seen=new Set();this.ready=false}
 observe(sample,observedAt=Date.now()){
  const game=sample.league+':'+sample.event;
  if(this.game!==game){this.game=game;this.seen.clear();this.ready=false}
  const baseline=!this.ready, fresh=[];
  for(const c of sample.candidates){
   if(!this.seen.has(c.id)&&!baseline)fresh.push({...c,observedAt,verifiedForDisplay:false});
   this.seen.add(c.id);
  }
  this.ready=true;
  while(this.seen.size>2048)this.seen.delete(this.seen.values().next().value);
  return {game,baseline,fresh};
 }
 outage(){this.ready=false}
}
