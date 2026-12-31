'use strict';
const fs=require('node:fs'),path=require('node:path');
const {parseCsv,validateRoster}=require('./franchise-model.cjs');
const downloads=['rosters','schedule','standings','stats-weekly','stats-season'];
function baseFromLink(link){
 const u=new URL(String(link).trim());
 if(u.protocol!=='https:'||u.hostname!=='maddengm.com'||u.username||u.password||u.port||u.search||u.hash||!/^\/wp-json\/maddenscout\/v1\/league\/[a-zA-Z0-9]+\/export\/rosters\.csv$/.test(u.pathname))throw Error('Expected Madden GM roster download link');
 return u.href.slice(0,-'rosters.csv'.length);
}
async function fetchText(url,fetcher=fetch){const resp=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Accept':'text/csv'}});if(!resp.ok)throw Error('Download unavailable');const max=10*1024*1024;const length=Number(resp.headers.get('content-length'));if(length>max)throw Error('Download too large');const reader=resp.body.getReader();let parts=[],size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Download too large')}parts.push(Buffer.from(value))}return Buffer.concat(parts).toString('utf8')}
function validateSet(csvs){
 const roster=validateRoster(csvs.rosters),schedule=parseCsv(csvs.schedule),standings=parseCsv(csvs.standings);const teams=new Set(roster.filter(r=>r.Abbr).map(r=>r.Abbr));
 if(standings.length!==32||new Set(standings.map(r=>r.Abbr)).size!==32||standings.some(r=>!teams.has(r.Abbr)||!['AFC','NFC'].includes(r.Conference)||!/^\d+$/.test(r.W)||!/^\d+$/.test(r.L)||!/^\d+$/.test(r.Seed)))throw Error('Invalid standings CSV');
 const regular=schedule.filter(r=>r.Stage==='Regular'&&/^Week \d+$/.test(r.Week)&&teams.has(r['Away Abbr'])&&teams.has(r['Home Abbr']));
 if(regular.length<250||regular.some(r=>r['Away Abbr']===r['Home Abbr']||r.Status==='Final'&&(!/^\d+$/.test(r['Away Score'])||!/^\d+$/.test(r['Home Score']))))throw Error('Invalid schedule CSV');
 const games=new Set();for(const g of regular){const wk=g.Week;for(const t of [g['Away Abbr'],g['Home Abbr']]){const key=wk+':'+t;if(games.has(key))throw Error('Duplicate schedule slot');games.add(key)}}
 // Require completed schedule and standings to reconcile before presenting as current.
 for(const r of standings){const gs=regular.filter(g=>g.Status==='Final'&&[g['Away Abbr'],g['Home Abbr']].includes(r.Abbr));let w=0,l=0,t=0,pf=0,pa=0;for(const g of gs){const home=g['Home Abbr']===r.Abbr,a=Number(g[home?'Home Score':'Away Score']),b=Number(g[home?'Away Score':'Home Score']);pf+=a;pa+=b;if(a>b)w++;else if(a<b)l++;else t++;}if(w!==Number(r.W)||l!==Number(r.L)||t!==Number(r.T)||pf!==Number(r.PF)||pa!==Number(r.PA))throw Error('Schedule and standings not synchronized; retaining last good refresh');}
 // Provider weekly/season tables can contain preloaded historical or future data. Keep diagnostics only, never publish it as actual franchise statistics.
 return {roster,schedule:regular,standings,receivedAt:new Date().toISOString()};
}
async function refresh(link,root,fetcher){const base=baseFromLink(link),csvs={};for(const n of downloads.slice(0,3))csvs[n]=await fetchText(base+n+'.csv',fetcher);const v=validateSet(csvs);const dest=path.join(root,'gm-snapshot.json'),tmp=dest+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v),{mode:0o600});fs.renameSync(tmp,dest);return v;}
function mergeVerifiedPackets(raw,gm){
 if(!gm)return raw;
 const teamsPacket=raw.filter(p=>p.route.endsWith('/leagueteams')).at(-1);
 const standingsPacket=raw.filter(p=>p.route.endsWith('/standings')).at(-1);
 if(!teamsPacket||!standingsPacket)throw Error('Initial Companion league metadata required');
 const teams=teamsPacket.data.leagueTeamInfoList;const oldStand=standingsPacket.data.teamStandingInfoList;const byAbbr=new Map(teams.map(t=>[t.abbrName,t]));
 const rawGames=raw.filter(p=>/\/week\/reg\/\d+\/schedules$/.test(p.route)).flatMap(p=>p.data.gameScheduleInfoList||[]);
 const currentSeason=rawGames.length?Math.max(...rawGames.map(g=>g.seasonIndex)):0;
 const scheduleByWeek={};
 for(const r of gm.schedule){const week=Number(r.Week.slice(5));let at=byAbbr.get(r['Away Abbr']),ht=byAbbr.get(r['Home Abbr']);if(!at||!ht)continue;
 const old=rawGames.find(g=>g.weekIndex===week-1&&g.awayTeamId===at.teamId&&g.homeTeamId===ht.teamId&&g.seasonIndex===currentSeason);
 if(old&&[2,3].includes(old.status)&&(r.Status!=='Final'||Number(r['Away Score'])!==old.awayScore||Number(r['Home Score'])!==old.homeScore))throw Error('Madden GM final conflicts with Companion export');
 (scheduleByWeek[week]??=[]).push({scheduleId:old?.scheduleId??'gm-'+currentSeason+'-'+week+'-'+at.teamId+'-'+ht.teamId,awayTeamId:at.teamId,homeTeamId:ht.teamId,awayScore:r.Status==='Final'?Number(r['Away Score']):null,homeScore:r.Status==='Final'?Number(r['Home Score']):null,status:r.Status==='Final'?2:1,weekIndex:week-1,seasonIndex:currentSeason,stageIndex:1});}
 const st=gm.standings.map(r=>{const t=byAbbr.get(r.Abbr);const prev=oldStand.find(s=>s.teamId===t.teamId)||{};return {...prev,teamId:t.teamId,conferenceName:r.Conference,divisionName:r.Division,totalWins:Number(r.W),totalLosses:Number(r.L),totalTies:Number(r.T),ptsFor:Number(r.PF),ptsAgainst:Number(r.PA),offTotalYds:Number(r['Off Yds']),defTotalYds:Number(r['Def Yds']),seed:Number(r.Seed)}});
 // Recalculate ranking from reported team yardage; equal totals retain equal ranks.
 for(const s of st){s.offTotalYdsRank=1+st.filter(o=>o.offTotalYds>s.offTotalYds).length;s.defTotalYdsRank=1+st.filter(o=>o.defTotalYds<s.defTotalYds).length;}
 const teamInfo=teams.map(t=>({...t,ovrRating:Number(gm.standings.find(r=>r.Abbr===t.abbrName)?.OVR??t.ovrRating)}));
 const keep=raw.filter(p=>!/\/week\/reg\/\d+\/schedules$/.test(p.route)&&!p.route.endsWith('/leagueteams')&&!p.route.endsWith('/standings'));
 return [...keep,{route:'gm/leagueteams',receivedAt:gm.receivedAt,data:{leagueTeamInfoList:teamInfo}},{route:'gm/standings',receivedAt:gm.receivedAt,data:{teamStandingInfoList:st}},...Object.entries(scheduleByWeek).map(([week,v])=>({route:'gm/week/reg/'+week+'/schedules',receivedAt:gm.receivedAt,data:{gameScheduleInfoList:v}}))];
}
module.exports={baseFromLink,fetchText,validateSet,refresh,mergeVerifiedPackets};
