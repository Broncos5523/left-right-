'use strict';
// Upgrade only the already installed, unmanaged NFL/NBA LAN gateway V1.
// Read-only by default. --apply is explicit. No Firebase writes, controller,
// Harmony, host/port, or assignment edits. The immutable R3 source stays pinned.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),http=require('node:http'),https=require('node:https'),cp=require('node:child_process'),crypto=require('node:crypto');
const CURRENT_RELEASE='85c8f7bdb1629cd6a74d6c4ae57290cb077aab13';
const FALLBACK='97626913a2b78b48e87c11ab08b3c28385143699';
const MARKER='MAN_CAVE_CINEMATIC_UPGRADE_V2',V1='MAN_CAVE_NFL_NBA_RELEASE_V1';
const BASE='https://raw.githubusercontent.com/Broncos5523/left-right-/';
const LOCAL='http://192.168.4.27:8794';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const text=(x)=>Buffer.isBuffer(x)?x.toString('utf8'):String(x);
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const EXTRA=Object.freeze([
 'cinematic-gateway-fx-bootstrap.mjs','cinematic-team-branding.mjs',
 'five-board-fx-model.mjs','five-board-fx.mjs','five-board-fx.css',
 'nfl-cinematic-data.mjs','nfl-cinematic-coaches.mjs',
 'nba-review/cinematic-model.mjs','nba-review/cinematic-phase.mjs','nba-review/cinematic.css',
 'private-coach-assets.mjs','assets/fonts/barlow-condensed-bold.ttf','assets/fonts/barlow-condensed-bold-italic.ttf'
]);
const REQUIRED=Object.freeze([
 ...EXTRA,
 'nfl-field-art-review.html','nfl-field-model-r3.mjs','nfl-field-art.mjs','nfl-field-catalog.mjs','nfl-phase-review.html','nfl-phase-data.mjs',
 'nba-review/court-preview.html','nba-review/basketball-phase-preview.html','nba-review/nba-model.mjs',
 'nfl-field-assets/den.jpg','nba-review/asset/courts/bos.jpg'
]);
function exact(src,from,to,label){
 if(src.split(from).length!==2)throw Error('Unsupported installed gateway structure: '+label);
 return src.replace(from,to);
}
function assertIdentity(source){
 if(typeof source!=='string'||!source.includes("const HOST='192.168.4.27',PORT=8794")||
 !source.includes('UPPER_TV_REVISION')||!source.includes('UPPER_TV_NFL_NBA_REVISION')||!source.includes(V1)||
 !source.includes("if(!accept(req)||req.method!=='GET')")||!source.includes('nfl-nba-release-revision.txt')||
 !source.includes("'/shared-feed'")||!source.includes("'/espn-image"))throw Error('Installed gateway identity not recognized');
}
function createPrivateCoachVault({dir,host='192.168.4.27:8794',origin='https://broncos5523.github.io',now=()=>Date.now()}={}){
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const store=path.join(dir,'portraits.json'),tokenFile=path.join(dir,'import-token.json'),max=5*1024*1024;
 const teams={NFL:new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ')),NBA:new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '))};
 function readPack(){try{const st=fs.lstatSync(store);if(!st.isFile()||st.isSymbolicLink()||st.size>max)return null;return JSON.parse(fs.readFileSync(store,'utf8'))}catch{return null}}
 function send(res,status,type,body,extra={}){res.writeHead(status,{'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...extra});res.end(body)}
 function validOrigin(req){return req.headers.origin===origin||req.headers.origin==='http://'+host||!req.headers.origin}
 function cors(req){return req.headers.origin===origin?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Private-Network':'true','Vary':'Origin'}:{}}
 function validate(pack){
  if(pack?.schema!==1||pack.privateUseOnly!==true||!Array.isArray(pack.entries)||pack.entries.length!==62)throw Error('Expected complete 62-team private coach pack');
  const seen=new Set(),out=[];
  for(const e of pack.entries){
   const k=e.league+'/'+e.code; if(!teams[e.league]?.has(e.code)||seen.has(k)||typeof e.name!=='string'||!e.name.trim()||e.name.length>120||e.contentType!=='image/webp'||!/^[a-f0-9]{64}$/.test(e.sha256)||typeof e.imageBase64!=='string'||e.imageBase64.length>1400000)throw Error('Invalid team portrait');
   const b=Buffer.from(e.imageBase64,'base64');if(b.length<32||b.length>1024*1024||b.subarray(0,4).toString()!=='RIFF'||b.subarray(8,12).toString()!=='WEBP'||crypto.createHash('sha256').update(b).digest('hex')!==e.sha256)throw Error('Portrait format or checksum mismatch');
   seen.add(k);out.push({league:e.league,code:e.code,name:e.name,sha256:e.sha256,imageBase64:e.imageBase64});
  }
  return {schema:1,privateUseOnly:true,asOf:String(pack.asOf||'').slice(0,30),entries:out};
 }
 function writePack(pack){fs.mkdirSync(dir,{recursive:true,mode:0o700});const tmp=store+'.tmp-'+crypto.randomBytes(8).toString('hex');try{fs.writeFileSync(tmp,JSON.stringify(pack),{flag:'wx',mode:0o600});fs.renameSync(tmp,store); }finally{try{fs.unlinkSync(tmp)}catch{}}}
 function tokenMatches(raw){try{const t=JSON.parse(fs.readFileSync(tokenFile,'utf8'));const a=Buffer.from(String(raw||'')),b=Buffer.from(t.token);return now()<=t.expires&&a.length===b.length&&crypto.timingSafeEqual(a,b)}catch{return false}}
 function issueToken(){fs.mkdirSync(dir,{recursive:true,mode:0o700});const token=crypto.randomBytes(24).toString('hex');fs.writeFileSync(tokenFile,JSON.stringify({token,expires:now()+3600000}),{mode:0o600});return token;}
 const importer='<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private coach artwork</title><style>body{margin:24px;background:#000;color:#fff;font:18px Arial;max-width:600px}input,button{display:block;margin:16px 0;font:18px Arial}button{background:#178341;color:white;border:0;padding:12px;border-radius:5px}p{line-height:1.4}</style><h1>Man Cave Coach Portraits</h1><p>Import the private 62-coach pack once. Nothing is uploaded to GitHub or any other website.</p><input type="file" id="file" accept=".json,application/json"><label>Local setup key<input id="key" type="password" autocomplete="off"></label><button id="import">Import portraits</button><p id="status"></p><script>const key=document.getElementById("key");key.value=location.hash.slice(1);if(location.hash)history.replaceState(null,"",location.pathname);document.getElementById("import").onclick=async()=>{const f=document.getElementById("file").files[0],s=document.getElementById("status");if(!f||!key.value){s.textContent="Select the pack and enter the setup key.";return}try{s.textContent="Verifying all 62 portraits…";const r=await fetch("/private-coach/import",{method:"POST",headers:{"Content-Type":"application/json","X-Coach-Import-Key":key.value},body:await f.text()});const j=await r.json();s.textContent=r.ok?"Success: 62 private portraits installed. You can refresh the original TV boards.":j.error||"Import stopped";if(r.ok)key.value=""}catch(e){s.textContent="Import failed; previous pack unchanged."}};</script></html>';
 return {handles:req=>/^\/private-coach\//.test(req.url||''),status:()=>{const p=readPack();return {installed:!!p,count:p?.entries?.length||0}},issueToken,validate,
  async handle(req,res){
   const u=new URL(req.url,'http://'+host),p=u.pathname,match=p.match(/^\/private-coach\/(NFL|NBA)\/([A-Z]{2,3})\.webp$/);
   if(!validOrigin(req))return send(res,403,'text/plain','Private LAN only');
   if(match||p==='/private-coach/status'){
    if(req.method==='OPTIONS'&&match)return send(res,204,'text/plain','',cors(req));
    if(req.method!=='GET')return send(res,405,'text/plain','GET only',cors(req));
    if(p.endsWith('/status'))return send(res,200,'application/json',JSON.stringify(this.status()),cors(req));
    if(!teams[match[1]].has(match[2]))return send(res,404,'text/plain','Unknown team',cors(req));
    const pack=readPack(),e=pack?.entries.find(x=>x.league===match[1]&&x.code===match[2]&&x.name.trim().toLowerCase()===String(u.searchParams.get('name')||'').trim().toLowerCase());
    if(!e)return send(res,404,'text/plain','Coach portrait not installed or coach changed',cors(req));
    return send(res,200,'image/webp',Buffer.from(e.imageBase64,'base64'),cors(req));
   }
   if(p!=='/private-coach/import')return send(res,404,'text/plain','Private coach route not found');
   if(req.method==='GET'&&req.headers.origin!==origin)return send(res,200,'text/html; charset=utf-8',importer);
   if(req.method!=='POST'||req.headers.origin!=='http://'+host||!tokenMatches(req.headers['x-coach-import-key']))return send(res,403,'application/json',JSON.stringify({error:'Local setup key required or expired'}));
   try{let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('Coach pack exceeds 5 MB');chunks.push(chunk)}const pack=validate(JSON.parse(Buffer.concat(chunks).toString('utf8')));writePack(pack);try{fs.unlinkSync(tokenFile)}catch{}return send(res,200,'application/json',JSON.stringify({ok:true,count:62}));}catch(e){return send(res,400,'application/json',JSON.stringify({error:e.message||'Import rejected'}))}
  }
 }
}
function patchInstalled(source){
 assertIdentity(source);
 if(source.includes(MARKER))return source; // Only used after active revision checks.
 // Parse the literal already-generated V1 allowlist, then extend it with an exact
 // set of candidate dependencies. No directory, arbitrary URL, or path proxy.
 const allowedAnchor='const nflNbaAllowed = new Set(';
 const i=source.indexOf(allowedAnchor);
 if(i<0||source.indexOf(allowedAnchor,i+1)!==-1)throw Error('Unexpected release asset allowlist');
 const a=i+allowedAnchor.length,b=source.indexOf(');',a);
 if(b<0)throw Error('Unexpected release asset allowlist terminator');
 const previous=JSON.parse(source.slice(a,b));
 if(!Array.isArray(previous)||previous.some(v=>typeof v!=='string'||!/^[a-zA-Z0-9_./-]+$/.test(v)||v.includes('..'))||
 !['nfl-field-art-review.html','nba-review/court-preview.html','nba-review/nba-model.mjs'].every(x=>previous.includes(x)))throw Error('Existing release allowlist invalid');
 let out=source.slice(0,a)+JSON.stringify([...new Set([...previous,...EXTRA])])+source.slice(b);
 // V1 only served HTML, MJS, JSON, JPG and PNG. CSS is immutable and allowlisted.
 out=exact(out,"mjs:'application/javascript; charset=utf-8',json:","mjs:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',ttf:'font/ttf',json:",'release content types');
 out=exact(out,"['html','mjs','json'].includes(ext)","['html','mjs','json','css'].includes(ext)",'release payload types');
 const privateAnchor="async function handle(req,res){\n if(!accept(req)||req.method!=='GET')";
 const vaultCode="const privateCoachVault=("+createPrivateCoachVault.toString()+")({dir:require('node:path').join(require('node:os').homedir(),'.man-cave-upper-tv','coach-private'),host:HOST+':'+PORT});\n async function handle(req,res){\n if(privateCoachVault.handles(req)){if(!accept(req))return send(res,403,'text/plain','Private LAN only');return privateCoachVault.handle(req,res)}\n if(!accept(req)||req.method!=='GET')";
 out=exact(out,privateAnchor,vaultCode,'private LAN coach artwork route');
 out=exact(out,"JSON.stringify({enabled:!!nflNbaRoot&&allowFootballPreview})","JSON.stringify({enabled:!!nflNbaRoot&&allowFootballPreview,revision:nflNbaRevision,cinematic:true})",'release health identity');
 // V1's followPage is one escaped literal. Decode only that literal, not the executable gateway.
 const start=out.indexOf('const followPage='),end=out.indexOf('\n',start);
 if(start<0||end<0)throw Error('Installed receiver follow page missing');
 const literal=out.slice(start+'const followPage='.length,end).trim();
 if(!/^'(?:[^'\\]|\\.)*';$/.test(literal))throw Error('Unexpected installed receiver literal');
 let page=new vm.Script('('+literal.slice(0,-1)+')').runInNewContext({}, {timeout:100});
 if(typeof page!=='string'||!page.includes('releasePhase(a)')||!page.includes('var frame=document.getElementById("board")'))throw Error('Installed NFL/NBA phase route missing');
 // Preserve existing assignment/fallback/scene handling. Expand only verified pregame
 // recognition to allow schedule delays; never infer live from a wall clock.
 page=exact(page,'!/CANCEL|POSTPON|SUSPEND|DELAY/i.test(name)','!/CANCEL|POSTPON|SUSPEND/i.test(name)','delayed pregame route');
 // Expose the exact assignment for the bootstrap. It uses the same shared journal,
 // read-only, and mounts outside the iframe. No independent controller mutation.
 page=exact(page,'</head>','<link rel="stylesheet" href="/five-board-fx.css"></head>','cinematic stylesheet');
 page=exact(page,'</body>','<script type="module" src="/cinematic-gateway-fx-bootstrap.mjs"></script></body>','cinematic module');
 // The journal callback may route in/live/post immediately. Monotonic rank prevents
 // a stale direct summary from downgrading live to pre or final to live.
 const routeStart='var e=encodeURIComponent(a.event),p=phase==="pre"||phase==="post",u;';
 const routeEnd='if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}';
 if(!page.includes(routeStart)||!page.includes(routeEnd))throw Error('Existing phase target not recognized');
 const routeBody=page.slice(page.indexOf(routeStart),page.indexOf(routeEnd)+routeEnd.length);
 if(routeBody.length>1000)throw Error('Unexpected phase route length');
 const rankBody='var r=phase==="pre"?1:phase==="live"?2:3;if(phaseKey!==k){phaseKey=k;phaseRank=0}if(r<phaseRank)return;phaseRank=r;';
 const sharedRoute='var phaseKey="",phaseRank=0;window.ManCaveGatewayRouteSnapshot=function(a,d){if(new URLSearchParams(location.search).get("boardRelease")==="legacy")return;if(!a||a.mode!=="sports"||["NFL","NBA"].indexOf(a.league)<0)return;var k=a.league+":"+a.event;if(key!==k||String(d.header&&d.header.id)!==String(a.event))return;var c=d.header.competitions;if(!Array.isArray(c)||c.length!==1||!c[0].status||!c[0].status.type)return;var s=c[0].status.type,name=String(s.name||""),phase="";if(s.state==="pre"&&!/CANCEL|POSTPON|SUSPEND/i.test(name))phase="pre";else if(s.state==="in")phase="live";else if(s.state==="post"&&s.completed===true&&/FINAL|COMPLETE/i.test(name)&&!/CANCEL|POSTPON|SUSPEND|FORFEIT/i.test(name))phase="post";if(!phase)return;'+rankBody+routeBody+'};';
 page=exact(page,'function releasePhase(a){',sharedRoute+'function releasePhase(a){','shared phase callback');
 return finish(out,page,start,end);
}
function finish(out,page,start,end){
 // Replace only the direct callback's route body (the shared callback owns
 // the phase rank and actual child URL). Find two occurrences and select last.
 const anchor='var e=encodeURIComponent(a.event),p=phase==="pre"||phase==="post",u;';
 const edge='if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}';
 const i=page.lastIndexOf(anchor),j=page.indexOf(edge,i);
 if(i===page.indexOf(anchor)||j<0)throw Error('Unexpected phase route count');
 page=page.slice(0,i)+'window.ManCaveGatewayRouteSnapshot(a,d);'+page.slice(j+edge.length);
 out=out.slice(0,start)+'const followPage='+JSON.stringify(page)+';'+out.slice(end);
 // V1 fxPage injects syncFX into the classic script. Keep all other assignment
 // flags and manual tests. Let the old NFL overlay run until the new adapter
 // successfully mounts, then disable only the competing automatic renderer.
 out=exact(out,'function syncFX(a){window.ManCaveUpperSide=',
 'function syncFX(a){window.ManCaveCinematicAssignment=a;window.ManCaveUpperSide=','assignment bridge');
 out=exact(out,'window.ManCaveTDConfig=a.fx?.touchdownFX||{enabled:false};',
 'window.ManCaveTDConfig=(window.ManCaveCinematicReady===true&&a.mode==="sports"&&["NFL","NBA"].indexOf(a.league)>=0&&new URLSearchParams(location.search).get("boardRelease")!=="legacy")?{...(a.fx?.touchdownFX||{}),enabled:false}:a.fx?.touchdownFX||{enabled:false};','competing takeover guard');
 out=exact(out,'window.dispatchEvent(new Event(n))})}function poll(){',
 'window.dispatchEvent(new Event(n))});window.dispatchEvent(new Event("mancave-cinematic-assignment"))}function poll(){','assignment event');
 // Gate legacy automatic event detection, including an explicit old query
 // override, only while the cinematic adapter owns this NFL/NBA assignment.
 const gate="if(name==='upper-takeover-engine-review.js'){src=src.replace('if(g.ManCaveStaticScene||!g.ManCaveUpperGame)return null;','if(g.ManCaveStaticScene||!g.ManCaveUpperGame||(g.ManCaveCinematicReady===true&&[\"nfl\",\"nba\"].includes(g.ManCaveUpperGame.league)))return null;');}\n  ";
 out=exact(out,"if(name==='shared-sports-sync-v1.js')src=",gate+"if(name==='shared-sports-sync-v1.js')src=",'legacy FX detection ownership');
 return '// '+MARKER+'\n'+out;
}
function validateCandidate(src){
 assertIdentity(src);
 if(!src.includes(MARKER))throw Error('Candidate marker missing');
 new vm.Script(src,{filename:'gateway-corrected.cjs'});
 // Syntax check inline follow page and its FX expansion without running gateway:
 // module import is separately validated by pinned source/CI.
 const start=src.indexOf('const followPage='),end=src.indexOf('\n',start);
 const literal=src.slice(start+'const followPage='.length,end).trim();
 const html=new vm.Script('('+literal.slice(0,-1)+')').runInNewContext({}, {timeout:100});
 if(!html.includes('/cinematic-gateway-fx-bootstrap.mjs')||!html.includes('ManCaveGatewayRouteSnapshot')||!html.includes('releasePhase(a)'))throw Error('New receiver route incomplete');
 const f=src.indexOf('function fxPage(){'),q=src.indexOf('\n',f);
 if(f<0||q<0)throw Error('Existing fixed FX page builder missing');
 const expanded=new vm.Script(src.slice(f,q)+'\nfxPage()').runInNewContext({followPage:html,fxScripts:''},{timeout:100});
 if(!expanded.includes('syncFX(a)')||!expanded.includes('mancave-cinematic-assignment'))throw Error('Existing FX/assignment bridge incompatible');
 for(const doc of [html,expanded])for(const m of doc.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 return true;
}
// Upgrade coordinator is independent of platform adapters for deterministic tests.
async function runUpgrade(io,{revision,apply=false}){
 if(!sha(revision)||revision===FALLBACK)throw Error('Supply the exact tested cinematic release Git SHA');
 const before=await io.inspect();
 if(!before||!sha(before.revision)||before.fallback!==FALLBACK||before.pointer!==before.revision||!before.identity)
   throw Error('Current revision, pointer or fallback identity not verified; no changes made');
 if(before.revision!==CURRENT_RELEASE&&before.revision!==revision)
   throw Error('Unexpected active release; no changes made');
 const proposed=patchInstalled(before.source);
 validateCandidate(proposed);
 if(before.revision===revision&&before.source.includes(MARKER)){
   await io.health(revision,true,before.identity);
   return {status:'already-installed',revision};
 }
 if(before.revision!==CURRENT_RELEASE)throw Error('Cannot patch unrecognized installed revision; no changes made');
 await io.health(before.revision,false,before.identity);
 await io.checkRelease(revision);
 const current=await io.inspect();
 if(current.identity!==before.identity||current.pointer!==before.pointer||current.revision!==before.revision||digest(current.source)!==digest(before.source))
   throw Error('Gateway changed during preflight; no changes made');
 if(!apply)return {status:'ready',revision,previous:before.revision};
 let backup=null,stopped=false,restarted=null;
 try{
   backup=await io.backup(before); // both code and release pointer
   await io.stop(before.identity);stopped=true;
   await io.install(proposed,revision,before,backup);
   restarted=await io.start({...before,revision});
   await io.health(revision,true,restarted);
   return {status:'installed',revision,previous:before.revision,backup};
 }catch(error){
   if(stopped){
     try{
       if(restarted)await io.stop(restarted,{ifGone:true});
       await io.restore(backup,before);
       const oldIdentity=await io.start(before);
       await io.health(before.revision,false,oldIdentity);
     }catch(recovery){throw Error('Upgrade stopped; verified backup retained. Rollback verification failed: '+recovery.message)}
     throw Error('Upgrade stopped; previous release restored and verified: '+error.message);
   }
   if(backup&&io.recoverStoppedOriginal){
     try{await io.recoverStoppedOriginal(before);}catch(recovery){throw Error('Upgrade stopped before install; verified backup retained, original service status uncertain: '+recovery.message);}
   }
   throw Error('Upgrade stopped before install: '+error.message);
 }
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function get(u,max=12000000){
 return new Promise((resolve,reject)=>{
  const req=(u.startsWith('https:')?https:http).get(u,{headers:{'User-Agent':'ManCave-Cinematic-Upgrade/2'}},r=>{
   if(r.statusCode!==200){r.resume();reject(Error('HTTP '+r.statusCode+' '+new URL(u).pathname));return;}
   let size=0,chunks=[];r.on('data',b=>{size+=b.length;if(size>max)r.destroy(Error('Response too large'));else chunks.push(b)});
   r.on('error',reject);r.on('end',()=>resolve({body:Buffer.concat(chunks),type:r.headers['content-type']||''}));
  });req.setTimeout(12000,()=>req.destroy(Error('Request timeout')));req.on('error',reject);
 });
}
function atomic(file,bytes,mode){
 // Same directory rename, exclusive unique temp file and fsync before publication.
 const tmp=file+'.cinematic-tmp-'+crypto.randomBytes(8).toString('hex');let fd;
 try{fd=fs.openSync(tmp,'wx',mode);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=null;fs.renameSync(tmp,file);}
 finally{if(fd!==undefined&&fd!==null)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
// Termux/Android may deny /proc/<pid>/exe even when the same UID can
// read cmdline, cwd, stat and environ. The previous V1 installer launches
// process.execPath with the gateway script argument; Termux may include a Node option or a script argument.
// Only accept that exact executable path as the fallback; all other
// proc identity, script path, source, pointer and health gates remain.
function recognizeGatewayProcess(pid,file,{readFile=fs.readFileSync,readLink=fs.readlinkSync,realPath=fs.realpathSync,stat=fs.statSync,execPath=process.execPath,uid=process.getuid?.()}={}){
 try{
  const root='/proc/'+pid,args=readFile(root+'/cmdline','utf8').split('\0').filter(Boolean);
  if(args.length<2||args.length>32||!/^node(?:js)?$/.test(path.basename(args[0]))||!/^\d+$/.test(String(pid)))return null;
  if(uid==null)return null;
  if(stat(root).uid!==uid){
   // Some Android kernels label the /proc directory root-owned even when
   // its status shows the same actual and effective application UID.
   const match=readFile(root+'/status','utf8').match(/^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/m);
   if(!match||Number(match[1])!==uid||Number(match[2])!==uid)return null;
  }
  const cwd=readLink(root+'/cwd');
  // Resolve the actual script Node is executing, rather than merely
  // searching its command line for a gateway filename. A single -- is
  // a valid delimiter, normal non-code-loading runtime options can
  // precede the script, and args after the script are passed to the
  // gateway rather than executed by Node. Preserve all exact args.
  // Google Play Termux's Android linker wrapper exposes a duplicated Node
  // path in the kernel cmdline: node, /data/.../bin/node, gateway.cjs.
  // Recognize only the exact current Termux Node executable as that
  // duplicate. On restart Node's own launcher recreates the wrapper.
  const trustedNode=realPath(execPath);
  const termuxNode=/^\/data\/(?:data|user\/\d+)\/[^/]+\/files\/usr\/bin\/node(?:js)?$/.test(trustedNode);
  const duplicate=termuxNode&&args.length>=3&&path.isAbsolute(args[1])&&/^node(?:js)?$/.test(path.basename(args[1]))&&realPath(args[1])===trustedNode;
  const launchArgStart=duplicate?2:1;
  let scriptIndex=launchArgStart;
  const harmless=/^--(?:no-warnings|trace-warnings|trace-deprecation|no-deprecation|enable-source-maps|disable-warning=DEP[0-9]+|max[-_]old[-_]space[-_]size=[0-9]+)$/;
  while(scriptIndex<args.length&&harmless.test(args[scriptIndex]))scriptIndex++;
  if(args[scriptIndex]==='--')scriptIndex++;
  if(scriptIndex>=args.length||args[scriptIndex].startsWith('-')||realPath(path.resolve(cwd,args[scriptIndex]))!==realPath(file))return null;
  // Never mistake an argument to a different program for this server.
  // Fail closed on additional instances of the gateway script token.
  if(args.slice(scriptIndex+1).some(arg=>path.basename(arg)==='gateway-corrected.cjs'))return null;
  let exe;
  try{exe=readLink(root+'/exe');}
  catch(e){
   if(!['EACCES','EPERM','ENOENT'].includes(e?.code)||!path.isAbsolute(args[0])||realPath(args[0])!==realPath(execPath))return null;
   exe=execPath;
  }
  if(duplicate){
   const actual=realPath(exe);
   const linker=/^\/(?:system\/bin|apex\/com\.android\.runtime\/bin)\/linker(?:64)?$/.test(actual);
   if(actual!==trustedNode&&!linker)return null;
   // Spawn the verified Node executable with the normalized arguments,
   // not the Android linker, and not a second Node path.
   exe=execPath;
  }else{
   if(!/^node(?:js)?$/.test(path.basename(exe)))return null;
   if(realPath(exe)!==trustedNode&&(!path.isAbsolute(args[0])||realPath(exe)!==realPath(args[0])))return null;
  }
  const raw=readFile(root+'/stat','utf8'),fields=raw.slice(raw.lastIndexOf(')')+2).split(' '),started=fields[19];
  if(!/^\d+$/.test(started))return null;
  const env=Object.fromEntries(readFile(root+'/environ','utf8').split('\0').filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));
  return {pid,identity:pid+':'+started,args,launchArgs:args.slice(launchArgStart),cwd,exe,env};
 }catch{return null}
}
function makeSystemIO({home=os.homedir()}={}){
 const dir=path.join(home,'.man-cave-upper-tv'),file=path.join(dir,'gateway-corrected.cjs'),pointer=path.join(dir,'nfl-nba-release-revision.txt');
 function regular(p){const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink())throw Error('Unexpected gateway file type');return st;}
 function proc(pid){return recognizeGatewayProcess(pid,file);}
 function active(){return fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(x=>proc(Number(x))).filter(Boolean);}
 function sole(){
  const list=active();if(list.length===1)return list[0];
  // Report only diagnostic presence and permission codes, never cmdline
  // contents, paths of other processes, or environment variable values.
  const candidates=[];
  for(const n of fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x))){
   const p='/proc/'+n;
   try{
    const args=fs.readFileSync(p+'/cmdline','utf8').split('\0').filter(Boolean);
    if(!args.slice(1).some(x=>path.basename(x)==='gateway-corrected.cjs'))continue;
    const probe=(fn)=>{try{fn();return 'ok'}catch(e){return e?.code||'unavailable'}};
    candidates.push('pid '+n+' argc '+args.length+' layout '+args.map(x=>/^node(?:js)?$/.test(path.basename(x))?'node':path.basename(x)==='gateway-corrected.cjs'?'gateway':x==='--'?'delimiter':x.startsWith('-')?'option':'argument').join(',')+' cwd '+probe(()=>fs.readlinkSync(p+'/cwd'))+' exe '+probe(()=>fs.readlinkSync(p+'/exe'))+' stat '+probe(()=>fs.readFileSync(p+'/stat'))+' env '+probe(()=>fs.readFileSync(p+'/environ')));
   }catch{}
  }
  throw Error('Expected exactly one recognized running gateway process ('+list.length+' recognized; '+(candidates.join('; ')||'no gateway script process visible')+')');
 }
 async function inspect(){
  regular(file);regular(pointer);
  const p=sole();
  const prefix=p.env.PREFIX||process.env.PREFIX;
  if(prefix&&fs.existsSync(path.join(prefix,'var/service/upper-board-gateway/run')))throw Error('Managed gateway detected; this installer will not alter its launcher');
  for(const k of ['UPPER_TV_INTEGRATED','UPPER_TV_FOOTBALL_PREVIEW','UPPER_TV_LOCAL_SCENES','UPPER_TV_LOCAL_FX'])if(p.env[k]!=='1')throw Error('Existing gateway options differ; no changes made');
  const release=p.env.UPPER_TV_NFL_NBA_REVISION||fs.readFileSync(pointer,'utf8').trim();
  return {...p,revision:release,fallback:p.env.UPPER_TV_REVISION,pointer:fs.readFileSync(pointer,'utf8').trim(),pointerBytes:fs.readFileSync(pointer),source:fs.readFileSync(file,'utf8'),fileMode:regular(file).mode&0o777,pointerMode:regular(pointer).mode&0o777};
 }
 async function health(revision,cinematic,identity){
  let error;
  for(let attempt=0;attempt<20;attempt++){
   try{
    if(sole().identity!==identity)throw Error('Running gateway identity changed');
    const [follow,status,assignment]=await Promise.all(['/follow.html','/nfl-nba-release-status','/assignment'].map(n=>get(LOCAL+n)));
    const page=text(follow.body),release=JSON.parse(text(status.body)),a=JSON.parse(text(assignment.body));
    if(!page.includes('releasePhase(a)')||!release.enabled||!a||typeof a.mode!=='string')throw Error('Gateway route/assignment not healthy');
    if(cinematic&&(!release.cinematic||release.revision!==revision||!page.includes('/cinematic-gateway-fx-bootstrap.mjs')))throw Error('Active cinematic release not verified');
    if(cinematic){
     const paths=['/five-board-fx.mjs','/five-board-fx-model.mjs','/cinematic-gateway-fx-bootstrap.mjs','/cinematic-team-branding.mjs','/five-board-fx.css','/nfl-cinematic-data.mjs','/private-coach-assets.mjs','/nba-review/cinematic.css','/nba-review/cinematic-phase.mjs','/nba-review/nba-model.mjs','/nfl-field-assets/den.jpg','/nba-review/asset/courts/bos.jpg'];
     await Promise.all(paths.map(async p=>{const v=await get(LOCAL+p),body=v.body;if(p.endsWith('.jpg')){if(body[0]!==255||body[1]!==216)throw Error('Invalid image '+p)}else if(p.endsWith('.css')){if(!/^text\/css/i.test(v.type)||body.length<50)throw Error('Invalid CSS '+p)}else if(!/javascript/i.test(v.type)||body.length<50)throw Error('Invalid module '+p);}));
    }
    if(cinematic){const vault=JSON.parse(text((await get(LOCAL+'/private-coach/status')).body));if(typeof vault.installed!=='boolean')throw Error('Private coach vault status unavailable');}
    if(sole().identity!==identity)throw Error('Running gateway changed during health check');
    return;
   }catch(e){error=e;await wait(750);}
  }throw error||Error('Gateway health timeout');
 }
 async function checkRelease(revision){
  const fallback=await get(BASE+FALLBACK+'/virtual-playing-surface-model-v2.mjs');
  if(!text(fallback.body).includes('20261226-field-clean-r3'))throw Error('Original immutable R3 fallback not verified');
  // Check exact candidate files from immutable Git commit before any write.
  // Syntax (module parse) is tested in CI; verify bytes and expected route transforms here.
  for(const name of REQUIRED){
   const {body}=await get(BASE+revision+'/'+name);
   if(name.endsWith('.jpg')){if(body[0]!==255||body[1]!==216)throw Error('Invalid candidate image '+name)}
   else if(body.length<50||/^\s*<!doctype html/i.test(text(body))&&!name.endsWith('.html'))throw Error('Invalid candidate content '+name);
  }
 }
 async function backup(before){
  const tag=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(4).toString('hex');
  const files={source:file+'.before-cinematic-'+tag,pointer:pointer+'.before-cinematic-'+tag};
  fs.copyFileSync(file,files.source,fs.constants.COPYFILE_EXCL);fs.copyFileSync(pointer,files.pointer,fs.constants.COPYFILE_EXCL);
  if(digest(fs.readFileSync(files.source))!==digest(before.source)||digest(fs.readFileSync(files.pointer))!==digest(before.pointerBytes))throw Error('Gateway backup does not match inspected source');
  return files;
 }
 async function stop(identity,{ifGone=false}={}){
  const list=active(),p=list.find(x=>x.identity===identity);
  if(!p){if(ifGone&&!list.length)return;throw Error('Gateway process changed unexpectedly; no signal sent');}
  if(list.length!==1)throw Error('Another gateway process is present; no signal sent');
  process.kill(p.pid,'SIGTERM');
  for(let i=0;i<60;i++){await wait(100);if(!active().some(x=>x.identity===identity)){if(active().length)throw Error('Another gateway appeared during shutdown');return;}}
  throw Error('Gateway failed to stop; no forced kill');
 }
 async function install(source,revision,before){
  if(active().length||digest(fs.readFileSync(file))!==digest(before.source)||digest(fs.readFileSync(pointer))!==digest(before.pointerBytes))throw Error('Files or gateway changed after preflight');
  atomic(file,source,before.fileMode);atomic(pointer,revision+'\n',before.pointerMode);
 }
 async function restore(backup,before){
  if(active().length)throw Error('An unexpected gateway is running; refused to overwrite');
  if(!backup||digest(fs.readFileSync(backup.source))!==digest(before.source)||digest(fs.readFileSync(backup.pointer))!==digest(before.pointerBytes))throw Error('Verified backup unavailable');
  atomic(file,fs.readFileSync(backup.source),before.fileMode);atomic(pointer,fs.readFileSync(backup.pointer),before.pointerMode);
 }
 async function start(before){
  if(active().length)throw Error('A gateway is already running');
  const fd=fs.openSync(path.join(dir,'gateway-restart.log'),'a',0o600);
  try{
   const env={...before.env};if(before.revision!==(before.env.UPPER_TV_NFL_NBA_REVISION||before.pointer))env.UPPER_TV_NFL_NBA_REVISION=before.revision;
   const child=cp.spawn(before.exe,before.launchArgs||before.args.slice(1),{cwd:before.cwd,env,detached:true,stdio:['ignore',fd,fd]});
   let spawnError=null;child.on('error',e=>{spawnError=e});child.unref();
   for(let i=0;i<40;i++){if(spawnError)throw spawnError;const p=proc(child.pid);if(p){if(active().length!==1)throw Error('Duplicate gateway process');return p.identity;}await wait(100);}
   throw Error('Gateway failed to start');
  }finally{fs.closeSync(fd);}
 }
 async function recoverStoppedOriginal(before){
  // A delayed SIGTERM can time out even though the old process exits just
  // afterwards. Files have not been written in this branch; only restart
  // if the original source/pointer still match and no gateway is running.
  if(digest(fs.readFileSync(file))!==digest(before.source)||digest(fs.readFileSync(pointer))!==digest(before.pointerBytes))throw Error('Original files changed');
  const list=active();
  if(list.length===0){const id=await start(before);await health(before.revision,false,id);return;}
  if(list.length!==1||list[0].identity!==before.identity)throw Error('Unexpected gateway process');
  await health(before.revision,false,before.identity);
 }
 return {inspect,health,checkRelease,backup,stop,install,restore,start,recoverStoppedOriginal};
}
module.exports={recognizeGatewayProcess,patchInstalled,validateCandidate,runUpgrade,makeSystemIO,EXTRA,REQUIRED,CURRENT_RELEASE,FALLBACK,MARKER,createPrivateCoachVault};
if(require.main===module){
 const [revision,flag,...extra]=process.argv.slice(2);
 if(extra.length||flag!==undefined&&flag!=='--apply'){console.error('Usage: node upgrade-nfl-nba-cinematic-gateway.cjs <tested-commit> [--apply]');process.exitCode=2;}
 else runUpgrade(makeSystemIO(),{revision,apply:flag==='--apply'}).then(r=>{console.log(r.status==='ready'?'READY: existing gateway, rollback backup plan and exact candidate verified. Nothing changed.':r.status==='already-installed'?'READY: cinematic revision already active and verified. Nothing changed.':'SUCCESS: cinematic gateway release active. Original top-right address and R3 fallback retained.');if(flag==='--apply'){try{const vault=createPrivateCoachVault({dir:path.join(os.homedir(),'.man-cave-upper-tv','coach-private')});if(!vault.status().installed)console.log('PRIVATE COACH IMPORT (open once from iPhone on home Wi-Fi): '+LOCAL+'/private-coach/import#'+vault.issueToken());else console.log('Private coach pack already installed.');}catch(e){console.log('Private coach import setup failed; gateway remains active: '+e.message);}}})
 .catch(e=>{console.error('STOPPED: '+e.message);process.exitCode=1;});
}
