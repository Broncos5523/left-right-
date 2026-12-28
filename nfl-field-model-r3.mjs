import {periodBreak,periodStats,currentDriveStats,reportedPlayActor} from './nfl-cinematic-data.mjs';
// Read-only game model for the non-NHL virtual playing surface review.
export const leagues=Object.freeze({NFL:['football','nfl','field'],CFB:['football','college-football','field'],NBA:['basketball','nba','court'],WNBA:['basketball','wnba','court'],CBB:['basketball','mens-college-basketball','court'],MLB:['baseball','mlb','diamond']});
export const FOOTBALL_FIELD_REVISION='20261226-field-clean-r3';
export const normalizeLeague=v=>({NCAAF:'CFB',NCAAB:'CBB',NCAAM:'CBB'})[String(v||'').toUpperCase()]||String(v||'').toUpperCase();
const list=v=>Array.isArray(v)?v:[];
const txt=v=>typeof v==='string'?v.trim():'';
const count=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max?v:null;
const logo=t=>[t.logo,...list(t.logos).map(x=>x.href)].find(v=>typeof v==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(v))||'';
export function model(data,league,id,footballHelper=null){
 league=normalizeLeague(league);
 if(!leagues[league]||String(data?.header?.id)!==String(id))throw Error('Unexpected game');
 const c=data.header.competitions?.[0],teams=['away','home'].map(side=>list(c?.competitors).find(t=>t.homeAway===side));
 if(teams.some(t=>!t?.team?.id))throw Error('Missing teams');
 const team=t=>({id:String(t.team.id),name:txt(t.team.displayName),abbr:txt(t.team.abbreviation),nickname:txt(t.team.name),color:txt(t.team.color),alternateColor:txt(t.team.alternateColor),logo:logo(t.team),score:t.score==null?'—':String(t.score)});
 const status=c.status||data.header.status||{},phase=status.type?.state||'unknown',live=phase==='in';
 const direct=Array.isArray(data.plays)?data.plays:list(data.plays?.allPlays),drives=list(data.drives?.previous).flatMap(d=>list(d.plays)).concat(list(data.drives?.current?.plays));
 const raw=direct.length?direct:drives;
 const plays=raw.filter(p=>txt(p.text));
 const latest=plays[plays.length-1];
 const situation=leagues[league][2]==='field'&&live?footballSituation(data,c,latest):(c.situation||data.situation||{});
 const result={league,surface:leagues[league][2],id:String(id),teams:teams.map(team),phase,clock:txt(status.type?.shortDetail)||txt(status.displayClock)||'—',venue:txt(data.gameInfo?.venue?.fullName||c.venue?.fullName),latest:live||phase==='post'?txt(latest?.text)||'Waiting for reported plays':'Scheduled matchup',recent:live||phase==='post'?plays.slice(-3,-1).reverse().map(p=>txt(p.text)):[],detail:'',baseState:null,counts:null,position:null,shot:null,ballSpot:null,featured:[],lineups:[null,null],baseballPersonnel:null,footballPersonnel:null,playId:latest?.id==null?null:String(latest.id),scoring:latest?.scoringPlay===true&&latest?.id!=null&&latest?.team?.id!=null?{id:String(latest.id),teamId:String(latest.team.id)}:null};
 result.halftime=footballHalftime(data,league,id);
 if(league==='NFL'){const br=periodBreak(data);if(br){result.periodRecap={...br,data:periodStats(data,br.periods)};result.scoring=null;}}

 if(result.halftime)result.scoring=null;
 if(result.surface==='field'&&live&&!result.halftime){
  result.detail=txt(situation.shortDownDistanceText||situation.downDistanceText)||'Down and distance unavailable';
  // Only reported team-relative yard line text; no invented physical orientation.
  result.position=txt(situation.possessionText||situation.yardLineText)||null;
 }
 if(result.surface==='court'&&(live||phase==='post')){
  result.shot=shotLocation(latest,result.teams);
  if(live)result.lineups=reportedFive(data,result.teams);else result.lineups=reportedFive(data,result.teams,'starters');result.lineupBasis=live?'active':'starters';result.shotCards=basketballCards(data,result.teams,result.lineups,plays);
  result.detail=result.shot?'Latest field-goal location · team-side schematic':'Play-by-play · no coordinates for latest play';
 }
 if(result.surface==='field'&&live&&!result.halftime){result.ballSpot=fieldSpot(result.position,result.teams);result.drive=driveDetails(situation,data,result.teams,latest,league);}
 if((live||phase==='post')&&latest&&!result.halftime){result.featured=playAthletes(latest,data,result.teams);if(league==='NFL'&&!result.featured.length)result.featured=reportedPlayActor(latest,data,result.teams);}
 if(result.surface==='diamond'&&live){
  const keys=['onFirst','onSecond','onThird'];
  if(keys.every(k=>typeof situation[k]==='boolean'))result.baseState=keys.map(k=>situation[k]);
  result.counts={balls:count(situation.balls,4),strikes:count(situation.strikes,3),outs:count(situation.outs,3)};
  result.baseballPersonnel=baseballMatchup(situation,data,result.teams);
  result.detail='Reported base occupancy only';
 }
 return result;
}
export function assignment(v){const league=normalizeLeague(v?.league),id=String(v?.eventId||'');return v?.type==='analytics'&&leagues[league]&&/^\d{5,15}$/.test(id)?{league,id}:null}

