// Bounded read-only timing audit. No production, Firebase or television writes.
import fs from 'node:fs/promises';
import {sampleCore,CorePlayCache} from '../cloudflare/specialist-preview/core-shadow.mjs';
import {ConfirmationLedger} from '../cloudflare/specialist-preview/core-confirm.mjs';
import {BasketShadowLedger} from '../cloudflare/specialist-preview/core-score-gate.mjs';
const SPORTS={nba:'basketball',nfl:'football'};
const requested=process.env.AUDIT_LEAGUE||'auto',eventInput=process.env.AUDIT_EVENT||'';
const duration=Math.max(15,Math.min(180,Number(process.env.AUDIT_SECONDS)||90))*1000;
const interval=4000,site='https://site.api.espn.com/apis/site/v2/sports/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function read(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(7000),redirect:'manual',headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const raw=await r.text();if(raw.length>8000000)throw Error('Response limit exceeded');
 return JSON.parse(raw);
}
async function findGame(){
 if(requested!=='auto'&&!Object.hasOwn(SPORTS,requested))throw Error('Invalid league');
 if(eventInput){if(requested==='auto'||!/^\d{5,15}$/.test(eventInput))throw Error('Invalid explicit game');return {league:requested,event:eventInput};}
 for(const league of requested==='auto'?Object.keys(SPORTS):[requested]){
  const board=await read(site+SPORTS[league]+'/'+league+'/scoreboard');
  const game=(board.events||[]).find(e=>e.status?.type?.state==='in'&&/^\d{5,15}$/.test(String(e.id)));
  if(game)return {league,event:String(game.id)};
 }
 return null;
}
const report={status:'not-started',intervalMs:interval,matched:[],conflicts:[],samples:[],scoreboardCorroborated:[],caveat:'Runner-observed arrival; not TV latency or a guarantee of source lead. Sampling window and response time affect precision.'};
try{
 const game=await findGame();
 if(!game){report.status='no-live-game';console.log('No live NBA/NFL game selected. No speed claim.');}
 else{
  Object.assign(report,game);
  const url=site+SPORTS[game.league]+'/'+game.league+'/summary?event='+game.event;
  const initial=await read(url);
  if(String(initial.header?.id)!==game.event)throw Error('Wrong game');
  if(initial.header?.competitions?.[0]?.status?.type?.state!=='in'){report.status='not-live';}
  else{
   const ledger=new ConfirmationLedger(),basketLedger=new BasketShadowLedger(),cache=new CorePlayCache(),end=Date.now()+duration;
   const scoreboardUrl=site+SPORTS[game.league]+'/'+game.league+'/scoreboard';
   report.status='completed';
   while(Date.now()<end){
    const start=Date.now();
    const timed=async fn=>{const at=Date.now();const data=await fn();return {data,at:Date.now(),rttMs:Date.now()-at};};
    const [a,b,c]=await Promise.allSettled([timed(()=>sampleCore(game.league,game.event,read,{limit:8,cache})),timed(()=>read(url)),...(game.league==='nba'?[timed(()=>read(scoreboardUrl))]:[])]);
    if(a.status==='fulfilled'&&b.status==='fulfilled'){
     const core=a.value,summary=b.value;
     if(summary.data.header?.competitions?.[0]?.status?.type?.state!=='in')break;
     try{
      const observed=ledger.observe(core.data,summary.data,Date.now(),{coreAt:core.at,summaryAt:summary.at});
      report.matched.push(...observed.matched);report.conflicts.push(...observed.conflicts);
      if(game.league==='nba'){
       if(c?.status==='fulfilled')report.scoreboardCorroborated.push(...basketLedger.observe(game.event,core.data.plays,c.value.data,Date.now(),{coreAt:core.at,scoreboardAt:c.value.at}));
       else basketLedger.reset();
      }
      report.samples.push({at:start,coreRttMs:core.rttMs,summaryRttMs:summary.rttMs,scoreboardRttMs:c?.status==='fulfilled'?c.value.rttMs:null,baseline:observed.baseline});
     }catch(e){ledger.outage();basketLedger.reset();cache.clear();report.samples.push({at:start,error:String(e).slice(0,200)});}
    }else{ledger.outage();basketLedger.reset();cache.clear();report.samples.push({at:start,error:[a,b].filter(x=>x.status==='rejected').map(x=>String(x.reason).slice(0,200))});}
    await sleep(Math.max(0,Math.min(interval-(Date.now()-start),end-Date.now())));
   }
  }
 }
}catch(e){report.status='error';report.error=String(e).slice(0,300);}
const values=report.matched.map(m=>m.observedLeadMs).sort((a,b)=>a-b);
report.medianObservedLeadMs=values.length?(values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2:null;
report.coreFirst=values.filter(v=>v>0).length;report.summaryFirst=values.filter(v=>v<0).length;
const summaryMatches=new Map(report.matched.map(m=>[m.id,m]));
report.corroboratedCompared=report.scoreboardCorroborated.flatMap(e=>{const m=summaryMatches.get(e.id);return m?[{id:e.id,confirmationLeadMs:m.summaryObservedAt-e.corroboratedAt,coreLeadMs:m.observedLeadMs}]:[]});
const confirmed=report.corroboratedCompared.map(m=>m.confirmationLeadMs).sort((a,b)=>a-b);
report.medianConfirmationLeadMs=confirmed.length?(confirmed[Math.floor((confirmed.length-1)/2)]+confirmed[Math.floor(confirmed.length/2)])/2:null;
await fs.writeFile('core-live-shadow-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({status:report.status,league:report.league,event:report.event,samples:report.samples.length,matched:values.length,coreFirst:report.coreFirst,summaryFirst:report.summaryFirst,medianObservedLeadMs:report.medianObservedLeadMs,scoreboardCorroborated:report.scoreboardCorroborated.length,corroboratedCompared:confirmed.length,medianConfirmationLeadMs:report.medianConfirmationLeadMs,error:report.error}));
if(report.status==='error')process.exitCode=1;
