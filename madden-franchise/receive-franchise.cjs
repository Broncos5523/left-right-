'use strict';
// Private, read-only Madden Companion export capture. No EA credentials,
// public endpoint, account integration, controller changes, or league writes.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),net=require('node:net');
const MAX=24*1024*1024,TOTAL=64*1024*1024;
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function createReceiver({root,token,host='127.0.0.1',port=0,log=()=>{},maxBody=MAX,maxTotal=TOTAL}){
 if(!/^[a-f0-9]{36}$/.test(token)||net.isIP(host)!==4||!(host==='127.0.0.1'||/^192\.168\.\d+\.\d+$/.test(host))||!Number.isInteger(port)||port<0||port>65535)throw Error('Expected a local/private LAN address and secret token');
 fs.mkdirSync(root,{recursive:true,mode:0o700}); const previous=fs.existsSync(path.join(root,'index.json'))?JSON.parse(fs.readFileSync(path.join(root,'index.json'),'utf8')):{};
 const index=new Map(Object.entries(previous).filter(([key,v])=>typeof key==='string'&&v&&/^[a-f0-9]{64}\.json$/.test(v.file)&&Number.isInteger(v.bytes)&&fs.existsSync(path.join(root,v.file))));
 const prefix='/'+token;let requests=0;
 const report=()=>({received:index.size,totalBytes:[...index.values()].reduce((a,b)=>a+b.bytes,0),tables:[...index.values()].map(v=>({route:v.route,bytes:v.bytes,keys:v.keys,receivedAt:v.receivedAt}))});
 function respond(res,status,body){res.writeHead(status,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))}
 function display(res){const r=report();const html='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Madden Export Receiver</title><style>body{background:#111827;color:white;font:18px system-ui;padding:20px}a{color:#69ddff}li{font-size:14px;overflow-wrap:anywhere;margin:8px 0}</style><h1>Madden Franchise</h1><p>Received '+r.received+' distinct payloads · '+(r.totalBytes/1048576).toFixed(2)+' MB</p><p>Wait for the Companion App to finish. Refresh this page to see current counts.</p>'+(r.received?'<p><a download href="'+prefix+'/download">Download private franchise export</a></p>':'')+'<ul>'+r.tables.map(x=>'<li>'+esc(x.route)+' · '+Math.round(x.bytes/1024)+' KB</li>').join('')+'</ul>';res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(html)}
 function download(res){if(!index.size)return respond(res,404,{error:'No export received'});const packets=[...index.values()].map(v=>({route:v.route,receivedAt:v.receivedAt,data:JSON.parse(fs.readFileSync(path.join(root,v.file),'utf8'))}));const data=zlib.gzipSync(JSON.stringify({format:'mancave-madden-franchise-v1',packets}),{level:6});res.writeHead(200,{'Content-Type':'application/gzip','Content-Length':data.length,'Content-Disposition':'attachment; filename="madden-franchise-export.json.gz"','Cache-Control':'no-store'});res.end(data)}
 const server=http.createServer((req,res)=>{let pathname;try{pathname=new URL(req.url,'http://local').pathname}catch{return respond(res,400,{error:'Bad request'})}
 if(pathname!==prefix&&!pathname.startsWith(prefix+'/'))return respond(res,404,{error:'Not found'});
 const route=pathname.slice(prefix.length).replace(/^\/+|\/+$/g,'');
 if(req.method==='GET'||req.method==='HEAD'){if(route==='review')return display(res);if(route==='download')return download(res);return respond(res,200,{ok:true,received:index.size})}
 if(req.method!=='POST'&&req.method!=='PUT')return respond(res,405,{error:'Not allowed'});
 if(!route||route.length>240||!/^[-a-zA-Z0-9_./]+$/.test(route)||route.split('/').some(x=>!x||x==='.'||x==='..')||['review','download'].includes(route))return respond(res,400,{error:'Invalid route'});
 const length=Number(req.headers['content-length']);if(Number.isFinite(length)&&length>maxBody)return respond(res,413,{error:'Payload too large'});
 if(requests>=8)return respond(res,429,{error:'Retry shortly'});
 requests++;let size=0,parts=[],failed=false;req.on('data',b=>{if(failed)return;size+=b.length;if(size>maxBody){failed=true;parts=[];respond(res,413,{error:'Payload too large'});return}parts.push(b)});
 req.on('error',()=>{failed=true});req.on('close',()=>{requests=Math.max(0,requests-1)});
 req.on('end',()=>{if(failed)return;try{
 let b=Buffer.concat(parts);if(String(req.headers['content-encoding']).toLowerCase()==='gzip'||(b[0]===31&&b[1]===139))b=zlib.gunzipSync(b,{maxOutputLength:maxBody});if(b.length>maxBody)return respond(res,413,{error:'Payload too large'});
 const data=JSON.parse(b.toString('utf8'));if(!data||typeof data!=='object')return respond(res,400,{error:'Expected franchise JSON'});
 const canonical=Buffer.from(JSON.stringify(data)),current=report().totalBytes-(index.get(route)?.bytes||0);if(current+canonical.length>maxTotal)return respond(res,413,{error:'Storage limit reached'});
 const file=sha(route)+'.json',entry={route,file,bytes:canonical.length,keys:Object.keys(data).slice(0,40),receivedAt:new Date().toISOString()};const filePath=path.join(root,file);
 fs.writeFileSync(filePath+'.tmp',canonical,{mode:0o600});fs.renameSync(filePath+'.tmp',filePath);index.set(route,entry);fs.writeFileSync(path.join(root,'index.json.tmp'),JSON.stringify(Object.fromEntries(index)),{mode:0o600});fs.renameSync(path.join(root,'index.json.tmp'),path.join(root,'index.json'));log('RECEIVED '+route.split('/').at(-1)+' · '+Math.round(canonical.length/1024)+' KB · '+index.size+' tables');respond(res,200,{ok:true});
 }catch(e){log('Export rejected: invalid JSON or write failed');respond(res,400,{error:'Unable to accept this payload'})}})
 });server.requestTimeout=120000;server.headersTimeout=30000;return {server,report,listen:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>resolve(server.address()))}),close:()=>new Promise(resolve=>server.close(resolve))};
}
if(require.main===module){
 const host=process.argv[2],port=Number(process.argv[3]),token=process.argv[4];
 const root=path.join(process.env.HOME,'.man-cave','madden-franchise','incoming');
 const receiver=createReceiver({root,token,host,port,log:console.log});
 receiver.listen().then(a=>{console.log('READY - COMPANION EXPORT URL: http://'+host+':'+a.port+'/'+token);console.log('PRIVATE REVIEW: http://'+host+':'+a.port+'/'+token+'/review');console.log('Keep this window open while exporting. No other boards changed.')}).catch(e=>{console.error(e.message);process.exitCode=1});
 process.on('SIGINT',()=>receiver.close().then(()=>process.exit(0)));
}
module.exports={createReceiver};
