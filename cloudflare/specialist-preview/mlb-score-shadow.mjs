// Read-only MLB Stats API adapter. Compare confirmed score states, never invent plays.
import {ScoreboardLatencyShadow} from './scoreboard-latency-shadow.mjs';
const MLB='https://statsapi.mlb.com/api/';
const ESPN='https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/';
const aliases={CHW:'CWS',WSH:'WSH',WAS:'WSH',KC:'KC',KCR:'KC',SD:'SD',SDP:'SD',SF:'SF',SFG:'SF',TB:'TB',TBR:'TB',OAK:'ATH',ATH:'ATH',AZ:'AZ',ARI:'AZ'};
const norm=x=>aliases[String(x??'').toUpperCase()]||String(x??'').toUpperCase();
const day=ms=>new Date(ms).toISOString().slice(0,10);
const valid=n=>/^\d{5,15}$/.test(String(n));
function expected(summary,event){
 const c=summary?.header?.competitions?.[0],teams=c?.competitors||[];
 if(String(summary?.header?.id)!==event||String(c?.id)!==event||teams.length!==2)throw Error('ESPN identity invalid');
 const start=Date.parse(c.date),away=teams.find(t=>t.homeAway==='away')?.team,home=teams.find(t=>t.homeAway==='home')?.team;
 if(!Number.isFinite(start)||!validTeam(away)||!validTeam(home)||String(away.id)===String(home.id)||norm(away.abbreviation)===norm(home.abbreviation))throw Error('ESPN matchup invalid');
 return {start,away,home};
}
function validTeam(t){return /^\d+$/.test(String(t?.id||''))&&/^[A-Z]{2,3}$/.test(norm(t?.abbreviation))}
function match(schedule,e){
 const m=new Map();
 for(const g of (schedule?.dates||[]).flatMap(d=>d.games||[])){
  const a=g.teams?.away?.team,h=g.teams?.home?.team;
  if(valid(g.gamePk)&&validTeam(a)&&validTeam(h)&&norm(a.abbreviation)===norm(e.away.abbreviation)&&norm(h.abbreviation)===norm(e.home.abbreviation)&&Math.abs(Date.parse(g.gameDate)-e.start)<=7200000)m.set(String(g.gamePk),g);
 }
 if(m.size!==1)throw Error('Official MLB matchup missing or ambiguous');
 return [...m.values()][0];
}
export class MlbScoreShadow{
 constructor({read,clock=()=>Date.now()}){
  this.read=read;this.event=null;this.e=null;this.game=null;
  this.shadow=new ScoreboardLatencyShadow({clock,read:url=>this.adapter(url)});
 }
 async adapter(url){
  if(url.startsWith(ESPN+'summary?event=')){
   const s=await this.read(url),e=expected(s,this.event);
   if(this.e&&(this.e.start!==e.start||String(this.e.away.id)!==String(e.away.id)||String(this.e.home.id)!==String(e.home.id)))throw Error('ESPN identity changed');
   this.e=e;return s;
  }
  if(!url.startsWith(ESPN+'scoreboard?')||!this.e)throw Error('Unexpected adapter request');
  if(!this.game){
   const s=await this.read(MLB+'v1/schedule?sportId=1&startDate='+day(this.e.start-86400000)+'&endDate='+day(this.e.start+86400000)+'&hydrate=team');
   this.game=match(s,this.e);
  }
  const id=String(this.game.gamePk);
  const fields='gamePk,gameData,datetime,dateTime,status,abstractGameState,teams,away,home,id,abbreviation,liveData,linescore,runs';
  const d=await this.read(MLB+'v1.1/game/'+id+'/feed/live?fields='+fields);
  const g=d.gameData,score=d.liveData?.linescore?.teams,rawState=g?.status?.abstractGameState;
  if(String(d.gamePk)!==id||!Number.isFinite(Date.parse(g?.datetime?.dateTime))||Math.abs(Date.parse(g.datetime.dateTime)-this.e.start)>7200000||!['Preview','Live','Final'].includes(rawState))throw Error('Official MLB identity invalid');
  const pairs=['away','home'].map(side=>{
   const t=g.teams?.[side],mapped=this.game.teams[side].team,n=score?.[side]?.runs;
   if(String(t?.id)!==String(mapped.id)||norm(t?.abbreviation)!==norm(this.e[side].abbreviation)||!Number.isSafeInteger(n)||n<0)throw Error('Official MLB team or score invalid');
   return {team:{id:String(this.e[side].id)},score:String(n)};
  });
  const state={Preview:'pre',Live:'in',Final:'post'}[rawState];
  return {events:[{id:this.event,competitions:[{id:this.event,status:{type:{state}},competitors:pairs}]}]};
 }
 async get(event){
  if(!valid(event)||this.event&&this.event!==event)throw Error('Invalid MLB shadow game');this.event=event;
  const p=await this.shadow.get('mlb',event);
  const rename=x=>{const {scoreboardAt,scoreboardLeadMs,...rest}=x;return {...rest,officialAt:scoreboardAt??null,...(Number.isFinite(scoreboardLeadMs)?{officialLeadMs:scoreboardLeadMs}:{})}};
  return {...p,mlbGamePk:String(this.game?.gamePk||''),source:'mlb-official',matched:p.matched.map(rename),unmatched:p.unmatched.map(rename),fastEvents:false};
 }
}
