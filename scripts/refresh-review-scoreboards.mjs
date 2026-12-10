import fs from 'node:fs';
const paths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba'};
const file='review-data/scoreboards.json';
let previous={leagues:{}};try{previous=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
const stamp=new Date().toISOString();
function day(offset){const d=new Date(Date.now()+offset*86400000);return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d).replace(/-/g,'')}
async function read(path,date,league){
 const url='https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+date+'&limit=300'+(league==='NCAAB'?'&groups=50':league==='NCAAF'?'&groups=80':'');
 const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const d=await r.json();if(!Array.isArray(d.events))throw Error('Invalid scoreboard response');
 return d.events;
}
const result={generatedAt:stamp,source:'ESPN server-fetched scoreboard',leagues:{}};
await Promise.all(Object.entries(paths).map(async ([l,p])=>{
 const end=['NFL','NCAAF'].includes(l)?7:3;
 try{
  const events=await read(p,day(-2)+'-'+day(end),l);
  result.leagues[l]={fetchedAt:stamp,events};console.log(l,events.length,'events');
 }catch(e){
  const old=previous.leagues?.[l];
  if(old&&Array.isArray(old.events))result.leagues[l]={...old,error:String(e.message)};
  else result.leagues[l]={error:String(e.message)};
  console.warn(l,e.message);
 }
}));
const success=Object.values(result.leagues).filter(x=>x.fetchedAt===stamp).length;
if(!success)throw Error('All upstream league feeds failed; previous snapshot retained.');
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync(file,JSON.stringify(result));console.log(success+'/7 current feeds');
