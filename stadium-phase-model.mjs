// Review-only top-left phase model. Explicit completed state, score, record and verified matchup.
// No production assignments, score invention or recalculating season records.
const txt=v=>typeof v==='string'?v.trim():'';
const score=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v.trim())&&Number.isSafeInteger(Number(v))?Number(v):null;
const colors=v=>typeof v==='string'&&/^[0-9a-f]{6}$/i.test(v)?'#'+v:'#26384a';
export function stadiumPhase(summary,expectedId,league){
 if(!['NFL','NBA'].includes(league)||String(summary?.header?.id)!==String(expectedId))throw Error('Wrong game or league');
 if(!Array.isArray(summary.header.competitions)||summary.header.competitions.length!==1)throw Error('Invalid competition');
 const c=summary.header.competitions[0],source=c?.competitors;
 if(!Array.isArray(source)||source.length!==2)throw Error('Competitors unavailable');
 const bySide=s=>source.find(t=>t?.homeAway===s),away=bySide('away'),home=bySide('home');
 if(!away?.team?.id||!home?.team?.id||String(away.team.id)===String(home.team.id)||!txt(away.team.displayName)||!txt(home.team.displayName))throw Error('Invalid teams');
 const make=t=>{
   const rec=(Array.isArray(t.record)?t.record:Array.isArray(t.records)?t.records:[]).find(r=>r?.type==='total');
   return {id:String(t.team.id),abbr:txt(t.team.abbreviation),name:txt(t.team.displayName),location:txt(t.team.location),nickname:txt(t.team.name),color:colors(t.team.color),accent:colors(t.team.alternateColor||t.team.color),score:score(t.score),record:txt(rec?.summary||rec?.displayValue)||null,reportedWinner:t.winner===true};
 };
 const teams=[make(away),make(home)],status=c.status?.type||{};
 const state=txt(status.state).toLowerCase(),name=txt(status.name).toUpperCase();
 let phase='matchup',winner=null,result=null;
 if(state==='pre'&&!/CANCEL|POSTPON|SUSPEND/.test(name))phase='pregame';
 if(state==='in'&&!/CANCEL|POSTPON|SUSPEND/.test(name))phase='live';
 if(state==='post'&&status.completed===true&&/FINAL|COMPLETE/.test(name)&&!/CANCEL|POSTPON|FORFEIT|SUSPEND/.test(name)&&teams.every(t=>t.score!==null)){
   phase='postgame';
   if(teams[0].score===teams[1].score){if(!teams.some(t=>t.reportedWinner))result='TIE GAME';else result='FINAL SCORE';}
   else{
     const win=teams[0].score>teams[1].score?0:1,explicit=teams.map((t,i)=>t.reportedWinner?i:-1).filter(i=>i!==-1);
     if(explicit.length===0||(explicit.length===1&&explicit[0]===win)){winner=win;result=teams[win].name.toUpperCase()+' WIN';}
     else result='FINAL SCORE';
   }
 }
 const rawPeriod=c.status?.period,period=Number.isInteger(rawPeriod)&&rawPeriod>0?rawPeriod:null;
 const rawClock=txt(c.status?.displayClock);
 const clock=/^(?:\d{1,2}:\d{2}|\d{1,2}\.\d)$/.test(rawClock)?rawClock:null;
 const breakStatus=/HALFTIME/.test(name)?'HALFTIME':/END_PERIOD|END_QUARTER/.test(name)?'END OF QUARTER':null;
 const possId=String(summary.situation?.possession??summary.situation?.possessionId??'');
 const possession=league==='NFL'&&phase==='live'?teams.find(t=>t.id===possId)?.name||null:null;
 return {phase,winner,result,teams,state,period,clock,breakStatus,possession,delayed:/DELAY/.test(name),status:txt(status.shortDetail||status.detail||status.description)};
}
