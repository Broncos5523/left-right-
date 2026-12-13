// Read-only score detection timing comparison, never a source of live FX.
const sports={nfl:'football/nfl',cfb:'football/college-football',nba:'basketball/nba',cbb:'basketball/mens-college-basketball',wnba:'basketball/wnba',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const base='https://site.api.espn.com/apis/site/v2/sports/';
function scoreState(comp,event){
 if(!comp||String(comp.id)!==event||!['pre','in','post'].includes(comp.status?.type?.state)||comp.competitors?.length!==2)throw Error('Invalid scoreboard competition');
 const pairs=comp.competitors.map(t=>[String(t.team?.id||''),t.score==null||t.score===''?NaN:Number(t.score)]);
 if(pairs.some(([id,n])=>!/^\d+$/.test(id)||!Number.isSafeInteger(n)||n<0)||pairs[0][0]===pairs[1][0])throw Error('Invalid scoreboard score');
 pairs.sort((a,b)=>a[0].localeCompare(b[0]));
 return {state:comp.status.type.state,teams:pairs.map(x=>x[0]).join(':'),scores:pairs.map(x=>x[1]),key:pairs.map(x=>x.join(':')).join('|')};
}
export class ScoreboardLatencyShadow{
 constructor({read,clock=()=>Date.now()}){this.read=read;this.clock=clock;this.game=null;this.day=null;this.packet=null;this.until=0;this.inflight=null;this.failureCode='unknown';this.reset()}
 reset(){this.previous=null;this.baseline=null;this.observed=new Map();this.matched=new Map();this.lastAt=0;}
 async get(league,event){
  if(!Object.hasOwn(sports,league)||!/^\d{5,15}$/.test(event))throw Error('Invalid game');
  const key=league+':'+event;if(this.game&&this.game!==key)throw Error('Game identity mismatch');this.game=key;
  if(this.inflight)return this.inflight;
  if(this.clock()<this.until){if(this.packet)return this.packet;throw Object.assign(Error('Shadow cooling down'),{shadowCode:this.failureCode})}
  this.inflight=this.poll(league,event).finally(()=>{this.inflight=null});return this.inflight;
 }
 async poll(league,event){
  try{
   const url=base+sports[league],timed=async u=>{try{const data=await this.read(u);return {data,at:this.clock()}}catch(e){const stage=u.includes('/summary?')?'summary':'alternative',message=String(e?.message||''),http=/Upstream HTTP (\d{3})/.exec(message);const reason=http?'http_'+http[1]:/size/i.test(message)?'size_limit':/identity|matchup|team|ambiguous/i.test(message)?'identity':/abort|timeout/i.test(message)?'timeout':'request_failed';throw Object.assign(e,{shadowCode:stage+'_'+reason})}};
   let summary,board;
   if(!this.day){
    summary=await timed(url+'/summary?event='+event);
    const c=summary.data?.header?.competitions?.[0],date=Date.parse(c?.date);
    if(String(summary.data?.header?.id)!==event||!Number.isFinite(date))throw Error('Invalid summary identity');
    // ESPN scoreboard dates use the North American sports calendar. Fetch one
    // date, rather than a three-day high-volume scoreboard response.
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date));
    const part=k=>parts.find(x=>x.type===k)?.value;this.day=part('year')+part('month')+part('day');
    board=await timed(url+'/scoreboard?dates='+this.day+'&limit=1000');
   }else [summary,board]=await Promise.all([timed(url+'/summary?event='+event),timed(url+'/scoreboard?dates='+this.day+'&limit=1000')]);
   if(String(summary.data?.header?.id)!==event)throw Error('Wrong summary');
   const games=(board.data?.events||[]).filter(g=>String(g.id)===event);
   if(games.length!==1)throw Error('Scoreboard game missing or ambiguous');
   const a=scoreState(summary.data.header.competitions?.[0],event),b=scoreState(games[0].competitions?.[0],event),now=this.clock();
   if(a.teams!==b.teams||this.previous&&a.teams!==this.previous.a.teams)throw Error('Team mismatch');
   const live=a.state==='in'&&b.state==='in';
   const corrected=this.previous&&[a,b].some((s,i)=>s.scores.some((n,j)=>n<[this.previous.a,this.previous.b][i].scores[j]));
   const baseline=!this.baseline||!live||corrected||now-this.lastAt>30000;
   if(baseline){this.reset();this.baseline=live?new Set([a.key,b.key]):null;}
   else for(const [name,state,at] of [['summary',a,summary.at],['scoreboard',b,board.at]]){
    if(this.baseline.has(state.key))continue;
    let entry=this.observed.get(state.key);if(!entry){entry={scores:state.scores};this.observed.set(state.key,entry)}
    if(entry[name+'At']===undefined)entry[name+'At']=at;
    if(Number.isFinite(entry.summaryAt)&&Number.isFinite(entry.scoreboardAt)&&!this.matched.has(state.key)){
     this.matched.set(state.key,{scoreKey:state.key,...entry,scoreboardLeadMs:entry.summaryAt-entry.scoreboardAt,verifiedForDisplay:false});
    }
   }
   // Score-only diagnostic candidate. Never infer a player, shot type or takeover.
   // A baseline, correction, conflicting team scores or stale report cannot qualify.
   const entry=this.observed.get(b.key);
   const deltas=b.scores.map((n,i)=>n-a.scores[i]);
   const candidate=league==='nba'&&!baseline&&live&&entry&&Number.isFinite(entry.scoreboardAt)&&entry.summaryAt===undefined&&now-entry.scoreboardAt<=15000&&deltas.every(n=>n>=0)&&deltas.some(n=>n>0)?{
    scoreKey:b.key,teams:b.teams.split(':'),scoreboardScores:b.scores,summaryScores:a.scores,firstObservedAt:entry.scoreboardAt,expiresAt:entry.scoreboardAt+15000,verifiedForDisplay:false
   }:null;
   this.previous={a,b};this.lastAt=now;
   this.packet={ok:true,league,event,state:live?'in':a.state,baseline:!!baseline,observedAt:now,earlyScoreCandidate:candidate,matched:[...this.matched.values()].slice(-40),unmatched:[...this.observed.entries()].filter(([key])=>!this.matched.has(key)).slice(-40).map(([scoreKey,v])=>({scoreKey,...v,verifiedForDisplay:false})),fastEvents:false};
   this.until=now+(live?4000:60000);return this.packet;
  }catch(e){this.failureCode=e?.shadowCode||(/missing or ambiguous/.test(String(e?.message))?'game_missing':/identity|team|competition|summary/.test(String(e?.message))?'identity':'invalid_source');this.packet=null;this.reset();this.until=this.clock()+(/Upstream HTTP (403|429)/.test(String(e?.message))?300000:30000);throw Object.assign(e,{shadowCode:this.failureCode})}
 }
}
