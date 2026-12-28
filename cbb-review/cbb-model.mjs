import {artwork} from './cbb-artwork.mjs';
export const code=a=>String(a||'').toUpperCase();
export const CODES=Object.keys(artwork);
export const cdn=u=>typeof u==='string'&&/^https:\/\/a\.espncdn\.com\//.test(u)?u:'';
export const court=(id,neutral=false)=>!neutral&&artwork[String(id)]?.court?'../'+artwork[String(id)].court:'./asset/generic-court.svg';
export const wingArt=id=>artwork[String(id)]?.wing?'../'+artwork[String(id)].wing:'';
export function parseQuery(search=location.search){
 const q=new URLSearchParams(search),league=(q.get('league')||'cbb').toLowerCase(),event=q.get('event')||q.get('eventId');
 if(league!=='cbb')throw Error('NCAA mens basketball review only');if(event&&!/^\d{5,15}$/.test(event))throw Error('Invalid ESPN event');return {q,event};
}
export function competition(j,id){const c=j.header?.competitions?.[0];if(String(j.header?.id)!==String(id)||j.header?.league?.id!=='41'||!c||!['away','home'].every(s=>c.competitors?.filter(t=>t.homeAway===s).length===1)||c.competitors.length!==2)throw Error('Invalid NCAA basketball summary or event mismatch');return c;}
export function phaseOf(c){let t=c.status?.type||{}; if(t.state==='pre'&&!/CANCEL|POSTPON|SUSPEND|DELAY/i.test(t.name||''))return 'pre';if(t.state==='post'&&t.completed===true&&/FINAL|COMPLETE/i.test(t.name||'')&&!/CANCEL|POSTPON|SUSPEND|FORFEIT/i.test(t.name||''))return 'post';if(t.state==='in')return /halftime/i.test([t.name,t.description,t.detail].join(' '))?'half':'live';return 'unknown';}
export async function summary(id){const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event='+encodeURIComponent(id),{cache:'no-store'});if(!r.ok)throw Error('ESPN '+r.status);let j=await r.json();competition(j,id);return j;}
const missing='—',valid=v=>v!==null&&v!==undefined&&v!==''&&v!==missing&&Number.isFinite(Number(v)),n=v=>valid(v)?Number(v):null;
const div=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*100:null;
const total=(...v)=>v.every(Number.isFinite)?v.reduce((a,b)=>a+b,0):null;
const pair=v=>typeof v==='string'&&/^\d+-\d+$/.test(v)?v.split('-').map(Number):[null,null];
export function orderedPlays(j){return (j.plays||[]).filter(p=>p&&typeof p==='object').map((p,i)=>({p,i})).sort((a,b)=>n(a.p.sequenceNumber)!==null&&n(b.p.sequenceNumber)!==null?n(a.p.sequenceNumber)-n(b.p.sequenceNumber):a.i-b.i).map(x=>x.p);}
export function latestPlay(j){return orderedPlays(j).filter(p=>p.text?.trim()).at(-1)||null;}
export function isTimeout(p){const type=p?.type?.text||'';return type?/^(?:(?:team|official|full|short|regular|20 second|60 second) )?timeout$/i.test(type):/^(?:[\w .'-]+ )?(?:takes? (?:a )?)?timeout\.?$/i.test(p?.text||'');}
export function standings(j,t){const raw=j.boxscore?.teams?.find(v=>String(v.team?.id)===String(t.id))?.statistics||[];return Object.fromEntries(raw.map(x=>[x.name,x.displayValue]));}
function players(j,id){return (j.boxscore?.players?.find(p=>String(p.team?.id)===String(id))?.statistics||[]).flatMap(g=>(g.athletes||[]).filter(p=>p.athlete?.id&&!p.didNotPlay&&Array.isArray(p.stats)&&p.stats.length===g.labels?.length).map(p=>({id:String(p.athlete.id),name:p.athlete.displayName,photo:cdn(p.athlete.headshot?.href),starter:p.starter===true,stats:Object.fromEntries(g.labels.map((x,i)=>[x,p.stats[i]]))})));}
function rank(p,fn){return p.map(x=>({...x,value:fn(x)})).filter(x=>valid(x.value)).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));}
function stars(p){let used=new Set(),r=[];for(const [label,fn] of [['POINTS',p=>n(p.stats.PTS)],['REBOUNDS',p=>n(p.stats.REB)],['ASSISTS',p=>n(p.stats.AST)],['STEALS + BLOCKS',p=>total(n(p.stats.STL),n(p.stats.BLK))]]){let list=rank(p,fn),v=list.find(x=>!used.has(x.id));if(v){used.add(v.id);r.push({...v,label,ties:list.filter(x=>x.value===v.value).length});}}return r;}
export function buildModel(j,id,prior=null){const c=competition(j,id),phase=phaseOf(c);let source=phase==='pre'?prior:j;
 if(source){const sc=competition(source,source.header?.id);if(phase==='pre'&&(!sameTeams(c,sc)||phaseOf(sc)!=='post'||!(Date.parse(sc.date)<Date.parse(c.date))))source=null;}
 const sc=source?.header?.competitions?.[0];
 let teams=['away','home'].map(side=>{const t=c.competitors.find(x=>x.homeAway===side),h=sc?.competitors?.find(x=>String(x.id)===String(t.id)),b=source?standings(source,t):{},p=source?players(source,t.id):[];
 const [fg,fga]=pair(b['fieldGoalsMade-fieldGoalsAttempted']),[three,threeA]=pair(b['threePointFieldGoalsMade-threePointFieldGoalsAttempted']),[ft,fta]=pair(b['freeThrowsMade-freeThrowsAttempted']);let to=n(b.totalTurnovers),oreb=n(b.offensiveRebounds),drb=n(b.defensiveRebounds),ob=source?standings(source,sc.competitors.find(x=>String(x.id)!==String(t.id))):{};
 return {id:t.id,abbr:code(t.team.abbreviation),name:t.team.displayName,rank:Number(t.curatedRank?.current)||null,alternateColor:t.team.alternateColor||'',color:/^[0-9a-f]{6}$/i.test(t.team.color)?t.team.color:'3c6080',side,logo:cdn(t.team.logos?.[0]?.href||t.team.logo),record:t.record?.find(x=>x.type==='total')?.summary||missing,score:h?.score??missing,quarters:h?.linescores?.map(x=>x.displayValue??missing)||[],featured:rank(p,x=>n(x.stats.PTS))[0]||null,stars:stars(p),starters:p.filter(x=>x.starter),box:b,fga,threeA,efg:div(total(fg,three===null?null:three*.5),fga),toRate:div(to,total(fga,fta===null?null:fta*.44,to)),orbRate:div(oreb,total(oreb,n(ob.defensiveRebounds))),ftr:div(ft,fga)};});
 const plays=source?orderedPlays(source):[],swapped=sc&&sc.competitors.find(x=>x.homeAway==='home').id!==teams[1].id;
 let byId=new Map(plays.map((p,i)=>[String(p.id),{index:i+1,period:p.period?.number}]));let win=(source?.winprobability||[]).map(p=>({...byId.get(String(p.playId)),chance:valid(p.homeWinPercentage)?100*(swapped?1-Number(p.homeWinPercentage):Number(p.homeWinPercentage)):null})).filter(p=>p.index&&p.chance!==null&&p.chance>=0&&p.chance<=100).sort((a,b)=>a.index-b.index);
 let margin=plays.map((p,i)=>({index:i+1,period:p.period?.number,margin:valid(p.homeScore)&&valid(p.awayScore)?(Number(p.homeScore)-Number(p.awayScore))*(swapped?-1:1):null})).filter(p=>p.margin!==null);
 return {teams,phase,priorAvailable:!!source,date:source?sc.date:null,neutralSite:c.neutralSite===true,venue:j.gameInfo?.venue?.fullName||'VENUE NOT REPORTED',city:[j.gameInfo?.venue?.address?.city,j.gameInfo?.venue?.address?.state].filter(Boolean).join(', '),win,margin};
}
function sameTeams(a,b){return a.competitors.map(t=>String(t.id)).sort().join()===b.competitors.map(t=>String(t.id)).sort().join();}
export async function priorMeeting(j,id){const c=competition(j,id);if(phaseOf(c)!=='pre')return null;let season=j.header.season?.year,first=c.competitors[0].id;
 for(const y of [season,season-1].filter(Number.isFinite)){try{let r=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/'+encodeURIComponent(first)+'/schedule?season='+y);if(!r.ok)continue;let s=await r.json();let candidates=(s.events||[]).filter(e=>{let x=e.competitions?.[0];return x?.status?.type?.completed===true&&sameTeams(c,x)&&Date.parse(e.date)<Date.parse(c.date)&&String(e.id)!==String(id)}).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));if(candidates.length)return await summary(candidates[0].id);}catch(e){/* explicit unavailable */}}return null;}
export async function loadData(search=location.search){let {event,q}=parseQuery(search);if(!event)return null;let j=await summary(event),c=competition(j,event),p=phaseOf(c);let expected=q.get('phase');if(expected&&expected!=='auto'&&expected!==p)throw Error('Reported phase '+p+' does not match '+expected);return buildModel(j,event,p==='pre'?await priorMeeting(j,event):null);}
export const val=v=>v===null||v===undefined||v===''?missing:v;
export const pct=v=>valid(v)?v+'%':missing;
export function dateLabel(v){return v?new Date(v).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}).toUpperCase():'NO VERIFIED PRIOR MEETING';}
export function unavailable(e){document.body.replaceChildren();document.body.style.cssText='background:#000;color:#fff;display:grid;place-items:center;height:100vh;font:700 2rem system-ui;text-align:center;margin:0';document.body.textContent='NCAA BASKETBALL REVIEW · DATA UNAVAILABLE: '+e.message;}
