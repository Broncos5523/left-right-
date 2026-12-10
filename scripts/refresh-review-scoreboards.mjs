import fs from 'node:fs';
const paths={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba'};
const file='review-data/scoreboards.json';
let previous={leagues:{}};try{previous=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
const stamp=new Date().toISOString();
function day(offset){const d=new Date(Date.now()+offset*86400000);const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+p.month+p.day}
async function read(path,date,league){
 const url='https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+date+'&limit=300'+(league==='NCAAB'?'&groups=50':league==='NCAAF'?'&groups=80':'');
 const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const d=await r.json();if(!Array.isArray(d.events))throw Error('Invalid scoreboard response');
 return d.events;
}
const result={generatedAt:stamp,source:'ESPN server-fetched scoreboard',leagues:{}};
const jobs=Object.entries(paths).flatMap(([l,p])=>Array.from({length:['NFL','NCAAF'].includes(l)?15:6},(_,i)=>{const offset=i-(['NFL','NCAAF'].includes(l)?7:2);return {l,p,offset,date:day(offset)}})).sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset)||a.offset-b.offset);
const byLeague=Object.fromEntries(Object.keys(paths).map(l=>[l,{events:[],ok:[],failed:[]}]));
for(let i=0;i<jobs.length;i+=10)await Promise.all(jobs.slice(i,i+10).map(async j=>{
 const r=byLeague[j.l];try{r.events.push(...await read(j.p,j.date,j.l));r.ok.push(j.date)}catch(e){r.failed.push(j.date);console.warn(j.l,j.date,e.message)}
}));
for(const [l,r] of Object.entries(byLeague)){
 if(r.ok.length){result.leagues[l]={fetchedAt:stamp,events:[...new Map(r.events.map(e=>[e.id,e])).values()],dates:r.ok,missingDates:r.failed};console.log(l,result.leagues[l].events.length,'events',r.ok.length,'dates OK',r.failed.length,'failed')}
 else{const old=previous.leagues?.[l];result.leagues[l]=old&&Array.isArray(old.events)?{...old,error:'All requested dates failed'}:{error:'All requested dates failed'}}
}
const success=Object.values(result.leagues).filter(x=>x.fetchedAt===stamp).length;
if(!success)throw Error('All upstream league feeds failed; previous snapshot retained.');
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync(file,JSON.stringify(result));console.log(success+'/7 current feeds');
