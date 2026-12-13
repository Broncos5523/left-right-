// Public NBA CDN score comparison; observation only, never live FX.
import {ScoreboardLatencyShadow} from './scoreboard-latency-shadow.mjs';
const ESPN='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const NBA='https://cdn.nba.com/static/json/liveData/';
const norm=x=>({NY:'NYK',NO:'NOP',GS:'GSW',SA:'SAS',UTAH:'UTA',WSH:'WAS',BKN:'BKN',BRK:'BKN',PHO:'PHX'}[String(x||'').toUpperCase()]||String(x||'').toUpperCase());
const validId=x=>/^\d{10}$/.test(String(x));
function expected(s,event){
 const c=s?.header?.competitions?.[0],teams=c?.competitors||[],start=Date.parse(c?.date);
 const away=teams.find(t=>t.homeAway==='away')?.team,home=teams.find(t=>t.homeAway==='home')?.team;
 if(String(s?.header?.id)!==event||String(c?.id)!==event||teams.length!==2||!Number.isFinite(start)||!away?.id||!home?.id||String(away.id)===String(home.id)||!norm(away.abbreviation)||!norm(home.abbreviation)||norm(away.abbreviation)===norm(home.abbreviation))throw Error('Invalid ESPN identity');
 return {start,away,home};
}
export class NbaScoreShadow{
 constructor({read,clock=()=>Date.now()}){this.read=read;this.event=null;this.e=null;this.game=null;this.shadow=new ScoreboardLatencyShadow({clock,read:url=>this.adapter(url)})}
 async adapter(url){
  if(url.startsWith(ESPN+'summary?event=')){
   const s=await this.read(url),e=expected(s,this.event);
   if(this.e&&(this.e.start!==e.start||String(this.e.away.id)!==String(e.away.id)||String(this.e.home.id)!==String(e.home.id)))throw Error('ESPN identity changed');
   this.e=e;return s;
  }
  if(!url.startsWith(ESPN+'scoreboard?')||!this.e)throw Error('Unexpected request');
  if(!this.game){
   const d=await this.read(NBA+'scoreboard/todaysScoreboard_00.json');
   const games=(d?.scoreboard?.games||[]).filter(g=>validId(g.gameId)&&norm(g.awayTeam?.teamTricode)===norm(this.e.away.abbreviation)&&norm(g.homeTeam?.teamTricode)===norm(this.e.home.abbreviation)&&Math.abs(Date.parse(g.gameTimeUTC)-this.e.start)<=7200000);
   if(games.length!==1)throw Error('NBA CDN live matchup missing or ambiguous');
   this.game=games[0];
  }
  const id=String(this.game.gameId),d=await this.read(NBA+'boxscore/boxscore_'+id+'.json'),g=d?.game;
  const state={1:'pre',2:'in',3:'post'}[g?.gameStatus];
  if(String(g?.gameId)!==id||!state)throw Error('NBA CDN game identity invalid');
  const competitors=['away','home'].map(side=>{
   const t=g[side+'Team'],m=this.game[side+'Team'];
   if(!/^\d+$/.test(String(t?.teamId||''))||String(t.teamId)!==String(m?.teamId)||norm(t.teamTricode)!==norm(this.e[side].abbreviation)||!Number.isSafeInteger(t.score)||t.score<0)throw Error('NBA CDN team or score invalid');
   return {team:{id:String(this.e[side].id)},score:String(t.score)};
  });
  return {events:[{id:this.event,competitions:[{id:this.event,status:{type:{state}},competitors}]}]};
 }
 async get(event){
  if(!/^\d{5,15}$/.test(event)||this.event&&this.event!==event)throw Error('Invalid NBA shadow game');this.event=event;
  const p=await this.shadow.get('nba',event);
  const rename=x=>{const {scoreboardAt,scoreboardLeadMs,...rest}=x;return {...rest,officialAt:scoreboardAt??null,...(Number.isFinite(scoreboardLeadMs)?{officialLeadMs:scoreboardLeadMs}:{})}};
  return {...p,nbaGameId:String(this.game?.gameId||''),source:'nba-official-cdn',matched:p.matched.map(rename),unmatched:p.unmatched.map(rename),fastEvents:false};
 }
}
