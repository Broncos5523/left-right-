'use strict';
// Pure calculations shared by the controller and its verification suite.
// A missing observation never becomes zero. Estimates are explicitly named.
(function(root){
  const number=v=>v==null||typeof v==='boolean'||String(v).trim()===''?null:Number.isFinite(Number(v))?Number(v):null;
  const ratio=(a,b)=>a!==null&&b!==null&&b>0?a/b:null;
  const complete=(xs,fn)=>xs.every(x=>number(x)!==null)?fn(...xs.map(number)):null;
  function countingTotals(seasons){
    const names={points:'totalpoints',totalpoints:'totalpoints',rebounds:'totalrebounds',totalrebounds:'totalrebounds',assists:'totalassists',totalassists:'totalassists',steals:'totalsteals',totalsteals:'totalsteals',blocks:'totalblocks',totalblocks:'totalblocks',turnovers:'totalturnovers',totalturnovers:'totalturnovers',offensiverebounds:'offensiverebounds',defensiverebounds:'defensiverebounds',fouls:'fouls'};
    const pairs={fieldgoalsmadefieldgoalsattempted:['fgm','fga'],threepointfieldgoalsmadethreepointfieldgoalsattempted:['fg3m','fg3a'],freethrowsmadefreethrowsattempted:['ftm','fta']};
    const rows=seasons.map(r=>{const out={};for(const [key,value]of Object.entries(r.stats||{})){const [category,raw]=key.split(':');const field=String(raw||'').toLowerCase().replace(/[^a-z]/g,'');if(field==='gamesplayed'){out.gamesplayed=number(value);continue}if(category.toLowerCase()!=='totals')continue;if(names[field])out[names[field]]=number(value);if(pairs[field]){const match=String(value??'').match(/^\s*(\d+)\s*[-/]\s*(\d+)\s*$/),[made,attempts]=pairs[field];if(match&&+match[1]<=+match[2]){out[made]=+match[1];out[attempts]=+match[2]}else out[made]=out[attempts]=null}}return out});
    return Object.fromEntries([...new Set(rows.flatMap(Object.keys))].sort().map(k=>[k,rows.every(r=>number(r[k])!==null)?rows.reduce((sum,r)=>sum+r[k],0):null]));
  }
  function basketball(a,b){
    const one=(s,o)=>{
      const efg=complete([s.fgm,s.threeMade,s.fga],(fg,t,att)=>ratio(fg+.5*t,att));
      const ts=complete([s.pts,s.fga,s.fta],(p,f,a)=>ratio(p,2*(f+.44*a)));
      const possessions=complete([s.fga,s.orb,s.tov,s.fta],(f,o,t,a)=>f-o+t+.44*a);
      return {efg,ts,possessions,threeRate:ratio(number(s.threeAtt),number(s.fga)),
        turnoverRate:complete([s.tov,s.fga,s.fta],(t,f,a)=>ratio(t,f+.44*a+t)),
        offensiveReboundRate:complete([s.orb,o.drb],(r,d)=>ratio(r,r+d)),
        freeThrowRate:ratio(number(s.ftm),number(s.fga))};
    };
    const x=one(a,b),y=one(b,a),poss=complete([x.possessions,y.possessions],(a,b)=>(a+b)/2);
    return [{...x,offensiveRating:complete([a.pts,poss],(p,n)=>n>0?100*p/n:null)},{...y,offensiveRating:complete([b.pts,poss],(p,n)=>n>0?100*p/n:null)}];
  }
  function football(plays){
    const valid=plays.filter(p=>number(p.y)!==null&&number(p.down)!==null&&number(p.dist)>0);
    const success=p=>p.y>=(p.down===1?.4:p.down===2?.6:1)*p.dist;
    return {observed:valid.length,successes:valid.filter(success).length,
      successRate:valid.length?valid.filter(success).length/valid.length:null,
      distance:['short','medium','long'].map((name,i)=>{const rows=valid.filter(p=>i===0?p.dist<=3:i===1?p.dist>3&&p.dist<=7:p.dist>7);return {name,plays:rows.length,passRate:rows.length?rows.filter(p=>p.kind==='pass').length/rows.length:null,yardsPerPlay:rows.length?rows.reduce((s,p)=>s+p.y,0)/rows.length:null};})};
  }
  function hockey(bundle){
    const p=bundle.play||{},ids=[p.awayTeam?.id,p.homeTeam?.id].map(String),roster=new Map((p.rosterSpots||[]).map(x=>[String(x.playerId),ids.indexOf(String(x.teamId))]));
    const result={attempts:[0,0],unblocked:[0,0],takeaways:[0,0],giveaways:[0,0],zones:[0,0,0],mapped:0,shots:[],powerPlayAttempts:[0,0],powerPlayUnknown:0,duplicates:0};
    const seen=new Set();
    for(const v of p.plays||[]){
      if(v.periodDescriptor?.periodType==='SO')continue;
      if(v.eventId!=null){const id=String(v.eventId);if(seen.has(id)){result.duplicates++;continue}seen.add(id)}
      const d=v.details||{},k=v.typeDescKey,owner=ids.indexOf(String(d.eventOwnerTeamId));
      if(owner>=0&&k==='takeaway')result.takeaways[owner]++;
      if(owner>=0&&k==='giveaway')result.giveaways[owner]++;
      const rawX=number(d.xCoord),rawY=number(d.yCoord),dir=v.homeTeamDefendingSide;
      const oriented=rawX!==null&&rawY!==null&&Math.abs(rawX)<=100&&Math.abs(rawY)<=42.5&&['left','right'].includes(dir);
      const x=oriented?rawX*(dir==='left'?1:-1):null,y=oriented?rawY*(dir==='left'?1:-1):null;
      if(oriented&&['goal','shot-on-goal','missed-shot','blocked-shot','hit','giveaway','takeaway','faceoff'].includes(k)){result.zones[x<-25?0:x>25?2:1]++;result.mapped++}
      if(!['goal','shot-on-goal','missed-shot','blocked-shot'].includes(k))continue;
      let side=roster.get(String(d.shootingPlayerId??d.scoringPlayerId));
      if(side==null||side<0)side=k==='blocked-shot'&&owner>=0?1-owner:owner;
      if(side<0)continue;
      result.attempts[side]++;if(k!=='blocked-shot')result.unblocked[side]++;
      const sc=String(v.situationCode||'');
      if(/^[01][3-6][3-6][01]$/.test(sc)){if(sc[0]==='1'&&sc[3]==='1'&&Number(sc[1+side])>Number(sc[2-side]))result.powerPlayAttempts[side]++}else result.powerPlayUnknown++;
      result.shots.push({eventId:v.eventId,side,x:oriented?x:rawX,y:oriented?y:rawY,oriented,event:k,playerId:d.shootingPlayerId??d.scoringPlayerId,shotType:d.shotType});
    }
    const share=a=>a[0]+a[1]>0?a.map(x=>x/(a[0]+a[1])):[null,null];
    return {...result,corsi:share(result.attempts),fenwick:share(result.unblocked),zoneShare:result.mapped?result.zones.map(x=>x/result.mapped):[null,null,null],battle:result.takeaways.map((x,i)=>ratio(x,x+result.giveaways[i]))};
  }
  function dedupeHits(hits){return [...new Map(hits.map(x=>[[x.provider,x.league,x.kind,x.id].join(':'),x])).values()]}
  const api={countingTotals,number,ratio,basketball,football,hockey,dedupeHits};
  root.MCSBMetrics=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
