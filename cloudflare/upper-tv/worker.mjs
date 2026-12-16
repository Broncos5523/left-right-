import assets from './assets.mjs';
const sports={nba:'nba',cbb:'mens-college-basketball',wnba:'wnba'};
const json=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function handle(request,fetcher=fetch){
 const u=new URL(request.url);
 if(request.method!=='GET')return json({error:'Read only'},405);
 if(u.pathname==='/health')return json({ok:true,revision:'cb98fe8c334c',service:'upper-basketball'});
 const name=u.pathname.startsWith('/upper-tv/')?u.pathname.slice(10):'';
 if(Object.hasOwn(assets,name))return new Response(assets[name],{headers:{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"frame-ancestors https://broncos5523.github.io 'self'"}});
 const match=/^\/upper-tv\/summary\/(nba|cbb|wnba)\/(\d{5,15})$/.exec(u.pathname);
 if(!match||u.search)return json({error:'Unknown route'},404);
 try{
  const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/'+sports[match[1]]+'/summary?event='+match[2],{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000),cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':4,'400-599':0}}});
  if(!r.ok)throw Error('Upstream HTTP '+r.status);
  const raw=await r.text();if(raw.length>2500000)throw Error('Size limit');
  const d=JSON.parse(raw);
  if(String(d?.header?.id)!==match[2]||!Array.isArray(d.header.competitions)||!d.header.competitions.length)throw Error('Wrong event');
  return json(d);
 }catch{return json({error:'Selected game feed unavailable'},503)}
}
export default {fetch(request){return handle(request)}};
