import fs from 'node:fs';
const paths={NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball'};
const file='review-data/college-conferences.json',stamp=new Date().toISOString();
let prior={leagues:{}};try{prior=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
const result={generatedAt:stamp,source:'ESPN sport-specific conference standings',leagues:{}};
function groups(d){
 const out=[];
 function walk(n){const kids=Array.isArray(n?.children)?n.children:[];if(kids.length){kids.forEach(walk);return}
 const rows=n?.standings?.entries;if(!Array.isArray(rows)||!rows.length||!n.name)return;
 const id=String(n.id||n.name),teams=[...new Map(rows.map(r=>r.team).filter(t=>t?.id&&t.displayName).map(t=>[String(t.id),{id:String(t.id),displayName:t.displayName,abbreviation:t.abbreviation,logos:t.logos||[]}])).values()];
 if(teams.length)out.push({id,name:n.name,abbreviation:n.abbreviation||'',logo:n.logos?.find(x=>x.href)?.href||'',teams});
 }walk(d);return out;
}
for(const [l,p] of Object.entries(paths)){
 try{
 const r=await fetch('https://site.api.espn.com/apis/v2/sports/'+p+'/standings',{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const d=await r.json(),conferences=groups(d);if(conferences.length<2)throw Error('No conference breakdown');
 const clean=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 let metadata=[];try{const m=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+p+'/scoreboard/conferences?seasontype=2',{signal:AbortSignal.timeout(15000)});if(m.ok)metadata=(await m.json()).conferences||[]}catch{}
 const flat=metadata.flatMap(x=>[x,...(Array.isArray(x.subGroups)?x.subGroups:[])]);
 const parentByName=c=>flat.find(x=>clean(x.name)===clean(c.name))||flat.find(x=>String(x.groupId)===c.id&&clean(x.name)===clean(c.name))||(/^Sun Belt - /.test(c.name)?flat.find(x=>clean(x.name)==='sunbeltconference'||clean(x.name)==='sunbelt'):null);
 await Promise.all(conferences.map(async c=>{
 const meta=parentByName(c);
 const namedSlugs={'American Conference':['american','american_athletic','aac'],'Coastal Athletic Association':['colonial','coastal_athletic','caa'],'Horizon League':['horizon','horizon_league'],'Mid-American Conference':['mid_american','mac'],'Northeast Conference':['northeast','nec'],'Patriot League':['patriot','patriot_league'],'Summit League':['summit','summit_league'],'United Athletic Conference':['united_athletic','uac']}[c.name]||[];
 const footballNamed=prior.leagues?.NCAAF?.conferences?.find(x=>clean(x.name)===clean(c.name)&&x.logoSource&&x.logo)?.logo;
 const candidates=[meta?.logo,c.logo,footballNamed,...namedSlugs.map(slug=>'https://a.espncdn.com/i/teamlogos/ncaa_conf/sml/trans/'+slug+'.gif')].filter(x=>typeof x==='string'&&/^https:\/\/a\.espncdn\.com\//.test(x));
 c.logo='';c.logoSource='';
 for(const u of candidates){try{const img=await fetch(u,{signal:AbortSignal.timeout(7000)});if(img.ok&&img.headers.get('content-type')?.startsWith('image/')){c.logo=u;c.logoSource=u===meta?.logo||u===c.logo?'ESPN named conference metadata':u===footballNamed?'ESPN same-name football conference':'ESPN name-based logo path';await img.body?.cancel();break}}catch{}}
 }));
 result.leagues[l]={fetchedAt:stamp,season:d.season?.year||null,conferences};console.log(l,conferences.length,'conferences',conferences.reduce((a,c)=>a+c.teams.length,0),'team memberships',conferences.filter(c=>c.logo).length,'verified logos');
 }catch(e){console.warn(l,e.message);result.leagues[l]=prior.leagues?.[l]?{...prior.leagues[l],error:e.message}:{error:e.message}}
}
if(!Object.values(result.leagues).some(x=>x.fetchedAt===stamp))throw Error('Neither college conference directory available');
fs.mkdirSync('review-data',{recursive:true});fs.writeFileSync(file,JSON.stringify(result));
