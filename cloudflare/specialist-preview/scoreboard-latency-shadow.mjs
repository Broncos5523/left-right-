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
 constructor({read,clock=()=>Date.now()}){this.read=read;this.clock=clock;this.game=null;this.day=null;this.packet=null;this.until=0;this.inflight=null;this.reset()}
 reset(){this.previous=null;this.baseline=null;this.observed=new Map();this.matched=new Map();this.lastAt=0;}
 async get(league,event){
  if(!Object.hasOwn(sports,league)||!/^\d{5,15}$/.test(event))throw Error('Invalid game');
  const key=league+':'+event;if(this.game&&this.game!==key)throw Error('Game identity mismatch');this.game=key;
  if(this.inflight)return this.inflight;
  if(this.clock()<this.until){if(this.packet)return this.packet;throw Error('Shadow cooling down')}
  this.inflight=this.poll(league,event).finally(()=>{this.inflight=null});return this.inflight;
 }
 async poll(league,event){
  try{
   const url=base+sports[league],timed=async u=>{const data=await this.read(u);return {data,at:this.clock()}};
   let summary,board;
   if(!this.day){
    summary=await timed(url+'/summary?event='+event);
    const c=summary.data?.header?.competitions?.[0],date=Date.parse(c?.date);
    if(String(summary.data?.header?.id)!==event||!Number.isFinite(date))throw Error('Invalid summary identity');
    // Include adjacent North American calendar dates to cover UTC midnight.
    const day=ms=>new Date(ms).toISOString().slice(0,10).replaceAll('-','');
    this.day=day(date-86400000)+'-'+day(date+86400000);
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
   this.previous={a,b};this.lastAt=now;
   this.packet={ok:true,league,event,state:live?'in':a.state,baseline:!!baseline,observedAt:now,matched:[...this.matched.values()].slice(-40),unmatched:[...this.observed.entries()].filter(([key])=>!this.matched.has(key)).slice(-40).map(([scoreKey,v])=>({scoreKey,...v,verifiedForDisplay:false})),fastEvents:false};
   this.until=now+(live?4000:60000);return this.packet;
  }catch(e){this.packet=null;this.reset();this.until=this.clock()+(/Upstream HTTP (403|429)/.test(String(e?.message))?300000:30000);throw e}
 }
}
