'use strict';
const fs=require('node:fs'),path=require('node:path');
function parseCsv(input){
 const rows=[];let row=[],value='',quoted=false;input=String(input).replace(/^\uFEFF/,'');
 for(let i=0;i<input.length;i++){const ch=input[i];if(ch==='"'){if(quoted&&input[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(ch===','&&!quoted){row.push(value);value='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&input[i+1]==='\n')i++;row.push(value);if(row.some(Boolean))rows.push(row);row=[];value='';}else value+=ch;}
 if(quoted)throw Error('Invalid CSV quote');if(row.length||value){row.push(value);rows.push(row);}
 const head=rows.shift()||[];if(!head.length||new Set(head).size!==head.length)throw Error('Invalid CSV header');
 return rows.map(r=>{if(r.length!==head.length)throw Error('Invalid CSV row');return Object.fromEntries(head.map((k,i)=>[k,r[i]]));});
}
const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const completed=g=>g!=null&&[2,3].includes(Number(g.status));
const numeric=(v)=>v!==undefined&&v!==null&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const list=p=>Object.values(p?.data??{}).find(Array.isArray)||[];
const rosterCols=['Team','Abbr','#','Pos','First','Last','OVR','Dev Trait','Rookie'];
function validateRoster(csv){const rows=parseCsv(csv);if(rows.length<1000||!rows[0]||!rosterCols.every(k=>Object.hasOwn(rows[0],k)))throw Error('Roster CSV missing fields or incomplete'); const assigned=rows.filter(r=>r.Abbr);const teams=new Set(assigned.map(r=>r.Abbr));if(teams.size!==32||assigned.some(r=>!r.First||!r.Last||numeric(r.OVR)===null||numeric(r.OVR)<0||numeric(r.OVR)>99))throw Error('Roster must contain all 32 teams and valid player ratings');return rows;}
function readPackets(root){const dir=path.join(root,'incoming'),idx=path.join(dir,'index.json');if(!fs.existsSync(idx))return [];const entries=Object.values(JSON.parse(fs.readFileSync(idx,'utf8')));return entries.filter(x=>x&&/^[a-f0-9]{64}\.json$/.test(x.file)&&typeof x.route==='string').flatMap(x=>{try{return [{route:x.route,receivedAt:x.receivedAt,data:JSON.parse(fs.readFileSync(path.join(dir,x.file),'utf8'))}]}catch{return []}});}
const METRICS=[['passing','passYds','PASSING YARDS','YDS'],['rushing','rushYds','RUSHING YARDS','YDS'],['receiving','recYds','RECEIVING YARDS','YDS'],['passing','passTDs','PASSING TDs','TD'],['defense','defTotalTackles','TACKLES','TKL'],['defense','defSacks','SACKS','SACKS'],['defense','defInts','INTERCEPTIONS','INT']];
function buildModel(packets,rosterRows=[],own='DEN'){
 const bySuffix=(suffix)=>packets.filter(p=>p.route.endsWith('/'+suffix));
 const teams=list(bySuffix('leagueteams').at(-1)),standing=list(bySuffix('standings').at(-1));
 if(teams.length!==32||standing.length!==32)throw Error('Waiting for complete league and standings export');
 const byId=new Map(teams.map(t=>[String(t.teamId),t])), standings=new Map(standing.map(t=>[String(t.teamId),t]));
 const ownTeam=teams.find(t=>t.abbrName===own);if(!ownTeam)throw Error('Selected franchise team missing');
 const id=String(ownTeam.teamId);
 const schedules=packets.filter(p=>/\/week\/reg\/\d+\/schedules$/.test(p.route)).flatMap(p=>list(p));const games=[...new Map(schedules.map(g=>[String(g.scheduleId),g])).values()].sort((a,b)=>a.seasonIndex-b.seasonIndex||a.weekIndex-b.weekIndex);const season=games.length?Math.max(...games.map(g=>g.seasonIndex)):0;const ss=games.filter(g=>g.seasonIndex===season);
 const ownGames=ss.filter(g=>[String(g.homeTeamId),String(g.awayTeamId)].includes(id));
 const final=ownGames.filter(g=>completed(g)).at(-1),next=ownGames.find(g=>!completed(g));
 const active=next||final;if(!active)throw Error('Waiting for franchise schedule export');
 const week=active.weekIndex+1;
 // Advance coverage only for completed games with all required source rows.
 const covered=(category)=>new Set(packets.filter(p=>new RegExp('/week/reg/\\d+/'+category+'$').test(p.route)).flatMap(p=>list(p)).filter(r=>r.seasonIndex===season).map(r=>String(r.scheduleId)+':'+String(r.teamId)));
 const categories=['passing','rushing','receiving','defense'];
 const categorySets=categories.map(covered),teamSet=covered('team');
 const covers=(set,g)=>set.has(String(g.scheduleId)+':'+String(g.awayTeamId))&&set.has(String(g.scheduleId)+':'+String(g.homeTeamId));
 let verifiedWeek=null;
 for(let w=1;w<=18;w++){const wg=ss.filter(g=>g.weekIndex===w-1);if(!wg.length||wg.some(g=>!completed(g)||categorySets.some(set=>!covers(set,g))))break;verifiedWeek=w;}
 const matchupIds=new Set([String(active.awayTeamId),String(active.homeTeamId)]);
 let matchupVerifiedWeek=null;
 for(let w=1;w<=18;w++){const wg=ss.filter(g=>g.weekIndex===w-1&&[String(g.awayTeamId),String(g.homeTeamId)].some(x=>matchupIds.has(x)));if(!wg.length){if(!ss.some(g=>g.weekIndex===w-1))break;continue;}if(wg.some(g=>!completed(g)||!covers(teamSet,g)))break;matchupVerifiedWeek=w;}
 
 const rowsByTeam=new Map();
 for(const r of rosterRows){if(!r.Abbr)continue; const v={name:r.First+' '+r.Last,first:r.First,last:r.Last,jersey:r['#'],pos:r.Pos,ovr:numeric(r.OVR),dev:r['Dev Trait'],rookie:r.Rookie==='Yes'};const a=rowsByTeam.get(r.Abbr)||[];a.push(v);rowsByTeam.set(r.Abbr,a);}
 const findFull=(team,short)=>{const a=(rowsByTeam.get(team)||[]).filter(p=>norm(p.first[0]+'.'+p.last)===norm(short));return a.length===1?a[0].name:short;};
 const statCache={};
 function totals(cat){
 if(statCache[cat])return statCache[cat];
 const entries=packets.filter(p=>new RegExp('/week/reg/\\d+/'+cat+'$').test(p.route)).flatMap(p=>list(p)).filter(x=>x.seasonIndex===season);
 // Latest unique player/game rows, then accumulate season totals over actually played games.
 const byGame=new Map(entries.filter(x=>x.scheduleId!==undefined&&x.rosterId!==undefined).map(x=>[x.scheduleId+':'+x.rosterId,x]));const totals=new Map();
 for(const r of byGame.values()){const g=ss.find(x=>x.scheduleId===r.scheduleId);if(!g||!completed(g)||!verifiedWeek||g.weekIndex+1>verifiedWeek)continue;const key=String(r.rosterId),team=byId.get(String(r.teamId))?.abbrName;if(!team)continue;let o=totals.get(key)||{name:findFull(team,r.fullName),abbrName:team,rosterId:r.rosterId,stats:{},games:0};o.games++;o.abbrName=team;o.name=findFull(team,r.fullName);for(const [k,v] of Object.entries(r))if(/^(pass|rush|rec|def)/.test(k)&&typeof v==='number'&&!/(Pct|PerGame|PerAtt|PerCatch|Rating|Longest)$/.test(k))o.stats[k]=(o.stats[k]||0)+v;totals.set(key,o);}
 return statCache[cat]=[...totals.values()];}
 const leaderCards=METRICS.map(([cat,key,title,unit])=>{const a=totals(cat).filter(x=>Number.isFinite(x.stats[key])&&x.stats[key]>0).sort((a,b)=>b.stats[key]-a.stats[key]||a.name.localeCompare(b.name));const max=a[0]?.stats[key];return {title,unit,category:cat,key,leaders:a.filter(x=>x.stats[key]===max),next:a.filter(x=>x.stats[key]!==max).slice(0,3).map(x=>({...x,rank:1+a.filter(y=>y.stats[key]>x.stats[key]).length}))};});
 const playoff=['AFC','NFC'].map(conf=>({conf,teams:standing.filter(x=>x.conferenceName===conf&&numeric(x.seed)>=1&&numeric(x.seed)<=7).sort((a,b)=>a.seed-b.seed).map(s=>({seed:s.seed,division:s.divisionName.split(' ').at(-1),name:byId.get(String(s.teamId))?.displayName,abbr:byId.get(String(s.teamId))?.abbrName,wins:s.totalWins,losses:s.totalLosses,ties:s.totalTies||0}))}));
 function teamView(teamId){const t=byId.get(String(teamId)),s=standings.get(String(teamId));if(!t||!s)throw Error('Matchup team missing');const roster=rowsByTeam.get(t.abbrName)||[];
 const byPosition=(positions)=>roster.filter(r=>positions.includes(r.pos)).sort((a,b)=>(b.ovr??-1)-(a.ovr??-1)||a.name.localeCompare(b.name))[0]||null;
 const positions=[['QB',['QB']],['HB',['HB']],['WR',['WR']],['TE',['TE']],['LT',['LT']],['G',['LG','RG']],['C',['C']],['RT',['RT']],['EDGE',['LEDG','REDG']],['DT',['DT']],['MIKE',['MIKE']],['WILL',['WILL']],['SAM',['SAM']],['CB',['CB']],['FS',['FS']],['SS',['SS']]].map(([label,poss])=>({label,player:byPosition(poss)}));
 const teamGames=ss.filter(g=>completed(g)&&[String(g.homeTeamId),String(g.awayTeamId)].includes(String(teamId))),teamStats=packets.filter(p=>/\/week\/reg\/\d+\/team$/.test(p.route)).flatMap(p=>list(p)).filter(r=>String(r.teamId)===String(teamId)&&teamGames.some(g=>g.scheduleId===r.scheduleId&&matchupVerifiedWeek&&g.weekIndex+1<=matchupVerifiedWeek));const stats={};for(const r of new Map(teamStats.map(r=>[r.scheduleId,r])).values()){for(const k of ['offTotalYds','offPassYds','offRushYds','defTotalYds','defSacks','defIntsRec','off3rdDownAtt','off3rdDownConv','offRedZones','offRedZoneTDs','offRedZoneFGs','penalties','penaltyYds'])if(numeric(r[k])!==null)stats[k]=(stats[k]||0)+Number(r[k]);}
 const devs={};for(const r of roster)devs[r.dev]=(devs[r.dev]||0)+1;
 const qb=byPosition(['QB']),def=byPosition(['CB'])||byPosition(['FS','SS','MIKE','WILL','SAM','LEDG','REDG','DT']);const core=[byPosition(['LT','RT','LG','RG','C']),byPosition(['CB','FS','SS']),byPosition(['LEDG','REDG','DT'])].filter(Boolean);
 return {abbr:t.abbrName,city:t.cityName,name:t.displayName,ovr:t.ovrRating,injuries:t.injuryCount,wins:s.totalWins,losses:s.totalLosses,ties:s.totalTies||0,capAvailable:s.capAvailable,capSpent:s.capSpent,capRoom:s.capRoom,offRank:s.offTotalYdsRank,defRank:s.defTotalYdsRank,pf:s.ptsFor,pa:s.ptsAgainst,rosterCount:roster.length,rookies:roster.filter(p=>p.rookie).length,devs,positions,featured:[qb,def].filter(Boolean).map(p=>{const cat=p.pos==='QB'?'passing':'defense';let a=totals(cat).find(x=>x.abbrName===t.abbrName&&norm(x.name)===norm(p.name));return {...p,stats:a?.stats||{}};}),core,stats,statGames:teamStats.length,completedGames:teamGames.length};}
 const summarize=g=>{if(!g)return null;const home=String(g.homeTeamId)===id;return {week:g.weekIndex+1,home,opponent:byId.get(String(home?g.awayTeamId:g.homeTeamId))?.abbrName,teamScore:home?g.homeScore:g.awayScore,opponentScore:home?g.awayScore:g.homeScore,completed:completed(g)};};
 return {verifiedWeek,matchupVerifiedWeek,season:standing.find(x=>x.teamId===ownTeam.teamId)?.calendarYear||null,week,own:teamView(id),away:teamView(active.awayTeamId),home:teamView(active.homeTeamId),last:summarize(final),next:summarize(next),active:summarize(active),leaders:leaderCards,playoff,rosterAvailable:rosterRows.length>0,loadedWeeks:[...new Set(ss.map(x=>x.weekIndex+1))].sort((a,b)=>a-b),updatedAt:packets.map(p=>p.receivedAt).filter(Boolean).sort().at(-1)};
}
module.exports={parseCsv,validateRoster,readPackets,buildModel,METRICS,norm};