// A new, explicitly identified scoring play must agree with a score increase.
// Never fire on initial load, reassignment, an old play, or a final score.
export function scoringChange(previous,next){
 if(!previous||!next||previous.id!==next.id||previous.league!==next.league||previous.phase!=='in'||next.phase!=='in'||!next.scoring||previous.playId===next.playId)return null;
 const i=next.teams.findIndex(t=>t.id===next.scoring.teamId);
 if(i<0||previous.teams[i]?.id!==next.teams[i].id)return null;
 const before=previous.teams[i].score,after=next.teams[i].score;
 if(!/^\d+$/.test(before)||!/^\d+$/.test(after)||Number(after)<=Number(before))return null;
 const other=1-i;if(previous.teams[other]?.id!==next.teams[other]?.id||previous.teams[other]?.score!==next.teams[other]?.score)return null;
 return {id:next.scoring.id,team:next.teams[i],points:Number(after)-Number(before)};
}

const finite=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))?Number(v):null;
export function shotLocation(p,teams){
 if(p?.shootingPlay!==true||typeof p.scoringPlay!=='boolean'||/free[\s-]?throw/i.test([p.type?.abbreviation,p.type?.type,p.type?.text,p.text].join(' ')))return null;
 const x=finite(p.coordinate?.x),y=finite(p.coordinate?.y),side=teams.findIndex(t=>t.id===String(p.team?.id||''));
 if(x===null||y===null||x<0||x>50||y<0||y>47||side<0)return null;
 return {x,y,side,made:p.scoringPlay};
}
export function fieldSpot(value,teams){
 const m=String(value||'').trim().match(/^([A-Z0-9]{1,6})\s+(\d{1,2})$/i);
 if(!m)return null;
 const yard=Number(m[2]),matches=teams.map((t,i)=>String(t.abbr||'').toUpperCase()===m[1].toUpperCase()?i:-1).filter(i=>i>=0);
 if(yard>50||yard<1||matches.length!==1)return null;
 return {yard,side:matches[0],fromAwayEnd:matches[0]===0?yard:100-yard};
}
export function playAthletes(p,data,teams){
 const map=new Map();
 for(const t of list(data.boxscore?.players)){
  const side=teams.findIndex(x=>x.id===String(t.team?.id||''));
  if(side<0)continue;
  for(const g of list(t.statistics))for(const row of list(g.athletes)){
   const a=row.athlete;if(a?.id!=null)map.set(String(a.id),{a,side});
  }
 }
 const seen=new Set(),out=[];
 for(const v of list(p.participants)){
  const id=String(v.athlete?.id||'');if(!id||seen.has(id))continue;
  const match=map.get(id);if(!match)continue;
  const a=match.a,name=txt(a.displayName||a.fullName||a.shortName);
  if(!name)continue;
  seen.add(id);out.push({id,name,side:match.side,role:txt(v.type?.text||v.type?.name||v.role||v.type),jersey:txt(a.jersey),headshot:[a.headshot?.href,v.athlete?.headshot?.href].find(u=>typeof u==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(u))||''});
  if(out.length===4)break;
 }
 return out;
}

