// Read-only specialist NHL adapter; no production receiver or Worker deployment.
const ESPN='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=';
const NHL='https://api-web.nhle.com/v1/';
const aliases={LA:'LAK',SJ:'SJS',TB:'TBL',NJ:'NJD',WAS:'WSH',MON:'MTL',UTAH:'UTA',VEG:'VGK',PHO:'ARI',CLB:'CBJ',CAL:'CGY',WIN:'WPG'};
export const norm=x=>{const k=String(x??'').toUpperCase();return aliases[k]||k};
const validEspn=x=>/^\d{5,15}$/.test(String(x));
const validNhl=x=>/^20\d{8}$/.test(String(x));
const day=ms=>new Date(ms).toISOString().slice(0,10);
export function identity(summary,event){
 const c=summary?.header?.competitions?.[0],teams=c?.competitors||[];
 const away=norm(teams.find(t=>t.homeAway==='away')?.team?.abbreviation);
 const home=norm(teams.find(t=>t.homeAway==='home')?.team?.abbreviation);
 const start=Date.parse(c?.date);
 if(String(summary?.header?.id)!==String(event)||!away||!home||away===home||!Number.isFinite(start))throw Error('ESPN game identity unavailable');
 return {away,home,start};
}
export function matchGame(schedule,expected){
 const games=(schedule?.gameWeek||[]).flatMap(d=>d.games||[]);
 const matched=new Map();
 for(const g of games){
  if(validNhl(g.id)&&norm(g.awayTeam?.abbrev)===expected.away&&norm(g.homeTeam?.abbrev)===expected.home&&Math.abs(Date.parse(g.startTimeUTC)-expected.start)<=7200000)matched.set(String(g.id),g);
 }
 if(matched.size!==1)throw Error('NHL game match is missing or ambiguous');
 return [...matched.keys()][0];
}
export function validateBundle(bundle,id,expected){
 const {play,box,rail}=bundle;
 if(String(play?.id)!==id||String(box?.id)!==id||!Array.isArray(play?.plays)||!box?.playerByGameStats||!Array.isArray(rail?.teamGameStats))throw Error('Official bundle invalid');
 const away=norm(play.awayTeam?.abbrev),home=norm(play.homeTeam?.abbrev);
 if(!away||!home||away===home||norm(box.awayTeam?.abbrev)!==away||norm(box.homeTeam?.abbrev)!==home)throw Error('Official team mismatch');
 if(expected&&(away!==expected.away||home!==expected.home||Math.abs(Date.parse(play.startTimeUTC)-expected.start)>7200000||!Number.isFinite(Date.parse(play.startTimeUTC))))throw Error('Official game identity mismatch');
 return bundle;
}
export async function bundleForEspn(event,read){
 event=String(event);if(!validEspn(event))throw Error('Invalid ESPN game ID');
 const summary=await read(ESPN+event),expected=identity(summary,event);
 // NHL schedule dates are North American dates, not UTC timestamps.
 // A week starting the previous UTC day includes games on either side of midnight.
 const schedule=await read(NHL+'schedule/'+day(expected.start-86400000));
 const id=matchGame(schedule,expected);
 const [play,box,rail]=await Promise.all(['play-by-play','boxscore','right-rail'].map(p=>read(NHL+'gamecenter/'+id+'/'+p)));
 return {...validateBundle({play,box,rail},id,expected),espnId:event,nhlId:id,source:'nhl-official'};
}
export async function readJson(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
 try{
  const r=await fetch(url,{signal:controller.signal,redirect:'manual',headers:{Accept:'application/json'}});
  if(!r.ok){await r.body?.cancel();throw Error('Upstream HTTP '+r.status);}
  if(!r.headers.get('content-type')?.includes('json')){await r.body?.cancel();throw Error('Upstream non-JSON response');}
  const limit=2500000;
  if(Number(r.headers.get('content-length'))>limit){await r.body?.cancel();throw Error('Source too large');}
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Source too large')}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  return JSON.parse(new TextDecoder().decode(bytes));
 }finally{clearTimeout(timer)}
}
const origin='https://broncos5523.github.io';
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
export function makeWorker(read=readJson){
 return {async fetch(request,env,ctx){
  const url=new URL(request.url),requestOrigin=request.headers.get('origin');
  if(requestOrigin&&requestOrigin!==origin)return json({ok:false,error:'origin_not_allowed'},403);
  if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
  if(url.pathname==='/health')return json({ok:true,service:'nhl-specialist-preview',production:false});
  const m=/^\/espn\/(\d{5,15})$/.exec(url.pathname);
  if(!m)return json({ok:false,error:'invalid_route'},404);
  try{
   const key=new Request(url.origin+url.pathname),cache=typeof caches!=='undefined'?caches.default:null;
   const cached=cache?await cache.match(key):null;
   if(cached){const d=await cached.json();if(d.espnId===m[1]&&Date.now()-d.observedAt>=0&&Date.now()-d.observedAt<10000)return json(d)}
   const d={...await bundleForEspn(m[1],read),observedAt:Date.now()};
   if(cache&&ctx?.waitUntil){const response=new Response(JSON.stringify(d),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=10'}});ctx.waitUntil(cache.put(key,response).catch(()=>{}))}
   return json(d);
  }catch{return json({ok:false,error:'official_nhl_unavailable'},503)}
 }};
}
export default makeWorker();
