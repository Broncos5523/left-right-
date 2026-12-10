import fs from 'node:fs';
const leaguePaths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba'};
const favorites={NFL:'7',NBA:'2',NHL:'1',MLB:'2',NCAAF:'12',NCAAB:'12',WNBA:'5'};
const stamp=new Date().toISOString(),out={generatedAt:stamp,source:'ESPN roster and athlete APIs',leagues:{}};
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function arr(x){return Array.isArray(x)?x:[]}
await Promise.all(Object.entries(leaguePaths).map(async ([l,p])=>{
 const id=favorites[l],entry={teamId:id,roster:[],profileChecks:[]};out.leagues[l]=entry;
 try{
  const d=await get('https://site.api.espn.com/apis/site/v2/sports/'+p+'/teams/'+id+'/roster');
  entry.roster=[...new Map(arr(d.athletes).flatMap(a=>Array.isArray(a.items)?a.items:[a]).filter(a=>a.id&&a.displayName).map(a=>[String(a.id),{id:String(a.id),displayName:a.displayName,position:{abbreviation:a.position?.abbreviation||''}}])).values()];
  entry.fetchedAt=stamp;console.log(l,entry.roster.length,'roster players');
  if(!entry.roster.length)throw Error('No supported roster rows');
  const player=entry.roster[0],root='https://site.web.api.espn.com/apis/common/v3/sports/'+p+'/athletes/'+player.id+'/';
  entry.profileChecks=await Promise.all(['overview','stats','gamelog'].map(async k=>{try{const d=await get(root+k);return {endpoint:k,ok:true,keys:Object.keys(d),categories:arr(d.categories).length,seasonTypes:arr(d.seasonTypes).length,identity:d.athlete?.id||null}}catch(e){return {endpoint:k,ok:false,error:e.message}}}));
  console.log(l,player.displayName,JSON.stringify(entry.profileChecks));
 }catch(e){entry.error=e.message;console.warn(l,e.message)}
}));
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync('review-data/favorite-rosters.json',JSON.stringify(out));