/* Same explicit active-player rule as the locked Analytics current-five view.
   Never substitute starters, minute leaders or guessed players for a missing five. */
export function reportedFive(data,teams,basis='active'){
 const boxes=list(data.boxscore?.players);
 const sides=teams.map(t=>{
  const box=boxes.find(b=>String(b.team?.id||'')===t.id),rows=new Map();
  for(const group of list(box?.statistics))for(const row of list(group.athletes)){
   const a=row.athlete,id=String(a?.id||'');if(!id)continue;
   const old=rows.get(id)||{a:{},active:false,starter:false,dnp:false};
   old.a={...old.a,...a};old.active||=row.active===true||a.active===true;old.starter||=row.starter===true||a.starter===true;old.dnp||=row.didNotPlay===true;
   rows.set(id,old);
  }
  const active=[...rows.entries()].filter(([,r])=>(basis==='starters'?r.starter:r.active)&&!r.dnp);
  if(active.length!==5)return null;
  const players=active.map(([id,r])=>({id,name:txt(r.a.displayName||r.a.fullName||r.a.shortName),jersey:txt(r.a.jersey),headshot:typeof r.a.headshot?.href==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(r.a.headshot.href)?r.a.headshot.href:''}));
  return players.every(p=>p.name)?players:null;
 });
 if(sides.every(Boolean)&&sides[0].some(a=>sides[1].some(b=>a.id===b.id)))return [null,null];
 return sides;
}

/* Explicit current situation, reconciled to unique game-boxscore identities. */
export function baseballMatchup(situation,data,teams){
 const identities=new Map();
 for(const b of list(data.boxscore?.players)){
  const side=teams.findIndex(t=>t.id===String(b.team?.id||''));
  if(side<0)continue;
  for(const g of list(b.statistics))for(const row of list(g.athletes)){
   const a=row.athlete,id=String(a?.id||'');if(!id)continue;
   const old=identities.get(id);
   if(old===null)continue;
   if(old&&old.side!==side){identities.set(id,null);continue;}
   identities.set(id,{side,a:{...old?.a,...a}});
  }
 }
 function resolve(v,role){
  const id=String(v?.athlete?.id||v?.id||'');if(!id)return null;
  const match=identities.get(id);if(!match)return null;
  const a=match.a,name=txt(a.displayName||a.fullName||a.shortName);
  if(!name)return null;
  return {id,name,side:match.side,role,jersey:txt(a.jersey),headshot:[a.headshot?.href,v?.athlete?.headshot?.href].find(u=>typeof u==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(u))||''};
 }
 const batter=resolve(situation?.batter,'BATTER'),pitcher=resolve(situation?.pitcher,'PITCHER');
 if(batter&&pitcher&&(batter.id===pitcher.id||batter.side===pitcher.side))return null;
 return batter||pitcher?{batter,pitcher}:null;
}

/* Current possession + the existing six-slot game-contributor selector.
   This is NOT snap personnel, a depth chart, or tracked player location. */
