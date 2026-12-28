'use strict';
// NCAA-only extension to existing V2 gateway; original NFL/NBA pointer unchanged.
const vm=require('node:vm'),http=require('node:http'),https=require('node:https'),crypto=require('node:crypto');
const legacy=require('./upgrade-nfl-nba-cinematic-gateway.cjs');
const BASE='https://raw.githubusercontent.com/Broncos5523/left-right-/',LOCAL='http://192.168.4.27:8794',MARK='MAN_CAVE_CBB_RELEASE_V1';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),sha=x=>/^[a-f0-9]{40}$/.test(String(x||''));
const ALLOWED=["cbb-review/cbb-gateway-bootstrap.mjs", "cbb-review/cbb-phase-router.mjs", "cbb-review/cbb-receiver-fx.mjs", "cbb-review/cbb-takeover-model.mjs", "cbb-review/cbb-five-board-fx.mjs", "cbb-review/cbb-five-board-fx.css", "cbb-review/cbb-model.mjs", "cbb-review/cbb-artwork.mjs", "cbb-review/cinematic-model.mjs", "cbb-review/cinematic-phase.mjs", "cbb-review/cinematic.css", "cbb-review/cbb-private-coaches.mjs", "cbb-review/basketball-phase-preview.html", "cbb-review/court-preview.html", "cbb-review/asset/generic-court.svg", "assets/cbb-courts/333.jpg", "assets/cbb-courts/12.jpg", "assets/cbb-courts/9.jpg", "assets/cbb-courts/8.jpg", "assets/cbb-courts/2.jpg", "assets/cbb-courts/252.jpg", "assets/cbb-courts/239.jpg", "assets/cbb-courts/68.jpg", "assets/cbb-courts/103.jpg", "assets/cbb-courts/2086.jpg", "assets/cbb-courts/25.jpg", "assets/cbb-courts/2132.jpg", "assets/cbb-courts/228.jpg", "assets/cbb-courts/38.jpg", "assets/cbb-courts/36.jpg", "assets/cbb-courts/156.jpg", "assets/cbb-courts/305.jpg", "assets/cbb-courts/150.jpg", "assets/cbb-courts/57.jpg", "assets/cbb-courts/52.jpg", "assets/cbb-courts/278.jpg", "assets/cbb-courts/46.jpg", "assets/cbb-courts/61.jpg", "assets/cbb-courts/59.jpg", "assets/cbb-courts/2250.jpg", "assets/cbb-courts/248.jpg", "assets/cbb-courts/356.jpg", "assets/cbb-courts/84.jpg", "assets/cbb-courts/2294.jpg", "assets/cbb-courts/66.jpg", "assets/cbb-courts/2305.jpg", "assets/cbb-courts/2306.jpg", "assets/cbb-courts/96.jpg", "assets/cbb-courts/99.jpg", "assets/cbb-courts/97.jpg", "assets/cbb-courts/269.jpg", "assets/cbb-courts/120.jpg", "assets/cbb-courts/2390.jpg", "assets/cbb-courts/130.jpg", "assets/cbb-courts/127.jpg", "assets/cbb-courts/135.jpg", "assets/cbb-courts/344.jpg", "assets/cbb-courts/142.jpg", "assets/cbb-courts/152.jpg", "assets/cbb-courts/158.jpg", "assets/cbb-courts/153.jpg", "assets/cbb-courts/77.jpg", "assets/cbb-courts/87.jpg", "assets/cbb-courts/194.jpg", "assets/cbb-courts/201.jpg", "assets/cbb-courts/197.jpg", "assets/cbb-courts/145.jpg", "assets/cbb-courts/2483.jpg", "assets/cbb-courts/204.jpg", "assets/cbb-courts/213.jpg", "assets/cbb-courts/221.jpg", "assets/cbb-courts/2507.jpg", "assets/cbb-courts/2509.jpg", "assets/cbb-courts/164.jpg", "assets/cbb-courts/2567.jpg", "assets/cbb-courts/21.jpg", "assets/cbb-courts/2550.jpg", "assets/cbb-courts/2579.jpg", "assets/cbb-courts/2599.jpg", "assets/cbb-courts/24.jpg", "assets/cbb-courts/183.jpg", "assets/cbb-courts/2628.jpg", "assets/cbb-courts/2633.jpg", "assets/cbb-courts/251.jpg", "assets/cbb-courts/245.jpg", "assets/cbb-courts/326.jpg", "assets/cbb-courts/2641.jpg", "assets/cbb-courts/2116.jpg", "assets/cbb-courts/26.jpg", "assets/cbb-courts/41.jpg", "assets/cbb-courts/30.jpg", "assets/cbb-courts/254.jpg", "assets/cbb-courts/328.jpg", "assets/cbb-courts/238.jpg", "assets/cbb-courts/222.jpg", "assets/cbb-courts/258.jpg", "assets/cbb-courts/259.jpg", "assets/cbb-courts/154.jpg", "assets/cbb-courts/264.jpg", "assets/cbb-courts/265.jpg", "assets/cbb-courts/277.jpg", "assets/cbb-courts/275.jpg", "assets/cbb-courts/2752.jpg"];
function exact(s,a,b){if(s.split(a).length!==2)throw Error('Gateway layout changed: '+a.slice(0,65));return s.replace(a,b)}
function transform(name,src){
 const photo=u=>typeof u==='string'&&u.indexOf('https://a.espncdn.com/i/')===0?u.replace('https://a.espncdn.com','/espn-image'):u;
 if(name==='cbb-review/cbb-model.mjs')src=src.replace('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=','/summary?league=CBB&event=').replace("?u:''","?u.replace('https://a.espncdn.com','/espn-image'):''");
 if(name==='cbb-review/cinematic-phase.mjs')src=src.replace('if(u)im.src=u;','if(u)im.src=typeof u==="string"?u.replace("https://a.espncdn.com","/espn-image"):u;');
 if(name==='cbb-review/court-preview.html'){
  src=src.replace('const img=(id,src)=>{','const gatewayPhoto='+photo.toString()+';const img=(id,src)=>{src=gatewayPhoto(src);');
  src=src.replace('im.src=p?.photo||t.logo||cdn(logo(t));','im.src=gatewayPhoto(p?.photo||t.logo||cdn(logo(t)));');
  src=src.replace(/im\.src=team\.logo\|\|cdn\(logo\(team\)\);/g,'im.src=gatewayPhoto(team.logo||cdn(logo(team)));');
 }
 return src;
}
function patchInstalled(source,revision){
 if(!sha(revision)||!source.includes(legacy.MARKER)||!source.includes("const HOST='192.168.4.27',PORT=8794")||!source.includes('privateCoachVault')||!source.includes('nflNbaRoot'))throw Error('Expected existing V2 cinematic gateway; no changes made.');
 if(source.includes(MARK)){if(!source.includes('const cbbRevision='+JSON.stringify(revision)))throw Error('A different college release is installed; no changes made');return source}
 const start=source.indexOf('const followPage='),end=source.indexOf('\n',start);if(start<0||end<0)throw Error('Follow page not recognized');
 const literal=source.slice(start+'const followPage='.length,end).trim();let page=new vm.Script('('+literal.slice(0,-1)+')').runInNewContext({}, {timeout:100});
 page=exact(page,'</body>','<script type="module" src="/cbb-review/cbb-gateway-bootstrap.mjs"></script></body>');
 let out=source.slice(0,start)+'const followPage='+JSON.stringify(page)+';'+source.slice(end);
 const helper=`
 // ${MARK}
 const cbbRevision=${JSON.stringify(revision)},cbbRoot="https://raw.githubusercontent.com/Broncos5523/left-right-/"+cbbRevision+"/";
 const cbbAllowed=new Set(${JSON.stringify(ALLOWED)});
 const cbbCache=new Map();let cbbBytes=0;
 const cbbTransform=${transform.toString()};
 async function cbbAsset(name,request){
  if(cbbCache.has(name))return cbbCache.get(name);
  const {body}=await request(cbbRoot+name);const ext=name.split('.').pop(),type=({html:'text/html; charset=utf-8',mjs:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',jpg:'image/jpeg',svg:'image/svg+xml'})[ext];
  if(!type||!Buffer.isBuffer(body)||!body.length||body.length>12000000||ext==='jpg'&&(body[0]!==255||body[1]!==216))throw Error('Invalid NCAA release asset');
  const payload=['html','mjs','css'].includes(ext)?Buffer.from(cbbTransform(name,body.toString('utf8'))):body,v={type,body:payload};
  while(cbbCache.size&&(cbbCache.size>=24||cbbBytes+payload.length>24000000)){const k=cbbCache.keys().next().value;cbbBytes-=cbbCache.get(k).body.length;cbbCache.delete(k)}cbbCache.set(name,v);cbbBytes+=payload.length;return v;
 }
 `;
 out=exact(out,'function createServer({readAssignment=assignment,',helper+'\nfunction createServer({readAssignment=assignment,');
 const route=`
 if(p==='/cbb-release-status')return send(res,200,'application/json',JSON.stringify({enabled:!!allowFootballPreview,revision:cbbRevision}));
 if(allowFootballPreview&&cbbAllowed.has(p.slice(1))){const asset=await cbbAsset(p.slice(1),request);return send(res,200,asset.type,asset.body)}
 `;
 out=exact(out,'const name=p.slice(1);',route+'\n const name=p.slice(1);');
 new vm.Script(out);legacy.validateCandidate(out);return out;
}
function get(u){return new Promise((resolve,reject)=>{const r=(u.startsWith('https:')?https:http).get(u,{headers:{'User-Agent':'ManCave-NCAA-Upgrade/1'}},x=>{if(x.statusCode!==200){x.resume();reject(Error('HTTP '+x.statusCode+' '+new URL(u).pathname));return}let buffers=[],n=0;x.on('data',b=>{n+=b.length;if(n>12000000)x.destroy(Error('Asset too large'));else buffers.push(b)});x.on('end',()=>resolve(Buffer.concat(buffers)));x.on('error',reject)});r.setTimeout(12000,()=>r.destroy(Error('Request timeout')));r.on('error',reject)})}
async function healthCbb(revision){
 for(let i=0;i<20;i++){try{const a=JSON.parse((await get(LOCAL+'/cbb-release-status')).toString());if(!a.enabled||a.revision!==revision)throw Error('College release identity differs');const [html,img]=await Promise.all([get(LOCAL+'/cbb-review/court-preview.html'),get(LOCAL+'/assets/cbb-courts/12.jpg')]);if(!html.toString().includes('NCAA')||img[0]!==255||img[1]!==216)throw Error('College asset check failed');return}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,750))}}
}
async function run({revision,apply=false,io=legacy.makeSystemIO(),check=async()=>{for(const name of ['cbb-review/cbb-gateway-bootstrap.mjs','cbb-review/cbb-receiver-fx.mjs','cbb-review/court-preview.html','assets/cbb-courts/12.jpg','assets/cbb-courts/66.jpg']){const bytes=await get(BASE+revision+'/'+name);if(name.endsWith('.jpg')&&(bytes[0]!==255||bytes[1]!==216))throw Error('Bad artwork '+name)}},health=healthCbb}){
 const before=await io.inspect();
 if(!sha(before.revision)||before.pointer!==before.revision||before.fallback!==legacy.FALLBACK||!before.identity)throw Error('Existing pointer or fallback unverified; no changes made');
 const proposed=patchInstalled(before.source,revision);
 await io.health(before.revision,true,before.identity);if(proposed===before.source){await health(revision);return {status:'already-installed'}}
 await check();const current=await io.inspect();if(current.identity!==before.identity||hash(current.source)!==hash(before.source)||current.pointer!==before.pointer)throw Error('Gateway changed; no changes made');
 if(!apply)return {status:'ready'};
 let backup,restarted,stopped=false;
 try{backup=await io.backup(before);await io.stop(before.identity);stopped=true;await io.install(proposed,before.revision,before,backup);restarted=await io.start(before);await io.health(before.revision,true,restarted);await health(revision);return {status:'installed',backup}}
 catch(e){if(stopped){if(restarted)await io.stop(restarted,{ifGone:true});await io.restore(backup,before);const id=await io.start(before);await io.health(before.revision,true,id);throw Error('NCAA upgrade stopped; original NFL/NBA gateway restored and verified: '+e.message)}if(backup&&io.recoverStoppedOriginal)await io.recoverStoppedOriginal(before);throw e}
}
module.exports={patchInstalled,transform,run,ALLOWED};
if(require.main===module){const [revision,flag,...extra]=process.argv.slice(2);if(!sha(revision)||extra.length||flag&&flag!=='--apply'){console.error('Usage: node upgrade-cbb-local-gateway.cjs <verified-revision> [--apply]');process.exitCode=2}else run({revision,apply:flag==='--apply'}).then(r=>console.log('SUCCESS: NCAA gateway '+r.status+'; original NFL/NBA release retained.')).catch(e=>{console.error('STOPPED: '+e.message);process.exitCode=1})}
