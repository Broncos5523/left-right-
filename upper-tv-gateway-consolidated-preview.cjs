// LAN-only upper TV gateway: preserves the tested basketball transport and gates the untested integrated receiver.
'use strict';
const http=require('http'),https=require('https');
const HOST='192.168.4.27',PORT=8794;
const revision=process.env.UPPER_TV_REVISION||'cb75561900f984c082c8b4d5ebb737bb878bdf70';
if(!/^[a-f0-9]{40}$/.test(revision))throw Error('An immutable 40-character upper TV Git revision is required');
const approvedIntegratedReceiver='https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-right';
const root='https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/';
const routes={NBA:'basketball/nba',WNBA:'basketball/wnba',CBB:'basketball/mens-college-basketball'};
const allowed=new Set(['virtual-playing-surface-review-v2.html','virtual-playing-surface-model-v2.mjs','football-personnel.js']);
const footballPreviewRoutes=Object.freeze({NFL:'football/nfl',CFB:'football/college-football',MLB:'baseball/mlb',NHL:'hockey/nhl'});
const additionalRenderers=Object.freeze({NFL:'upper-football-dark-turf-live-review.html',CFB:'upper-football-dark-turf-live-review.html',MLB:'virtual-playing-surface-review-v1.html',NHL:'nhl-five-panel-review-v2.html'});
const previewFiles=new Set([...Object.values(additionalRenderers),'virtual-playing-surface-model-v1.mjs','nhl-five-panel-review-v2.js','live-sync-v1.js','analytics-venue-header-v1.js','nhl-preview-xg-model.json']);
const localModule="export async function upperSummary(league,id,{signal}={}){const r=await fetch('/summary?league='+encodeURIComponent(league)+'&event='+encodeURIComponent(id),{cache:'no-store',signal});if(!r.ok)throw Error('Local gateway HTTP '+r.status);const d=await r.json();if(String(d?.header?.id)!==String(id))throw Error('Unexpected game');return d}";
const cache=new Map();
const fxFiles=['live-sync-v1.js','shared-sports-sync-v1.js','touchdown-fx-v1.js','nhl-goal-fx-v1.js','upper-takeover-render-review.js','upper-takeover-engine-review.js','takeover-test-v1.js','upper-takeover-test-review.js','review-data/takeover-branding-manifest-v1.json'];
const fxScripts=fxFiles.filter(x=>x.endsWith('.js')).map(x=>'<script src="/'+x+'"></script>').join('');
function fxPage(){return followPage.replace('<script>var frame',fxScripts+'<script>var frame').replace('function poll(){','function syncFX(a){window.ManCaveUpperSide="top-right";window.ManCaveStaticScene=a.mode!=="sports";window.ManCaveUpperGame=a.mode==="sports"?{league:a.league.toLowerCase(),event:a.event,key:a.league.toLowerCase()+":"+a.event}:null;window.ManCaveTDConfig=a.fx?.touchdownFX||{enabled:false};window.ManCaveNHLConfig=a.fx?.nhlGoalFX||{enabled:false};if(Number.isFinite(a.fx?.liveSync)){window.ManCaveSyncSeconds=a.fx.liveSync;window.ManCaveSync?.configure(a.fx.liveSync)}["mancave-upper-assignment","mancave-td-config","mancave-nhl-fx-config","mancave-live-sync"].forEach(function(n){window.dispatchEvent(new Event(n))})}function poll(){').replace('function(a){if(a.mode','function(a){syncFX(a);if(a.mode').replace('function connected(){','function connected(){if(window.ManCaveUpperManualFX&&window.ManCaveUpperCurrentAssignment)window.ManCaveUpperManualFX.receive(window.ManCaveUpperCurrentAssignment);').replace('function syncFX(a){','function syncFX(a){window.ManCaveUpperCurrentAssignment=a.assignment||null;if(a.mode!=="sports")window.ManCaveUpperManualFX?.cancel();').replace('}poll();</script>','}fetch("/review-data/takeover-branding-manifest-v1.json").then(function(r){if(!r.ok)throw Error("Branding unavailable");return r.json()}).then(function(b){window.ManCaveUpperBranding=b}).catch(function(){}).then(poll);</script>')}
const {createHash}=require('crypto');
const sceneIds=new Set(['gta6','play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe']);
function localScene(a,left,right){
 if(a?.type==='scene-artwork'&&a.screen==='landscape-32'&&sceneIds.has(a.scene)&&a.scene!=='gta6'&&/^scene-[a-z0-9-]{8,90}$/i.test(a.transitionId||'')&&Number.isFinite(a.transitionAt))return {mode:'scene',scene:a.scene,key:a.transitionId,at:a.transitionAt};
 const wing=v=>v?.type==='gta6'||v?.type==='gta-gallery'&&v.view==='random';
 if(a?.type==='gta-map'&&a.map==='leonida'&&Number.isFinite(a.updatedAt)&&[left,right].every(v=>wing(v)&&v.updatedAt===a.updatedAt))return {mode:'scene',scene:'gta6',key:'gta-'+a.updatedAt,at:a.updatedAt};return null;
}