export function footballContributors(situation,data,teams,helper){
 if(!helper?.selectOffense||!helper?.selectDefense)return null;
 const poss=situation?.possession,raw=String(poss?.team?.id??poss?.id??situation?.possessionId??(typeof poss==='object'?'':poss??''));
 const drive=String(data.drives?.current?.team?.id??'');
 const ids=teams.map(t=>t.id),explicit=ids.includes(raw)?raw:null,driveId=ids.includes(drive)?drive:null;
 if(explicit&&driveId&&explicit!==driveId)return null;
 const owner=explicit||driveId;if(!owner)return null;
 const offenseSide=ids.indexOf(owner),groups=list(data.boxscore?.players);
 const cards=teams.map((t,side)=>{
  const box=groups.find(b=>String(b.team?.id||'')===t.id);
  if(!box)return [];
  const offensive=side===offenseSide;
  const selected=offensive?helper.selectOffense(box,null):helper.selectDefense(box,null);
  const seen=new Set();
  return list(selected).filter(p=>{
   if(p?.verified!==true||!p.id||!txt(p.name)||seen.has(String(p.id)))return false;
   if(offensive&&!['passing','rushing','receiving'].some(k=>p.groups?.[k]))return false;
   if(!offensive&&!p.groups?.defensive&&!p.groups?.interceptions)return false;
   seen.add(String(p.id));return true;
  }).slice(0,6).map(p=>({id:String(p.id),name:txt(p.name),role:txt(p.position)||txt(p.role)||'PLAYER',headshot:typeof p.headshot==='string'&&/^https:\/\/a\.espncdn\.com\//i.test(p.headshot)?p.headshot:''}));
 });
 return {offenseSide,source:explicit?'reported-possession':'current-drive',cards};
}

const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const shooter=p=>String(p?.participants?.[0]?.athlete?.id||p?.participants?.[0]?.id||p?.athletesInvolved?.[0]?.id||p?.athlete?.id||p?.athleteId||'');
const pairText=v=>/^\d+\s*[-/]\s*\d+$/.test(String(v??''))?String(v).replace(/\s*[-/]\s*/,'–'):null;
export function basketballCards(data,teams,lineups,plays){
 const shotMap=new Map(),seen=new Set(),owners=new Map();for(const box of list(data.boxscore?.players)){const side=teams.findIndex(t=>t.id===String(box.team?.id||''));if(side<0)continue;for(const group of list(box.statistics))for(const row of list(group.athletes)){const id=String(row.athlete?.id||'');if(id)owners.set(id,owners.has(id)&&owners.get(id)!==side?-1:side);}}
 for(const p of plays){const id=shooter(p),teamId=String(p.team?.id||p.teamId||''),reported=teams.findIndex(t=>t.id===teamId),side=teamId?reported:(owners.get(id)??-1);if(!id||side<0||owners.get(id)!==side||p.shootingPlay!==true||typeof p.scoringPlay!=='boolean'||/free[\s-]?throw/i.test([p.type?.text,p.text].join(' ')))continue;
 const key=String(p.id??p.sequenceNumber??'');if(key&&seen.has(key))continue;if(key)seen.add(key);
 const k=side+':'+id;const a=shotMap.get(k)||[];a.push({p,key});shotMap.set(k,a);}
 return lineups.map((five,side)=>{if(!five)return null;const rows=new Map();const box=list(data.boxscore?.players).find(b=>String(b.team?.id||'')===teams[side].id);
 for(const g of list(box?.statistics)){const cols=Array.from({length:Math.max(g.keys?.length||0,g.labels?.length||0)},(_,i)=>[norm(g.keys?.[i]),norm(g.labels?.[i])]);for(const row of list(g.athletes)){const id=String(row.athlete?.id||'');if(!id)continue;const old=rows.get(id)||{};const read=names=>{const i=cols.findIndex(keys=>keys.some(k=>names.includes(k)));return i<0?null:row.stats?.[i]??null};const fg=pairText(read(['fg','fieldgoalsmadefieldgoalsattempted','fieldgoals'])),three=pairText(read(['3pt','3pm3pa','threepointfieldgoalsmadeattempted','threepointfieldgoalsmade','threepointfieldgoals','threepointfieldgoalsmadethreepointfieldgoalsattempted'])),pts=finite(read(['pts','points']));rows.set(id,{fg:fg??old.fg??null,three:three??old.three??null,pts:pts??old.pts??null});}}
 return five.map(p=>({...p,...rows.get(p.id),shots:shotMap.get(side+':'+p.id)||[]}));});
}
export function driveDetails(situation,data,teams,latest,league){
 const poss=situation.possession,raw=String(poss?.team?.id??poss?.id??situation.possessionId??(typeof poss==='object'?'':poss??'')),drive=data.drives?.current,driveId=String(drive?.team?.id??''),ids=teams.map(t=>t.id),explicit=ids.includes(raw)?raw:null,owner=ids.includes(driveId)?driveId:null,side=ids.indexOf(explicit||owner);
 const spot=fieldSpot(situation.possessionText||situation.yardLineText,teams),distance=finite(situation.distance??situation.yardsToGo),target=spot&&side>=0&&distance!==null&&distance>=0&&distance<=100?Math.max(0,Math.min(100,spot.fromAwayEnd+(side===0?distance:-distance))):null;
 const rawType=String(latest?.type?.text||latest?.type?.abbreviation||''),type=/sack/i.test(rawType)?'SACK':/pass/i.test(rawType)?(/incomplet/i.test(rawType)?'INCOMPLETE PASS':'PASS'):/rush|run/i.test(rawType)?'RUN':rawType,yards=finite(latest?.statYardage),points=[];
 if(side>=0&&owner===ids[side])for(const p of list(drive?.plays)){const start=fieldSpot(p.start?.yardLineText||p.start?.possessionText,teams),end=fieldSpot(p.end?.yardLineText||p.end?.possessionText,teams),startTeam=String(p.start?.team?.id||''),endTeam=String(p.end?.team?.id||'');if(start&&end&&(!startTeam||startTeam===owner)&&(!endTeam||endTeam===owner))points.push({id:String(p.id||''),start:start.fromAwayEnd,end:end.fromAwayEnd});}
 const current=side>=0&&owner===ids[side]?drive:null;
 const safe=league==='NFL'?currentDriveStats(current):null;
 const driveYards=safe?safe.yards:finite(current?.yards),driveTime=safe?safe.time:txt(current?.timeElapsed?.displayValue),drivePlays=safe?safe.plays:finite(current?.offensivePlays)??(Array.isArray(current?.plays)?current.plays.length:null);
 // Explicit play classification; distinguish attempts from confirmed scores.
 const description=String(latest?.text||''),eventText=rawType+' '+description;
 let eventKind='normal',label=type||'PLAY RESULT',validYards=yards;
 if(league==='NFL'&&/\bno play\b/i.test(description)){eventKind='penalty';label='PENALTY · NO PLAY';validYards=null}
 else if(/intercept/i.test(rawType)||/\bintercepted\b/i.test(description)){eventKind='interception';label=latest?.scoringPlay===true&&/touchdown/i.test(eventText)?'INTERCEPTION RETURN TD':'INTERCEPTION';validYards=null}
 else if(/fumble/i.test(rawType)||/\bfumbles?\b/i.test(description)){eventKind='fumble';label=/Fumble Recovery \(Opponent\)/i.test(rawType)?'FUMBLE RECOVERY':/Fumble Recovery \(Own\)/i.test(rawType)?'FUMBLE · RETAINED':'FUMBLE';validYards=null}
 else if(latest?.scoringPlay===true&&/touchdown|\bTD\b/i.test(eventText)){eventKind='touchdown';label='TOUCHDOWN'}
 else if(/sack/i.test(rawType)||/\bsacked\b/i.test(description)){eventKind='sack';label='SACK'}
 else if(/field goal/i.test(eventText)){eventKind=latest?.scoringPlay===true?'field-goal-good':/miss|no good|blocked/i.test(eventText)?'field-goal-missed':'field-goal-attempt';label=/blocked/i.test(eventText)?'BLOCKED FIELD GOAL':eventKind==='field-goal-good'?'FIELD GOAL GOOD':eventKind==='field-goal-missed'?'FIELD GOAL MISSED':'FIELD GOAL ATTEMPT';validYards=null}
 else if(league==='NFL'){
  if(/safety/i.test(rawType)&&latest?.scoringPlay===true){eventKind='safety';label='SAFETY'}
  else if(/two.point/i.test(rawType)){eventKind='conversion';label=/good|succeed/i.test(eventText)?'TWO-POINT CONVERSION GOOD':/fail|miss/i.test(eventText)?'TWO-POINT CONVERSION FAILED':'TWO-POINT TRY'}
  else if(/extra point/i.test(rawType)){eventKind='extra-point';label=/good/i.test(eventText)?'EXTRA POINT GOOD':/miss|no good|blocked/i.test(eventText)?'EXTRA POINT MISSED':'EXTRA POINT'}
  else if(/penalty|timeout|review|challenge|end period|official timeout|injury|two-minute warning/i.test(rawType))validYards=null;
  else if(/turnover on downs/i.test(eventText)){eventKind='downs';label='TURNOVER ON DOWNS';validYards=null}
 }
 const actualEventTeam=league==='NFL'?(latest?.team?.id??latest?.start?.team?.id):latest?.team?.id;
 const eventSide=ids.indexOf(String(actualEventTeam??''));
 return {side,target,points,type:league==='NFL'?label:type||'PLAY RESULT',yards:league==='NFL'?validYards:yards,driveYards,driveTime,drivePlays,eventKind,eventSide};
}


// ESPN summary x is feet across the 50-foot court (rim at x=25).
// Its sampled shot y is feet from the rim toward midcourt, NOT from the baseline.
// Match the existing inset's aspect and viewBox; draw the arc with the same scales
// used for provider points. NCAA and WNBA have the same radius, different corners.
const chartRules=Object.freeze({
 NBA:{radius:23.75,corner:22,lane:16},
 WNBA:{radius:22+1.75/12,corner:22,lane:16},
 CBB:{radius:22+1.75/12,corner:21+7.875/12,lane:12}
});
const chartScaleX=5.2,chartScaleY=4.25,chartRimX=160,chartRimY=169,baselineFeet=-5.25;
const px=x=>chartRimX+(x-25)*chartScaleX,py=y=>chartRimY-y*chartScaleY;
const svgNum=n=>n.toFixed(3);
export function basketballCourt(league){
 const r=chartRules[league];if(!r)return null;
 const depth=Math.sqrt(r.radius*r.radius-r.corner*r.corner),edgeY=svgNum(py(baselineFeet)),joinY=svgNum(py(depth));
 const left=svgNum(px(25-r.corner)),right=svgNum(px(25+r.corner));
 const freeThrowY=svgNum(py(13.75)),leftLane=svgNum(px(25-r.lane/2)),rightLane=svgNum(px(25+r.lane/2)),circleLeft=svgNum(px(19)),circleRight=svgNum(px(31));
 return {radius:r.radius,corner:r.corner,depth,baselineY:edgeY,freeThrowY,leftLane,rightLane,circleLeft,circleRight,circleRX:svgNum(6*chartScaleX),circleRY:svgNum(6*chartScaleY),sidelineLeft:svgNum(px(0)),sidelineRight:svgNum(px(50)),restrictedLeft:svgNum(px(21)),restrictedRight:svgNum(px(29)),restrictedRX:svgNum(4*chartScaleX),restrictedRY:svgNum(4*chartScaleY),rimRX:svgNum(.75*chartScaleX),rimRY:svgNum(.75*chartScaleY),backboardY:svgNum(py(-1.25)),backboardLeft:svgNum(px(22)),backboardRight:svgNum(px(28)),
  arc:'M'+left+' '+edgeY+' V'+joinY+' A'+svgNum(r.radius*chartScaleX)+' '+svgNum(r.radius*chartScaleY)+' 0 0 1 '+right+' '+joinY+' V'+edgeY};
}
export function basketballAttempt(p){
 if(p?.shootingPlay!==true||typeof p.scoringPlay!=='boolean')return null;
 const wording=[p.type?.text,p.type?.abbreviation,p.text].filter(Boolean).join(' ');
 if(/free[\s-]*throw/i.test(wording))return null;
 const reports=[];
 const attempted=finite(p.pointsAttempted),scored=finite(p.scoreValue);
 if(attempted===2||attempted===3)reports.push(attempted);
 if(p.scoringPlay&&(scored===2||scored===3))reports.push(scored);
 if(/\b(?:3\s*[-–]?\s*(?:pt|point(?:er)?s?)|three\s*[-–]?\s*point(?:er)?s?)\b/i.test(wording))reports.push(3);
 if(/\b(?:2\s*[-–]?\s*(?:pt|point(?:er)?s?)|two\s*[-–]?\s*point(?:er)?s?)\b/i.test(wording))reports.push(2);
 if(!reports.length&&/\b(?:layup|dunk|tip[\s-]*in)\b/i.test(wording))reports.push(2);
 if(!reports.length)return {points:null,reason:'unclassified'};
 if(reports.some(v=>v!==reports[0]))return {points:null,reason:'classification-conflict'};
 return {points:reports[0],reason:null};
}
export function projectBasketballAttempt(p,league){
 const classification=basketballAttempt(p),court=basketballCourt(league);
 if(!classification||!court)return {point:null,reason:'not-a-field-goal'};
 const {points,reason}=classification;if(reason)return {points,point:null,reason};
 const x=finite(p.coordinate?.x??p.coordinateX),y=finite(p.coordinate?.y??p.coordinateY);
 if(x===null||y===null||x<0||x>50||y<baselineFeet||y>34)return {points,point:null,reason:'location-unavailable'};
 const lateral=Math.abs(x-25);
 const clearance=y<=court.depth?lateral-court.corner:Math.hypot(lateral,y)-court.radius;
 const outside=clearance>0;
 if((points===3)!==outside)return {points,point:null,reason:'location-conflict'};
 return {points,point:{x:px(x),y:py(y)},clearance,reason:null};
}

/* Current situations are sometimes omitted from ESPN summaries. The matching
   current-drive play's reported end state provides the next down and spot. */
export function footballSituation(data,competition,latest){
 const reported=competition?.situation||data?.situation||{};
 const label=s=>txt(s?.shortDownDistanceText||s?.downDistanceText);
 const normalize=s=>{
  const text=label(s),match=text.match(/^([1-4])(?:st|nd|rd|th)\s*(?:&|and)\s*(\d+|goal)\b/i);
  const down=finite(s?.down)??(match?Number(match[1]):null),distance=finite(s?.distance??s?.yardsToGo)??(match&&/^\d+$/.test(match[2])?Number(match[2]):null);
  const position=txt(s?.possessionText||s?.yardLineText)||txt(s?.downDistanceText).match(/\bat\s+([A-Z0-9]{1,6}\s+\d{1,2})\b/i)?.[1];
  return {...s,down,distance,possessionText:position||s?.possessionText,shortDownDistanceText:text||(Number.isInteger(down)?down+(['','st','nd','rd','th'][down])+' & '+distance:'')};
 };
 const numeric=s=>Number.isInteger(s?.down)&&s.down>=1&&s.down<=4&&Number.isFinite(s?.distance)&&s.distance>=0&&s.distance<=100;
 const direct=normalize(reported);
 if(label(reported)||numeric(direct))return direct;
 const drive=data?.drives?.current,last=list(drive?.plays).at(-1),end=last?.end;
 const ids=list(competition?.competitors).map(t=>String(t.team?.id||''));
 const teamId=String(end?.team?.id||'');
 const period=competition?.status?.period;
 const next=normalize(end);
 // ESPN may leave drives.current.team on the punting side while the latest
 // reported end state already identifies the receiving team's next possession.
 if(!last?.id||String(last.id)!==String(latest?.id)||last.scoringPlay===true||!numeric(next)||!ids.includes(teamId)||
    (Number.isInteger(period)&&last.period?.number!==period))return reported;
 const owner=String(reported.possession?.team?.id??reported.possession?.id??reported.possessionId??(typeof reported.possession==='object'?'':reported.possession??''));
 if(owner&&owner!==teamId)return reported;
 return {...next,possession:teamId};
}

/* Game-only halftime data; never infer halftime from a zero clock or period 2. */
export function footballHalftime(data,league,id){
 if(!['NFL','CFB'].includes(normalizeLeague(league))||String(data?.header?.id)!==String(id))return null;
 const c=data.header.competitions?.[0],status=c?.status||data.header.status||{},type=status.type||{};
 if(type.completed===true||type.state!=='in'||!([type.name,type.description,type.detail,type.shortDetail].some(v=>/^STATUS_HALFTIME$|^HALF\s*TIME$/i.test(txt(v)))))return null;
 const teams=['away','home'].map(side=>list(c?.competitors).find(t=>t.homeAway===side)?.team);
 if(teams.some(t=>!t?.id)||String(teams[0].id)===String(teams[1].id))return null;
 const boxes=teams.map(t=>list(data.boxscore?.teams).find(b=>String(b.team?.id)===String(t.id)));
 const definitions=[['TOTAL YARDS',['totalYards']],['PASSING YARDS',['netPassingYards','passingYards']],['RUSHING YARDS',['rushingYards']],['THIRD DOWNS',['thirdDownEff','thirdDownEfficiency']],['TURNOVERS',['turnovers','totalTurnovers']]];
 const value=(box,keys)=>{
  const stat=list(box?.statistics).flatMap(s=>list(s.stats).length?s.stats:[s]).find(s=>keys.includes(s.name));
  const raw=stat?.displayValue??stat?.value;
  if(raw==null||raw===''||raw==='-'||!['string','number'].includes(typeof raw))return '—';
  const text=String(raw).trim();
  if(keys.includes('thirdDownEff')){const match=text.match(/^(\d+)\s*[-/]\s*(\d+)$/);return match?match[1]+' OF '+match[2]:'—';}
  return /^-?\d+(?:\.\d+)?$/.test(text)?text:'—';
 };
 const categories=[['passing','passingYards','PASS YDS'],['rushing','rushingYards','RUSH YDS'],['receiving','receivingYards','REC YDS']];
 const leaders=teams.map(team=>{
  const box=list(data.boxscore?.players).find(b=>String(b.team?.id)===String(team.id));
  return categories.map(([name,key,label])=>{
   const candidates=[];
   for(const group of list(box?.statistics).filter(g=>g.name===name)){
    let index=list(group.keys).indexOf(key);
    if(index<0)index=list(group.labels).indexOf('YDS');
    if(index<0)continue;
    for(const row of list(group.athletes)){
     const a=row.athlete,raw=list(row.stats)[index],yards=finite(raw);
     if(!a?.id||row.didNotPlay===true||!txt(a.displayName||a.fullName)||yards===null)continue;
     const photo=txt(a.headshot?.href);
     candidates.push({id:String(a.id),name:txt(a.displayName||a.fullName),jersey:txt(a.jersey),headshot:/^https:\/\/a\.espncdn\.com\//i.test(photo)?photo:'',value:String(yards),label});
    }
   }
   candidates.sort((a,b)=>Number(b.value)-Number(a.value));
   return candidates[0]||{id:null,name:'Leader unavailable',jersey:'',headshot:'',value:'—',label};
  });
 });
 return {active:true,eventId:String(id),rows:definitions.map(([label,keys])=>({label,values:boxes.map(b=>value(b,keys))})),leaders,teamNames:teams.map(t=>txt(t.location)||txt(t.displayName))};
}

