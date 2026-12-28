'use strict';
// Temporary LAN-only bridge. No edits to any running gateway, Firebase,
// controller, assignment or TV board. Private bytes remain on the LAN/browser.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),cp=require('node:child_process');
const HOST='192.168.4.27',PORT=8795,PUBLIC='https://broncos5523.github.io/left-right-/',SIZE=90000;
const teams={NFL:'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH',NBA:'ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'};
function validatePack(p){
 if(p?.schema!==1||p.privateUseOnly!==true||!Array.isArray(p.entries)||p.entries.length!==62)throw Error('Complete installed private pack required');
 const seen=new Set(),entries=[];for(const e of p.entries){const key=e.league+'/'+e.code;if(!teams[e.league]?.split(' ').includes(e.code)||seen.has(key)||typeof e.name!=='string'||!e.name.trim()||(e.contentType!==undefined&&e.contentType!=='image/webp')||typeof e.imageBase64!=='string'||e.imageBase64.length>1400000)throw Error('Invalid private portrait metadata');const b=Buffer.from(e.imageBase64,'base64');if(b.length<32||b.length>1024*1024||b.subarray(0,4).toString()!=='RIFF'||b.subarray(8,12).toString()!=='WEBP'||crypto.createHash('sha256').update(b).digest('hex')!==e.sha256)throw Error('Portrait integrity check failed');seen.add(key);entries.push({...e,contentType:"image/webp"})}return JSON.stringify({...p,entries});
}
function safeReturn(x,side){try{const u=new URL(x,PUBLIC);if(u.origin===new URL(PUBLIC).origin&&u.pathname===new URL(side+'.html',PUBLIC).pathname){u.hash='';return u.href}}catch{}return PUBLIC+side+'.html'}
function browserHTML(title,url){const js=JSON.stringify(url).replace(/</g,'\\u003c').replace(/>/g,'\\u003e');return '<!doctype html><html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Private coach setup</title><body style="background:#000;color:white;font:22px Arial"><h1>'+title+'</h1><script>location.replace('+js+')</script></body></html>'}
function makeTransfer(pack,{host=HOST,port=PORT,origin=PUBLIC,now=()=>Date.now(),onDone=()=>{}}={}){
 const raw=validatePack(pack),chunks=[];for(let k=0;k<raw.length;k+=SIZE)chunks.push(raw.slice(k,k+SIZE));
 const local='http://'+host+':'+port,limit=now()+20*60*1000,state=Object.fromEntries(['left','right'].map(side=>[side,{token:crypto.randomBytes(24).toString('hex'),code:crypto.randomBytes(6).toString('hex'),returnURL:safeReturn('',side),ip:null,next:0,done:false}]));
 function send(res,code,mime,data){res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});res.end(data)}
 function handle(req,res){
  const ip=(req.socket.remoteAddress||'').replace(/^::ffff:/,'');
  if(req.method!=='GET'||req.headers.host!==host+':'+port||(!/^192\.168\.(?:4|5|6|7)\.\d+$/.test(ip)&&ip!=='127.0.0.1'))return send(res,403,'text/plain','Local setup only.');
  if(now()>limit)return send(res,410,'text/plain','Private setup window expired. Return to your original board.');
  const u=new URL(req.url,local);
  const short=u.pathname.match(/^\/s\/(l|r)\/([a-f0-9]{12})$/);
  if(short){
   const side=short[1]==='l'?'left':'right',s=state[side];
   if(s.code!==short[2]||s.done)return send(res,403,'text/plain','Invalid or used private setup link.');
   u.pathname='/transfer/'+side+'/'+s.token+'/0';
  }
  const m=u.pathname.match(/^\/(transfer|done)\/(left|right)\/([a-f0-9]{48})(?:\/(\d+))?$/);
  if(!m)return send(res,404,'text/plain','Private setup link required.');
  const [,action,side,token,index]=m,s=state[side];if(s.token!==token||s.done||s.ip&&s.ip!==ip)return send(res,403,'text/plain','Invalid or used private setup link.');if(!s.ip)s.ip=ip;
  if(action==='done'){
   if(s.next!==chunks.length||index!=null)return send(res,409,'text/plain','Setup incomplete.');
   s.done=true;send(res,200,'text/html',browserHTML('62 portraits installed · returning to original board',s.returnURL));onDone(side);return;
  }
  const i=Number(index);if(index==null||!Number.isInteger(i)||i<0||i>=chunks.length||i>s.next||i<s.next-1)return send(res,409,'text/plain','Invalid transfer sequence.');
  if(i===s.next)s.next++;
  const params=new URLSearchParams({t:token,side,i:String(i),n:String(chunks.length),data:chunks[i]});
  const target=origin+'private-coach-transfer.html#'+params.toString();
  send(res,200,'text/html',browserHTML('Private coach setup · '+(i+1)+' / '+chunks.length,target));
 }
 return {handle,state,links:()=>Object.fromEntries(Object.entries(state).map(([side,s])=>[side,local+'/transfer/'+side+'/'+s.token+'/0'])),shortLinks:()=>Object.fromEntries(Object.entries(state).map(([side,s])=>[side,local+'/s/'+side[0]+'/'+s.code])),complete:()=>Object.values(state).every(s=>s.done)};
}
function findAssignedADB(){
 try{
  const ids=cp.execFileSync('adb',['devices'],{encoding:'utf8',timeout:6000}).split(/\r?\n/).filter(l=>/\tdevice$/.test(l)).map(l=>l.split('\t')[0]),matches={left:[],right:[]};
  for(const id of ids){try{
   // Only use a current Silk activity explicitly carrying one of our known
   // receiver addresses. Never guess by device name, order, or IP.
   const top=cp.execFileSync('adb',['-s',id,'shell','dumpsys','activity','activities'],{encoding:'utf8',timeout:6000,maxBuffer:1024*1024});
   const resumed=top.split(/\r?\n/).filter(l=>/ResumedActivity|mResumedActivity|topResumedActivity/.test(l)).join(' ');
   if(!resumed.includes('com.amazon.cloud9'))continue;
   const urls=[...new Set((top.match(/https:\/\/broncos5523\.github\.io\/left-right-\/(?:left|right)\.html(?:\?[^\s}<>]*)?/g)||[]))];
   const sides=[...new Set(urls.map(u=>new URL(u).pathname.endsWith('/right.html')?'right':'left'))];
   if(sides.length!==1)continue;
   const side=sides[0];matches[side].push({id,returnURL:safeReturn(urls.at(-1),side)});
  }catch{}}
  return Object.fromEntries(Object.entries(matches).filter(([,xs])=>xs.length===1).map(([side,xs])=>[side,xs[0]]));
 }catch{return {}}
}
module.exports={validatePack,makeTransfer,safeReturn};
if(require.main===module){
 const file=path.join(os.homedir(),'.man-cave-upper-tv','coach-private','portraits.json');
 try{
  const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>5*1024*1024)throw Error('Invalid installed portrait file.');
  const pack=JSON.parse(fs.readFileSync(file,'utf8'));
  const service=makeTransfer(pack,{onDone:side=>{console.log('SUCCESS: '+side.toUpperCase()+' wing has all 62 coach portraits.');if(service.complete()){console.log('Both wings installed; closing temporary transfer server.');setTimeout(()=>server.close(),2000)}}});
  const server=http.createServer(service.handle);
  server.on('error',e=>{console.error('STOPPED: '+e.message);process.exitCode=1});
  server.listen(PORT,HOST,()=>{
   console.log('Private image transfer ready for 20 minutes; existing gateway unchanged.');
   const links=service.links(),devices=findAssignedADB();
   for(const side of ['left','right']){
    console.log(side.toUpperCase()+' SETUP: '+service.shortLinks()[side]);const d=devices[side];if(!d)continue;
    service.state[side].returnURL=d.returnURL;
    try{cp.execFileSync('adb',['-s',d.id,'shell','am','start','-a','android.intent.action.VIEW','-d',links[side],'-p','com.amazon.cloud9'],{timeout:8000,stdio:'ignore'});console.log(side.toUpperCase()+' wing setup opened automatically.')}catch{console.log(side.toUpperCase()+' wing needs its setup link opened in Silk.')}
   }
  });
  const timer=setTimeout(()=>{console.log('Private transfer window closed.');server.close()},20*60*1000);timer.unref();
 }catch(e){console.error('STOPPED: '+e.message);process.exitCode=1}
}
