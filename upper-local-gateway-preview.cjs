// Temporary LAN-only upper basketball receiver test. No Firebase writes or device controls.
'use strict';
const http=require('http'),https=require('https');
const HOST='192.168.4.27',PORT=8793;
const revision='e281c9b7815666c9f82dc46eac539b67fa4e7f77';
const root='https://raw.githubusercontent.com/Broncos5523/left-right-/'+revision+'/';
const routes={NBA:'basketball/nba',WNBA:'basketball/wnba',CBB:'basketball/mens-college-basketball'};
const allowed=new Set(['virtual-playing-surface-review-v2.html','virtual-playing-surface-model-v2.mjs','football-personnel.js']);
const localModule="export async function upperSummary(league,id,{signal}={}){const r=await fetch('/summary?league='+encodeURIComponent(league)+'&event='+encodeURIComponent(id),{cache:'no-store',signal});if(!r.ok)throw Error('Local gateway HTTP '+r.status);const d=await r.json();if(String(d?.header?.id)!==String(id))throw Error('Unexpected game');return d}";
const cache=new Map();
function get(url,max=12000000){return new Promise((resolve,reject)=>{const req=https.get(url,{headers:{'User-Agent':'ManCave-LocalGateway/1.0','Accept':'*/*'}},r=>{if(r.statusCode!==200){r.resume();reject(Error('Upstream HTTP '+r.statusCode));return}let n=0;const chunks=[];r.on('data',b=>{n+=b.length;if(n>max)r.destroy(Error('Response too large'));else chunks.push(b)});r.on('error',reject);r.on('end',()=>resolve({body:Buffer.concat(chunks),type:r.headers['content-type']||''}));});req.setTimeout(15000,()=>req.destroy(Error('Upstream timeout')));req.on('error',reject)})}
function send(res,status,type,body){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)}
function local(req){return /^192\.168\.4\.\d{1,3}$/.test(req.socket.remoteAddress||'')}
async function handle(req,res){
 if(!local(req)||req.headers.host!==HOST+':'+PORT||req.method!=='GET')return send(res,403,'text/plain','Local GET only');
 const u=new URL(req.url,'http://'+HOST+':'+PORT),p=u.pathname;
 if(p==='/upper-summary-feed.mjs')return send(res,200,'application/javascript',localModule);
 if(p==='/summary'){
  const league=u.searchParams.get('league'),id=u.searchParams.get('event');
  if(!Object.prototype.hasOwnProperty.call(routes,league)||!/^\d{5,15}$/.test(id||''))return send(res,400,'text/plain','Invalid game');
  const {body}=await get('https://site.api.espn.com/apis/site/v2/sports/'+routes[league]+'/summary?event='+id);
  const d=JSON.parse(body.toString());if(String(d?.header?.id)!==id)throw Error('Wrong game');return send(res,200,'application/json',body);
 }
 if(/^\/espn-image\/i\/(?:headshots|teamlogos)\/[a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp)$/.test(p)&&!p.includes('..')){
  const {body,type}=await get('https://a.espncdn.com'+p.slice('/espn-image'.length),4000000);
  if(!/^image\/(png|jpeg|webp)(?:;|$)/i.test(type))throw Error('Invalid image type');return send(res,200,type,body);
 }
 const name=p.slice(1);
 if(!allowed.has(name))return send(res,404,'text/plain','Not found');
 if(!cache.has(name)){
  const {body}=await get(root+name);let src=body.toString();
  if(name.endsWith('.html')){
   src=src.replace('function image(id,url){','function localImage(u){return typeof u==="string"&&u.indexOf("https://a.espncdn.com/i/")===0?u.replace("https://a.espncdn.com","/espn-image"):u;}\nfunction image(id,url){')
   .replace('el.src=url','el.src=localImage(url)').split('img.src=photo').join('img.src=localImage(photo)');
  }
  cache.set(name,src);
 }
 return send(res,200,name.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',cache.get(name));
}
const server=http.createServer((req,res)=>handle(req,res).catch(e=>{console.error(e.message);if(!res.headersSent)send(res,502,'text/plain','Upstream unavailable');else res.end()}));
server.listen(PORT,HOST,()=>console.log('Local basketball board preview http://'+HOST+':'+PORT));
setTimeout(()=>server.close(),1800000).unref();
