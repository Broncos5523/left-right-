// Read-only independent NHL goal latency probe. No events are authorized for display.
import {identity,matchGame,norm} from './nhl-bundle.mjs';
const NHL='https://api-web.nhle.com/v1/';
const ESPN='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=';
const arr=v=>Array.isArray(v)?v:[];
function seconds(v){const m=String(v??'').match(/^(\d{1,2}):(\d{2})$/);return m&&+m[2]<60?+m[1]*60+ +m[2]:null}
function key(team,period,remaining){return team+':'+period+':'+remaining}
function add(map,id,team,period,remaining){
 if(!id||!team||!Number.isInteger(period)||period<1||remaining===null||remaining>1200)return;
 const k=key(team,period,remaining);if(map.has(k)&&map.get(k)?.id!==String(id)){map.set(k,null);return}
 map.set(k,{id:String(id),team,period,remaining});
}
function espnGoals(d,event,expected){
 const now=identity(d,event);if(now.away!==expected.away||now.home!==expected.home||now.start!==expected.start)throw Error('ESPN identity changed');
 const c=d.header.competitions[0],state=c.status?.type?.state;
 if(!['pre','in','post'].includes(state)||!Array.isArray(d.plays)&&!Array.isArray(d.scoringPlays)&&state!=='pre')throw Error('ESPN invalid plays');
 const teams=new Map(c.competitors.map(x=>[String(x.team.id),norm(x.team.abbreviation)])),plays=new Map(),goals=new Map();
 for(const p of [...arr(d.scoringPlays),...arr(d.plays)])if(p?.id)plays.set(String(p.id),{...plays.get(String(p.id)),...p});
 for(const p of plays.values()){
  const types=[p.type?.text,p.type?.abbreviation,p.type?.type,p.scoringType?.displayName].map(x=>String(x||'').toLowerCase());
  const period=Number(p.period?.number??p.period),pt=String(p.period?.type||p.period?.displayValue||'');
  if(!types.includes('goal')||p.scoringPlay===false||p.shootout||/shoot.?out|no goal|disallowed|overturned|waved off|called back/i.test(pt+' '+String(p.text||''))||period===5&&/shootout/i.test(c.status?.type?.detail||''))continue;
  add(goals,p.id,teams.get(String(p.team?.id)),period,seconds(p.clock?.displayValue));
 }
 return {state,goals};
}
function officialGoals(d,id,expected){
 if(String(d?.id)!==id||norm(d.awayTeam?.abbrev)!==expected.away||norm(d.homeTeam?.abbrev)!==expected.home||Math.abs(Date.parse(d.startTimeUTC)-expected.start)>7200000||!Number.isFinite(Date.parse(d.startTimeUTC))||!Array.isArray(d.plays))throw Error('Official identity mismatch');
 const teams=new Map([[String(d.awayTeam.id),expected.away],[String(d.homeTeam.id),expected.home]]),goals=new Map();
 for(const p of d.plays){
  if(p.typeDescKey!=='goal'||p.periodDescriptor?.periodType==='SO')continue;
  add(goals,p.eventId,teams.get(String(p.details?.eventOwnerTeamId)),Number(p.periodDescriptor?.number),seconds(p.timeRemaining));
 }
 return {state:['LIVE','CRIT'].includes(d.gameState)?'in':['OFF','FINAL'].includes(d.gameState)?'post':'pre',goals};
}
export class NhlGoalShadow{
 constructor({read,clock=()=>Date.now()}){this.read=read;this.clock=clock;this.event=null;this.expected=null;this.id=null;this.until=0;this.inflight=null;this.packet=null;this.reset()}
 reset(){this.baseline=null;this.seen=new Map();this.matched=new Map();this.lastAt=0;this.previous=null;}
 async get(event){
  if(!/^\d{5,15}$/.test(event)||this.event&&this.event!==event)throw Error('Invalid shadow game');
  this.event=event;if(this.inflight)return this.inflight;
  if(this.clock()<this.until){if(this.packet)return this.packet;throw Error('Shadow cooling down')}
  this.inflight=this.poll().finally(()=>{this.inflight=null});return this.inflight;
 }
 async poll(){
  try{
   const timed=async url=>{const data=await this.read(url);return {data,at:this.clock()}};
   let espn,official;
   if(!this.id){
    espn=await timed(ESPN+this.event);this.expected=identity(espn.data,this.event);
    const date=new Date(this.expected.start-86400000).toISOString().slice(0,10);
    this.id=matchGame(await this.read(NHL+'schedule/'+date),this.expected);
    official=await timed(NHL+'gamecenter/'+this.id+'/play-by-play');
   }else [espn,official]=await Promise.all([timed(ESPN+this.event),timed(NHL+'gamecenter/'+this.id+'/play-by-play')]);
   const e=espnGoals(espn.data,this.event,this.expected),n=officialGoals(official.data,this.id,this.expected),now=this.clock();
   const live=e.state==='in'&&n.state==='in';
   const union=new Set([...e.goals.keys(),...n.goals.keys()]);
   // Any disappearance of a previously present goal means a correction or incomplete data.
   const corrected=this.previous&&['espn','official'].some(source=>[...this.previous[source]].some(k=>!(source==='espn'?e.goals:n.goals).has(k)));
   const baseline=!this.baseline||!live||corrected||now-this.lastAt>30000;
   if(baseline){this.reset();this.baseline=live?union:null;}
   else for(const k of union){
    if(this.baseline.has(k)||e.goals.has(k)&&!e.goals.get(k)||n.goals.has(k)&&!n.goals.get(k))continue;
    let item=this.seen.get(k);if(!item){item={firstAt:now};this.seen.set(k,item)}
    if(e.goals.get(k)&&item.espnAt===undefined){item.espnAt=espn.at;item.espn=e.goals.get(k);}
    if(n.goals.get(k)&&item.officialAt===undefined){item.officialAt=official.at;item.official=n.goals.get(k);}
    if(!this.matched.has(k)&&item.espn&&item.official){
     this.matched.set(k,{key:k,team:item.official.team,period:item.official.period,remaining:item.official.remaining,officialId:item.official.id,espnId:item.espn.id,officialAt:item.officialAt,espnAt:item.espnAt,officialLeadMs:item.espnAt-item.officialAt,verifiedForDisplay:false});
    }
   }
   this.previous={espn:new Set(e.goals.keys()),official:new Set(n.goals.keys())};this.lastAt=now;
   this.packet={ok:true,league:'nhl',event:this.event,nhlId:this.id,observedAt:now,state:live?'in':e.state,baseline:!!baseline,matched:[...this.matched.values()].slice(-30),unmatched:[...this.seen.values()].filter(x=>!x.espn||!x.official).map(x=>({officialId:x.official?.id??null,espnId:x.espn?.id??null,officialAt:x.officialAt??null,espnAt:x.espnAt??null,verifiedForDisplay:false})).slice(-30),fastEvents:false};
   this.until=now+(live?4000:60000);return this.packet;
  }catch(e){this.packet=null;this.reset();this.until=this.clock()+(/Upstream HTTP (403|429)/.test(String(e?.message))?300000:30000);throw e}
 }
}