let auth=null,authPending=null,assignmentPending=null,lastAssignment=null,assignmentAt=0,publicConfig=null;
function post(url,body,type='application/json'){return new Promise((resolve,reject)=>{
 const req=https.request(url,{method:'POST',headers:{'Content-Type':type,'Content-Length':Buffer.byteLength(body)}},r=>{
  let out='';r.setEncoding('utf8');r.on('data',v=>{out+=v;if(out.length>1000000)r.destroy(Error('Auth response too large'))});r.on('error',reject);
  r.on('end',()=>{if(r.statusCode!==200){reject(Error('Receiver authentication HTTP '+r.statusCode));return}try{resolve(JSON.parse(out))}catch(e){reject(Error('Invalid auth response'))}});
 });req.setTimeout(12000,()=>req.destroy(Error('Auth timeout')));req.on('error',reject);req.end(body);
})}
async function config(){
 if(publicConfig)return publicConfig;
 const {body}=await get(root+'firebase.js');const source=body.toString(),m=source.match(/initializeApp\((\{[^}]+\})\)/);
 if(!m)throw Error('Public Firebase configuration unavailable');
 const d=JSON.parse(m[1]);if(d.databaseURL!=='https://man-cave-left-right-default-rtdb.firebaseio.com'||!/^AIza[A-Za-z0-9_-]+$/.test(d.apiKey||''))throw Error('Unexpected receiver configuration');
 publicConfig=d;return d;
}
async function token(){
 if(auth&&Date.now()<auth.expires)return auth.id;
 if(!authPending)authPending=(async()=>{
  const d=await config(),key=encodeURIComponent(d.apiKey);
  let v;
  if(auth?.refresh){
   v=await post('https://securetoken.googleapis.com/v1/token?key='+key,new URLSearchParams({grant_type:'refresh_token',refresh_token:auth.refresh}).toString(),'application/x-www-form-urlencoded');
   auth={id:v.id_token,refresh:v.refresh_token,expires:Date.now()+Math.max(0,Number(v.expires_in)*1000-60000)};
  }else{
   v=await post('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key='+key,JSON.stringify({returnSecureToken:true}));
   auth={id:v.idToken,refresh:v.refreshToken,expires:Date.now()+Math.max(0,Number(v.expiresIn)*1000-60000)};
  }
  if(typeof auth.id!=='string'||!auth.id||!Number.isFinite(auth.expires)){auth=null;throw Error('Invalid receiver credentials')}
  return auth.id;
 })().finally(()=>{authPending=null});
 return authPending;
}
function normalizeAssignment(a){
 const raw=String(a?.league||'').toUpperCase();
 const league=({NCAAB:'CBB',NCAAM:'CBB',NCAAF:'CFB'})[raw]||raw,event=String(a?.eventId||'');
 if(a?.type==='analytics'&&/^\d{5,15}$/.test(event)){
  if(Object.hasOwn(routes,league))return {mode:'sports',league,event};
  if(['NFL','CFB','NHL','MLB'].includes(league))return {mode:'integrated',league,event};
 }
 if(a?.type==='gta-map'&&a.map==='leonida'||a?.type==='scene-artwork'&&a.screen==='landscape-32'&&['play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe'].includes(a.scene))return {mode:'integrated'};
 return {mode:'wait'};
}
async function assignment(){
 if(lastAssignment&&Date.now()-assignmentAt<2000)return lastAssignment;
 if(!assignmentPending)assignmentPending=(async()=>{
  const d=await config(),t=await token();
  const {body}=await get(d.databaseURL+'/screens/analytics.json?auth='+encodeURIComponent(t));
  const a=JSON.parse(body.toString());
  lastAssignment=normalizeAssignment(a);
 if(process.env.UPPER_TV_LOCAL_SCENES==='1'&&lastAssignment.mode==='integrated'&&!lastAssignment.league){let left,right;if(a.type==='gta-map'){const wings=await Promise.all(['left','right'].map(k=>get(d.databaseURL+'/screens/'+k+'.json?auth='+encodeURIComponent(t))));[left,right]=wings.map(v=>JSON.parse(v.body.toString()));}lastAssignment=localScene(a,left,right)||lastAssignment;}
  if(lastAssignment.mode==='sports'||lastAssignment.league)lastAssignment={...lastAssignment,assignment:{type:a.type,league:a.league,eventId:a.eventId,updatedAt:a.updatedAt,fxTest:a.fxTest||null},fx:{touchdownFX:a?.touchdownFX||null,nhlGoalFX:a?.nhlGoalFX||null,liveSync:Number.isFinite(a?.liveSync)?a.liveSync:null}};
  assignmentAt=Date.now();return lastAssignment;
 })().finally(()=>{assignmentPending=null});
 return assignmentPending;
}
const followPage='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;color:#fff;font:22px Arial;overflow:hidden}iframe{position:fixed;inset:0;border:0;width:100%;height:100%}#status{position:fixed;inset:0;display:grid;place-content:center;text-align:center}#status.reconnecting{inset:auto 12px 12px auto;display:block;font-size:14px;background:#000;color:#ddd;padding:5px 9px;border:1px solid #555;border-radius:4px}[hidden]{display:none!important}</style></head><body><iframe id="board" hidden title="Approved playing surface"></iframe><div id="status">Connecting to controller…</div><script>var frame=document.getElementById("board"),statusEl=document.getElementById("status"),key="";function hold(t){key="";frame.hidden=true;frame.removeAttribute("src");statusEl.classList.remove("reconnecting");statusEl.hidden=false;statusEl.textContent=t}function retry(t){if(!key||frame.hidden){hold(t);return}statusEl.classList.add("reconnecting");statusEl.hidden=false;statusEl.textContent="Controller reconnecting · last selected board"}function connected(){statusEl.classList.remove("reconnecting");statusEl.hidden=true}function poll(){fetch("/assignment",{cache:"no-store"}).then(function(r){if(!r.ok)throw Error("Controller connection HTTP "+r.status);return r.json()}).then(function(a){if(a.mode==="integrated"){if(!a.enabled){hold("This assignment uses the approved upper TV integration receiver, not this LAN basketball preview.");return}if(key!=="integrated"){key="integrated";frame.src="/integrated-upper.html";frame.hidden=false}connected();return}if(a.mode==="scene"){var nextScene="scene:"+a.key;if(key!==nextScene){key=nextScene;frame.src="/scene.html?scene="+encodeURIComponent(a.scene)+"&at="+encodeURIComponent(a.at);frame.hidden=false}connected();return}if(a.mode!=="sports"){hold("Waiting for controller assignment");return}var next=a.league+":"+a.event;if(next!==key){key=next;var file=a.league==="NFL"||a.league==="CFB"?"upper-football-dark-turf-live-review.html":a.league==="MLB"?"virtual-playing-surface-review-v1.html":a.league==="NHL"?"nhl-five-panel-review-v2.html":"virtual-playing-surface-review-v2.html";frame.src="/"+file+"?screen=tv&league="+encodeURIComponent(a.league)+"&eventId="+encodeURIComponent(a.event)+(a.league==="NHL"?"&event="+encodeURIComponent(a.event)+"&mode=shots&tv=1":"");frame.hidden=false}connected()}).catch(function(e){retry(e.message||"Controller unavailable")}).then(function(){setTimeout(poll,3000)})}poll();</script></body></html>';

