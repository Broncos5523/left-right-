'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {readPackets,buildModel,validateRoster}=require('./franchise-model.cjs');
const {baseFromLink,refresh,mergeVerifiedPackets}=require('./madden-gm.cjs');
const {render,shell,roles}=require('./franchise-view.cjs');
const photos=require('./headshots.json');
const safePhotos=Object.fromEntries(Object.entries(photos).filter(([k,v])=>/^[a-z0-9]+$/.test(k)&&/^\d+$/.test(String(v))));
function createService({root,host='127.0.0.1',port=0,own='DEN',refreshInterval=600000,fetcher=fetch,log=()=>{}}){
 if(!/^([A-Z]{2,3})$/.test(own)||!net.isIP(host)||!(host==='127.0.0.1'||/^192\.168\.\d+\.\d+$/.test(host)))throw Error('Expected a private LAN address and team code');
 fs.mkdirSync(root,{recursive:true,mode:0o700});let pcLastPoll=0,refreshTimer=null,refreshing=false,refreshState='not started',lastGood=null,lastRead=0,err='',snapshot=null,cacheRoot=path.join(root,'gm-snapshot.json');
 function refreshLink(){const f=path.join(root,'madden-gm-roster-url.txt');if(!fs.existsSync(f))return null;const link=fs.readFileSync(f,'utf8').trim();baseFromLink(link);return link}
 function readModel(force=false){if(lastGood&&!force&&Date.now()-lastRead<5000)return lastGood;lastRead=Date.now();try{
 const raw=readPackets(root);
 if(!raw.length)throw Error('Waiting for initial Companion export');
 if(fs.existsSync(cacheRoot)){const x=JSON.parse(fs.readFileSync(cacheRoot,'utf8'));if(Array.isArray(x.roster)&&x.roster.length>=1000&&Array.isArray(x.standings)&&x.standings.length===32&&Array.isArray(x.schedule)&&x.schedule.length>=250)snapshot=x}
 let rosters=snapshot?.roster||[];if(!rosters.length){const p=raw.find(x=>x.route==='manual/roster'&&x.data?.format==='maddengm-roster-csv-v1');if(p)rosters=validateRoster(p.data.csv)}
 // If a later Companion export conflicts with a stale Madden GM snapshot, use verified EA data until refresh catches up.
 let combined=raw;
 if(snapshot){try{combined=mergeVerifiedPackets(raw,snapshot)}catch{refreshState='provider snapshot out of sync; Companion data used'}}
 const m=buildModel(combined,rosters,own);lastGood=m;err='';return m;
 }catch(e){err=String(e.message).slice(0,160);return lastGood}}
 async function update(){if(refreshing)return;refreshing=true;try{const link=refreshLink();if(!link){refreshState='no roster refresh link configured';return}const v=await refresh(link,root,fetcher);snapshot=v;refreshState='ok';readModel(true);log('MADDEN GM REFRESH OK: '+v.roster.filter(r=>r.Abbr).length+' assigned roster records, '+v.schedule.length+' scheduled games');}catch{refreshState='refresh failed; retaining last validated snapshot';log('MADDEN GM REFRESH FAILED; continuing with existing data')}finally{refreshing=false}}
 function respond(res,status,content,type='application/json; charset=utf-8') {res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN'});res.end(typeof content==='string'?content:JSON.stringify(content))}
 const pcOrigin='https://broncos5523.github.io';
 function pcActive(){try{const c=JSON.parse(fs.readFileSync(path.join(root,'scene-targets.json'),'utf8')),a=JSON.parse(fs.readFileSync(path.join(root,'scene-active.json'),'utf8'));return c.targets.some(x=>x.role==='bottom'&&x.target==='pc-analytics')&&Array.isArray(a)&&a.includes('bottom')}catch{return false}}
 const server=http.createServer((req,res)=>{try{const u=new URL(req.url,'http://local');
 if(req.method==='OPTIONS'&&u.pathname==='/pc-analytics/state'&&req.headers.origin===pcOrigin&&req.headers['access-control-request-method']==='GET'){res.writeHead(204,{'Access-Control-Allow-Origin':pcOrigin,'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Private-Network':'true','Vary':'Origin','Cache-Control':'no-store'});return res.end()}
 if(req.method!=='GET')return respond(res,405,{error:'read-only'});
 if(u.pathname==='/pc-analytics')return respond(res,200,{ok:true,receiver:'existing GitHub analytics-tv.html'});
 if(u.pathname==='/pc-analytics/state'){if(req.headers.origin!==pcOrigin)return respond(res,403,{error:'Expected approved analytics page'});pcLastPoll=Date.now();res.setHeader('Access-Control-Allow-Origin',pcOrigin);res.setHeader('Vary','Origin');return respond(res,200,{active:pcActive()})}
 if(u.pathname==='/pc-analytics/frame'){if(!pcActive()||!readModel()?.rosterAvailable)return respond(res,409,{error:'Franchise analytics not active'});res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"frame-ancestors 'self' "+pcOrigin});return res.end(shell('bottom'))}
 if(u.pathname==='/pc-analytics/health')return respond(res,200,{connected:pcLastPoll>0&&Date.now()-pcLastPoll<15000});
 if(u.pathname==='/health'){const m=readModel();return respond(res,m&&m.rosterAvailable?200:503,{ok:!!m&&m.rosterAvailable,week:m?.week,rosterAvailable:m?.rosterAvailable||false,verifiedWeek:m?.verifiedWeek,refreshState,sourceError:err||undefined,roles})}
 if(u.pathname==='/board'){const role=u.searchParams.get('role');if(!roles.includes(role))return respond(res,400,{error:'Unknown board role'});if(!readModel()?.rosterAvailable)return respond(res,503,{error:'Franchise roster not ready'});return respond(res,200,shell(role),'text/html; charset=utf-8')}
 if(u.pathname==='/render'){const role=u.searchParams.get('role'),rotation=Math.max(0,Math.floor(Number(u.searchParams.get('rotation'))||0));if(!roles.includes(role))return respond(res,400,{error:'Unknown board role'});const m=readModel();if(!m)return respond(res,503,{error:'Franchise data not ready'});return respond(res,200,render(role,m,safePhotos,rotation),'image/svg+xml; charset=utf-8')}
 if(u.pathname==='/asset/brand'){const f=path.join(process.env.HOME||'','.man-cave','player-central','landscape-preview-v1','assets','branding','man-cave-sports-book-transparent.png');if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public,max-age=86400'});return fs.createReadStream(f).pipe(res)}
 return respond(res,200,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 90"><rect width="320" height="90" rx="10" fill="#061122"/><text x="160" y="38" fill="#78d9ff" text-anchor="middle" font-size="30" font-family="Arial" font-weight="bold">MAN CAVE</text><text x="160" y="70" fill="#ff692f" text-anchor="middle" font-size="25" font-family="Arial" font-weight="bold">SPORTS BOOK</text></svg>','image/svg+xml')}
 return respond(res,404,{error:'Not found'});
 }catch{return respond(res,500,{error:'Board unavailable'})}});server.requestTimeout=15000;server.headersTimeout=10000;
 return {server,update,readModel,listen:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{readModel(true);void update();refreshTimer=setInterval(update,Math.max(300000,refreshInterval));refreshTimer.unref();resolve(server.address())})}),close:()=>new Promise(resolve=>{clearInterval(refreshTimer);server.close(resolve)})};
}
if(require.main===module){const root=path.join(process.env.HOME,'.man-cave','madden-franchise');const host=process.argv[2]||'192.168.4.27',port=Number(process.argv[3]||8796);const svc=createService({root,host,port,log:console.log});svc.listen().then(a=>console.log('Madden Franchise board server ready on '+a.address+':'+a.port)).catch(e=>{console.error(e.message);process.exitCode=1});process.on('SIGTERM',()=>svc.close().then(()=>process.exit(0)))}
module.exports={createService};
