// Read-only game model for the non-NHL virtual playing surface review.
export const leagues=Object.freeze({NFL:['football','nfl','field'],CFB:['football','college-football','field'],NBA:['basketball','nba','court'],WNBA:['basketball','wnba','court'],CBB:['basketball','mens-college-basketball','court'],MLB:['baseball','mlb','diamond']});
export const normalizeLeague=v=>({NCAAF:'CFB',NCAAB:'CBB',NCAAM:'CBB'})[String(v||'').toUpperCase()]||String(v||'').toUpperCase();
const list=v=>Array.isArray(v)?v:[];
const txt=v=>typeof v==='string'?v.trim():'';
const count=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max?v:null;
const logo=t=>[t.logo,...list(t.logos).map(x=>x.href)].find(v=>typeof v==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(v))||'';
export function model(data,league,id){
 league=normalizeLeague(league);
 if(!leagues[league]||String(data?.header?.id)!==String(id))throw Error('Unexpected game');
 const c=data.header.competitions?.[0],teams=['away','home'].map(side=>list(c?.competitors).find(t=>t.homeAway===side));
 if(teams.some(t=>!t?.team?.id))throw Error('Missing teams');
 const team=t=>({id:String(t.team.id),name:txt(t.team.displayName),abbr:txt(t.team.abbreviation),logo:logo(t.team),score:t.score==null?'—':String(t.score)});
 const status=c.status||data.header.status||{},phase=status.type?.state||'unknown',live=phase==='in';
 const plays=list(data.plays).filter(p=>txt(p.text));
 const latest=plays.at(-1);
 const situation=c.situation||data.situation||{};
 const result={league,surface:leagues[league][2],id:String(id),teams:teams.map(team),phase,clock:txt(status.type?.shortDetail)||txt(status.displayClock)||'—',venue:txt(data.gameInfo?.venue?.fullName||c.venue?.fullName),latest:live||phase==='post'?txt(latest?.text)||'Waiting for reported plays':'Scheduled matchup',recent:live||phase==='post'?plays.slice(-3,-1).reverse().map(p=>txt(p.text)):[],detail:'',baseState:null,counts:null,position:null};
 if(result.surface==='field'&&live){
  result.detail=txt(situation.downDistanceText||situation.shortDownDistanceText)||'Down and distance unavailable';
  // Only reported team-relative yard line text; no invented physical orientation.
  result.position=txt(situation.possessionText||situation.yardLineText)||null;
 }
 if(result.surface==='court'&&live)result.detail='Play-by-play · no verified shot coordinates';
 if(result.surface==='diamond'&&live){
  const keys=['onFirst','onSecond','onThird'];
  if(keys.every(k=>typeof situation[k]==='boolean'))result.baseState=keys.map(k=>situation[k]);
  result.counts={balls:count(situation.balls,4),strikes:count(situation.strikes,3),outs:count(situation.outs,3)};
  result.detail='Reported base occupancy only';
 }
 return result;
}
export function assignment(v){const league=normalizeLeague(v?.league),id=String(v?.eventId||'');return v?.type==='analytics'&&leagues[league]&&/^\d{5,15}$/.test(id)?{league,id}:null}
