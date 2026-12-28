'use strict';
// This function is embedded into Jason's existing LAN-only gateway during the verified upgrade.
// It contains no photo bytes and never forwards private content to a public service.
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
module.exports={createPrivateCoachVault};