function scenePage(scene,at){return '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;color:#ddd;width:100%;height:100%;overflow:hidden;font:18px Arial}img{width:100%;height:100%;object-fit:contain}#status{position:absolute;inset:0;display:grid;place-content:center}[hidden]{display:none!important}</style><img id="art" hidden alt=""><div id="status">Preparing approved artwork</div><script>var art=document.getElementById("art"),statusEl=document.getElementById("status");art.onload=function(){setTimeout(function(){art.hidden=false;statusEl.hidden=true},Math.min(30000,Math.max(0,'+at+'-Date.now())))};art.onerror=function(){statusEl.textContent="Approved artwork unavailable · retrying";setTimeout(load,3000)};function load(){art.src="/scene-art?scene='+scene+'&t="+Date.now()}load()</script>'}
function get(url,max=12000000){return new Promise((resolve,reject)=>{const req=https.get(url,{headers:{'User-Agent':'ManCave-LocalGateway/1.0','Accept':'*/*'}},r=>{if(r.statusCode!==200){r.resume();reject(Error('Upstream HTTP '+r.statusCode));return}let n=0;const chunks=[];r.on('data',b=>{n+=b.length;if(n>max)r.destroy(Error('Response too large'));else chunks.push(b)});r.on('error',reject);r.on('end',()=>resolve({body:Buffer.concat(chunks),type:r.headers['content-type']||''}));});req.setTimeout(15000,()=>req.destroy(Error('Upstream timeout')));req.on('error',reject)})}
function send(res,status,type,body){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)}
function local(req){return /^192\.168\.4\.\d{1,3}$/.test(req.socket.remoteAddress||'')}
function defaultAccept(req){return local(req)&&req.headers.host===HOST+':'+PORT}
function createServer({readAssignment=assignment,request=get,allowIntegrated=false,allowFootballPreview=false,allowLocalScenes=false,allowLocalFX=false,accept=defaultAccept}={}){
 async function handle(req,res){
 if(!accept(req)||req.method!=='GET')return send(res,403,'text/plain','Local GET only');
 const u=new URL(req.url,'http://'+HOST+':'+PORT),p=u.pathname;
 if(p==='/follow.html')return send(res,200,'text/html; charset=utf-8',allowLocalFX?fxPage():followPage);
 if(p==='/assignment'){const a=await readAssignment();const next=allowFootballPreview&&a.mode==='integrated'&&Object.hasOwn(additionalRenderers,a.league)?{...a,mode:'sports'}:a;return send(res,200,'application/json',JSON.stringify(next.mode==='integrated'?{...next,enabled:allowIntegrated}:next));}
 if(p==='/scene.html'||p==='/scene-art'){
  if(!allowLocalScenes)return send(res,404,'text/plain','Local scenes disabled');
  const scene=u.searchParams.get('scene');if(!sceneIds.has(scene))return send(res,400,'text/plain','Invalid scene');
  if(p==='/scene.html'){const at=Number(u.searchParams.get('at'));if(!Number.isFinite(at))return send(res,400,'text/plain','Invalid transition');return send(res,200,'text/html; charset=utf-8',scenePage(scene,at));}
  const {body:manifest}=await request(root+'review-data/upper-scene-artwork-v1.json');const a=JSON.parse(manifest.toString()).scenes?.[scene]?.['top-right'];
  if(a?.status!=='approved'||!['png','jpg','jpeg','webp'].some(ext=>a.path==='assets/scenes/'+scene+'/upper-right.'+ext)||!/^[a-f0-9]{64}$/.test(a.sha256||'')||!Number.isInteger(a.width)||!Number.isInteger(a.height)||a.height<=0||Math.abs(a.width/a.height-16/9)>.015)return send(res,502,'text/plain','Approved art unavailable');
  const key='art:'+a.sha256;let bytes=cache.get(key);if(!bytes){const {body}=await request(root+a.path);if(createHash('sha256').update(body).digest('hex')!==a.sha256||a.bytes&&body.length!==a.bytes)return send(res,502,'text/plain','Artwork integrity check failed');bytes=body;cache.set(key,bytes);}
  return send(res,200,a.path.endsWith('.png')?'image/png':a.path.endsWith('.webp')?'image/webp':'image/jpeg',bytes);
 }
 if(p==='/integrated-upper.html'){
  if(!allowIntegrated)return send(res,404,'text/plain','Integration mode not enabled');
  res.writeHead(302,{'Location':approvedIntegratedReceiver,'Cache-Control':'no-store'});return res.end();
 }
 if(p==='/upper-summary-feed.mjs')return send(res,200,'application/javascript',localModule);
 if(p==='/nhl-bundle'){
  if(!allowFootballPreview)return send(res,404,'text/plain','Preview disabled');
  const id=u.searchParams.get('event');if(!/^\d{5,15}$/.test(id||''))return send(res,400,'text/plain','Invalid game');
  for(const source of ['https://man-cave-room-feed.broncos5523.workers.dev/nhl-official/','https://man-cave-nhl-preview-relay.onrender.com/espn/']){
   try{const {body}=await request(source+id);const d=JSON.parse(body.toString());const game=String(d?.play?.id||'');if(String(d?.espnId)!==id||!/^20\d{8}$/.test(game)||String(d?.box?.id)!==game||!Array.isArray(d?.play?.plays)||!d?.box?.playerByGameStats||!Array.isArray(d?.rail?.teamGameStats))continue;
   if(source.includes('workers.dev')&&(d.source!=='nhl-official'||!Number.isFinite(d.observedAt)||Date.now()-d.observedAt>90000||d.observedAt-Date.now()>15000))continue;
   return send(res,200,'application/json',body)}catch(e){}
  }return send(res,502,'text/plain','Validated NHL bundle unavailable');
 }
 if(p==='/shared-clock'||p==='/shared-feed'){
  if(!allowFootballPreview)return send(res,404,'text/plain','Preview disabled');
  const base='https://man-cave-room-feed.broncos5523.workers.dev';
  if(p==='/shared-clock'){const {body}=await request(base+'/clock');const d=JSON.parse(body.toString());if(!Number.isFinite(d.serverNow))return send(res,502,'text/plain','Invalid shared clock');return send(res,200,'application/json',body);}
  const league=u.searchParams.get('league'),id=u.searchParams.get('event'),since=u.searchParams.get('since')||'0';
  if(!['nfl','cfb','nba','cbb','wnba','nhl','mlb'].includes(league)||!/^\d{5,15}$/.test(id||'')||!/^\d{1,16}$/.test(since))return send(res,400,'text/plain','Invalid shared game');
  const {body}=await request(base+'/feed/'+league+'/'+id+'?since='+since);const d=JSON.parse(body.toString());
  if(d.ok!==true||d.league!==league||String(d.event)!==id||!Number.isFinite(d.serverNow)||!Number.isFinite(d.snapshotValidatedAt)||!Array.isArray(d.snapshots)||!d.snapshots.every(s=>Number.isFinite(s.seq)&&Number.isFinite(s.releaseAt)&&s.releaseAt>=s.seq&&String(s.summary?.header?.id)===id))return send(res,502,'text/plain','Invalid shared feed');
  return send(res,200,'application/json',body);
 }
 if(p==='/summary'){
  const league=u.searchParams.get('league'),id=u.searchParams.get('event');
  const sportRoute=Object.hasOwn(routes,league)?routes[league]:allowFootballPreview&&Object.hasOwn(footballPreviewRoutes,league)?footballPreviewRoutes[league]:null;
  if(!sportRoute||!/^\d{5,15}$/.test(id||''))return send(res,400,'text/plain','Invalid game');
  const {body}=await request('https://site.api.espn.com/apis/site/v2/sports/'+sportRoute+'/summary?event='+id);
  const d=JSON.parse(body.toString());if(String(d?.header?.id)!==id)throw Error('Wrong game');return send(res,200,'application/json',body);
 }
 if(/^\/espn-image\/i\/(?:headshots|teamlogos)\/[a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp)$/.test(p)&&!p.includes('..')){
  const {body,type}=await request('https://a.espncdn.com'+p.slice('/espn-image'.length),4000000);
  if(!/^image\/(png|jpeg|webp)(?:;|$)/i.test(type))throw Error('Invalid image type');return send(res,200,type,body);
 }
 const name=p.slice(1);
 if(!allowed.has(name)&&!(allowFootballPreview&&previewFiles.has(name))&&!(allowLocalFX&&fxFiles.includes(name)))return send(res,404,'text/plain','Not found');
 if(!cache.has(name)){
  const {body}=await request(root+name);let src=body.toString();
  if(name.endsWith('.html')){
   src=src.replace('function image(id,url){','function localImage(u){return typeof u==="string"&&u.indexOf("https://a.espncdn.com/i/")===0?u.replace("https://a.espncdn.com","/espn-image"):u;}\nfunction image(id,url){')
   .replace("el.getAttribute('src')!==url","el.getAttribute('src')!==localImage(url)").replace('el.src=url','el.src=localImage(url)').split('img.src=photo').join('img.src=localImage(photo)');
  }
  if(name==='nhl-five-panel-review-v2.js'){
   src=src.replace("renderRelay.replace('/game/','/espn/')+espn","'/nhl-bundle?event='+encodeURIComponent(espn)").replace("'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event='+espn","'/summary?league=NHL&event='+encodeURIComponent(espn)");
  }
  if(name==='analytics-venue-header-v1.js')src=src.replace("'https://site.api.espn.com/apis/site/v2/sports/'+sports[league]+'/summary?event='+encodeURIComponent(id)","'/summary?league='+encodeURIComponent(league)+'&event='+encodeURIComponent(id)");
  if(name==='shared-sports-sync-v1.js')src=src.replace("edgeRelay+'/clock'","'/shared-clock'").replace("edgeRelay+'/feed/'+league+'/'+encodeURIComponent(event)+'?since='","'/shared-feed?league='+encodeURIComponent(league)+'&event='+encodeURIComponent(event)+'&since='");
  if(name==='takeover-test-v1.js')src=src.replace("https://man-cave-room-feed.broncos5523.workers.dev/clock","/shared-clock");
  cache.set(name,src);
 }
 return send(res,200,name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.json')?'application/json; charset=utf-8':'application/javascript; charset=utf-8',cache.get(name));
}
return http.createServer((req,res)=>handle(req,res).catch(e=>{if(!res.headersSent)send(res,502,'text/plain','Upstream unavailable');else res.end()}));
}
if(require.main===module){
 if(!process.env.UPPER_TV_REVISION){console.error('Set UPPER_TV_REVISION to the tested receiver commit.');process.exit(2);}
 const server=createServer({allowIntegrated:process.env.UPPER_TV_INTEGRATED==='1',allowFootballPreview:process.env.UPPER_TV_FOOTBALL_PREVIEW==='1',allowLocalScenes:process.env.UPPER_TV_LOCAL_SCENES==='1',allowLocalFX:process.env.UPPER_TV_LOCAL_FX==='1'});
 server.on('error',error=>{console.error(error.message);process.exitCode=1;});
 server.listen(PORT,HOST,()=>console.log('Upper TV gateway: http://'+HOST+':'+PORT+'/follow.html'));
}
module.exports={createServer,normalizeAssignment,localScene,followPage,fxPage,HOST,PORT};

