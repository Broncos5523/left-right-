import fs from 'node:fs';
const leagues={NFL:'football/nfl',NBA:'basketball/nba',NHL:'hockey/nhl',MLB:'baseball/mlb',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba'};
const out='review-data/team-directory.json',stamp=new Date().toISOString();
let previous={leagues:{}};try{previous=JSON.parse(fs.readFileSync(out,'utf8'))}catch{}
const result={generatedAt:stamp,source:'ESPN team directory',leagues:{}};
for(const [league,p] of Object.entries(leagues)){
 const root='https://site.api.espn.com/apis/site/v2/sports/'+p+'/teams';
 let lastError='';
 for(const suffix of ['?limit=500','?limit=250','']){
  try{
   const r=await fetch(root+suffix,{signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const d=await r.json(),teams=(d.sports||[]).flatMap(x=>x.leagues||[]).flatMap(x=>x.teams||[]).map(x=>x.team).filter(t=>t?.id&&t.displayName).map(t=>({id:String(t.id),displayName:t.displayName,name:t.name,abbreviation:t.abbreviation,location:t.location,logos:t.logos?.map(x=>({href:x.href}))||[]}));
   if(!teams.length)throw Error('Empty directory');
   result.leagues[league]={fetchedAt:stamp,teams,request:suffix||'default',limited:suffix===''};
   console.log(league,teams.length,'teams',suffix||'default');break;
  }catch(e){lastError=e.message;console.warn(league,suffix||'default',lastError)}
 }
 if(!result.leagues[league])result.leagues[league]=previous.leagues?.[league]?{...previous.leagues[league],error:lastError}:{error:lastError};
}
if(!Object.values(result.leagues).some(x=>x.fetchedAt===stamp))throw Error('All directories failed');
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync(out,JSON.stringify(result));
