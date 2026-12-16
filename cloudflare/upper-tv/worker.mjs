import assets from './assets.mjs';
const sports={nba:'nba',cbb:'mens-college-basketball',wnba:'wnba'};
const json=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'https://broncos5523.github.io'}});
export async function handle(request,fetcher=fetch){
 const u=new URL(request.url);
 if(request.method!=='GET')return json({error:'Read only'},405);
 if(u.pathname==='/health')return json({ok:true,revision:'cb98fe8c334c',service:'upper-basketball'});
 const name=u.pathname.startsWith('/upper-tv/')?u.pathname.slice(10):'';
 if(Object.hasOwn(assets,name))return new Response(assets[name],{headers:{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"frame-ancestors https://broncos5523.github.io 'self'"}});
 const match=/^\/upper-tv\/summary\/(nba|cbb|wnba)\/(\d{5,15})$/.exec(u.pathname);
 const callback=u.searchParams.get('callback');
 if(!match||(u.search&&(!/^__upperSummary_[a-z0-9]{1,48}$/.test(callback||'')||[...u.searchParams.keys()].length!==1)))return json({error:'Unknown route'},404);
 const result=(d,status=200)=>callback?new Response(callback+'('+JSON.stringify(d).replace(/</g,'\\u003c')+');',{status:200,headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}):json(d,status);
 const [_,league,id]=match,slug=sports[league];
 const sources=[
  ['espn-summary','https://site.api.espn.com/apis/site/v2/sports/basketball/'+slug+'/summary?event='+id],
  ['room-feed','https://man-cave-room-feed.broncos5523.workers.dev/feed/'+league+'/'+id+'?since=0'],
  ['espn-cdn','https://cdn.espn.com/core/'+slug+'/playbyplay?gameId='+id+'&xhr=1']
 ];
 const failures=[];
 for(const [source,url] of sources){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),3500);
  try{
   const r=await fetcher(url,{headers:{Accept:'application/json'},redirect:'manual',signal:controller.signal});
   if(!r.ok)throw Error('HTTP-'+r.status);
   if(Number(r.headers.get('content-length'))>8000000)throw Error('size');
   const raw=await r.text();if(raw.length>8000000)throw Error('size');
   let d=JSON.parse(raw);
   if(source==='room-feed'){
    const p=d,record=p.snapshots?.find(s=>s.seq===p.latestSeq);
    if(p.ok!==true||p.league!==league||String(p.event)!==id||!record||!Number.isFinite(p.serverNow)||!Number.isFinite(p.snapshotValidatedAt)||p.snapshotValidatedAt>p.serverNow+5000||p.serverNow-p.snapshotValidatedAt>(record.summary?.header?.competitions?.[0]?.status?.type?.state==='in'?15000:90000))throw Error('snapshot-invalid');
    d=record.summary;
   }else if(source==='espn-cdn')d=d.gamepackageJSON||d.gamePackage||d;
   if(String(d?.header?.id)!==id||!Array.isArray(d.header.competitions)||!d.header.competitions.length)throw Error('wrong-event');
   if(d.header.league?.slug&&d.header.league.slug!==slug)throw Error('wrong-league');
   if(d.header.competitions[0]?.status?.type?.state!=='pre'&&!Array.isArray(d.boxscore?.players))throw Error('players-unavailable');
   return result(d);
  }catch(e){const reason=String(e?.message||'').match(/^(HTTP-\d{3}|size|snapshot-invalid|wrong-event|wrong-league|players-unavailable)$/)?.[0]||'request-failed';failures.push(source+':'+reason)}
  finally{clearTimeout(timeout)}
 }
 return result({error:'Selected game feed unavailable',sources:failures},503);
}
export default {fetch(request){return handle(request)}};
