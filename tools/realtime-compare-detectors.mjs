/* Compare the new candidate journal with the existing approved football/NHL extractors.
   Read-only. Candidate disagreements are evidence, not proof that either detector is right. */
import vm from 'node:vm';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const ctx=vm.createContext({console});
for(const name of ['touchdown-fx-v1.js','nhl-goal-fx-v1.js'])vm.runInContext(fs.readFileSync(name,'utf8'),ctx);
const games=[['nfl','401873109','football/nfl'],['nhl','401892902','hockey/nhl']];
const rows=[];
for(const [league,event,sport] of games){
 try{
  const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+event,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  const summary=await r.json();
  if(String(summary.header?.id)!==event)throw Error('Wrong game');
  const p=spawnSync('python',['-c','import json,sys;from tools.realtime_engine import extract,now_ms;print(json.dumps(extract(sys.argv[1],json.load(sys.stdin),now_ms())))',league],{input:JSON.stringify(summary),encoding:'utf8',maxBuffer:4*1024*1024});
  if(p.status!==0)throw Error(p.stderr||'Python extraction failed');
  const candidate=Object.values(JSON.parse(p.stdout));
  const legacy=league==='nfl'?[...ctx.ManCaveTouchdownFX.extract(summary,league),...ctx.ManCaveFootballTurnoverFX.extract(summary,league)]:ctx.ManCaveNHLGoalFX.read(summary)?.events||[];
  const c=new Map(candidate.map(x=>[x.playId,x])),l=new Map(legacy.map(x=>[String(x.id),x]));
  const brief=x=>({id:x.id||x.playId,kind:x.kind||'goal',team:x.tid||x.teamId,clock:x.clock||x.gameClock});
  const row={league,event,legacy:legacy.map(brief),candidate:candidate.map(brief),legacyOnly:[...l].filter(([id])=>!c.has(id)).map(([,v])=>brief(v)),candidateOnly:[...c].filter(([id])=>!l.has(id)).map(([,v])=>brief(v)),kindDisagreements:[...l].filter(([id,v])=>c.has(id)&&(v.kind||'goal')!==c.get(id).kind).map(([id,v])=>({id,legacy:v.kind||'goal',candidate:c.get(id).kind})),note:'Same snapshot, historical extractor agreement only. Not measured broadcast delay.'};
  rows.push(row);console.log('DETECTOR COMPARISON',JSON.stringify(row));
 }catch(e){rows.push({league,event,error:String(e)});console.log('DETECTOR COMPARISON unavailable',league,String(e))}
}
fs.writeFileSync('realtime-detector-comparison.json',JSON.stringify(rows,null,2));
