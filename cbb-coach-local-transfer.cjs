'use strict';
// Temporary LAN-only bridge. No edits to any running gateway, Firebase,
// controller, assignment or TV board. Private bytes remain on the LAN/browser.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),cp=require('node:child_process');
const HOST='192.168.4.27',PORT=8795,PUBLIC='https://broncos5523.github.io/left-right-/',SIZE=90000;
const names={"12":"Tommy Lloyd","2599":"Rick Pitino","66":"T.J. Otzelberger","333":"Nate Oats","9":"Randy Bennett","8":"John Calipari","2":"Steven Pearl","252":"Kevin Young","239":"Scott Drew","68":"Leon Rice","103":"Luke Murray","2086":"Ronald Nored","25":"Mark Madsen","2132":"Jerrod Calhoun","228":"Brad Brownell","38":"Tad Boyle","36":"Ali Farokhmanesh","156":"Alan Huss","305":"Chris Holtmann","150":"Jon Scheyer","57":"Todd Golden","52":"Luke Loucks","278":"Vance Walberg","46":"Ed Cooley","61":"Mike White","59":"Scott Cross","2250":"Mark Few","248":"Kelvin Sampson","356":"Brad Underwood","84":"Darian DeVries","2294":"Ben McCollum","2305":"Bill Self","2306":"Casey Alexander","96":"Mark Pope","97":"Pat Kelsey","269":"Shaka Smart","120":"Buzz Williams","2390":"Jai Lucas","130":"Mike Boynton Jr.","127":"Tom Izzo","135":"Niko Medved","344":"Chris Jans","142":"Dennis Gates","152":"Justin Gainey","158":"Fred Hoiberg","153":"Michael Malone","77":"Chris Collins","87":"Micah Shrewsberry","194":"Jake Diebler","201":"Porter Moser","197":"Steve Lutz","145":"Chris Beard","2483":"Tony Stubblefield","204":"Justin Joyner","213":"Mike Rhoades","221":"Jeff Capel","2507":"Bryan Hodgson","2509":"Matt Painter","164":"Steve Pikiell","2567":"Andy Enfield","21":"Brian Dutcher","2550":"Shaheen Holloway","2579":"Lamont Paris","24":"Kyle Smith","183":"Gerry McNamara","2628":"Jamie Dixon","2633":"Rick Barnes","251":"Sean Miller","245":"Bucky McMillan","326":"Terrence Johnson","2641":"Grant McCasland","2116":"Johnny Dawkins","26":"Mick Cronin","41":"Dan Hurley","30":"Eric Musselman","254":"Alex Jensen","328":"Ben Jacobson","238":"Mark Byington","222":"Kevin Willard","258":"Ryan Odom","259":"Mike Young","154":"Steve Forbes","264":"Danny Sprinkle","265":"David Riley","277":"Ross Hodge","275":"Greg Gard","2752":"Richard Pitino","2168":"Anthony Grant","235":"Penny Hardaway","2440":"Steve Alford","167":"Eric Olen","139":"Josh Schertz","2439":"Josh Pastner","2670":"Phil Martelli Jr.","2724":"Paul Mills","99":"Will Wade"};
function validatePack(p){
 if(p?.schema!==1||p.league!=='CBB'||p.privateUseOnly!==true||!Array.isArray(p.entries)||p.entries.length!==96)throw Error('Complete private NCAA pack required');
 const seen=new Set();for(const e of p.entries){const key=String(e.teamId);if(!Object.hasOwn(names,key)||names[key]!==e.name||seen.has(key)||e.contentType!=='image/webp'||typeof e.imageBase64!=='string'||e.imageBase64.length>1400000)throw Error('Invalid NCAA portrait metadata');const b=Buffer.from(e.imageBase64,'base64');if(b.length<32||b.length>1024*1024||b.subarray(0,4).toString()!=='RIFF'||b.subarray(8,12).toString()!=='WEBP'||crypto.createHash('sha256').update(b).digest('hex')!==e.sha256)throw Error('Portrait integrity check failed');seen.add(key)}return JSON.stringify(p);
}
function safeReturn(x,side){try{const u=new URL(x,PUBLIC);if(u.origin===new URL(PUBLIC).origin&&u.pathname===new URL(side+'.html',PUBLIC).pathname){u.hash='';return u.href}}catch{}return PUBLIC+side+'.html'}
function browserHTML(title,url){const js=JSON.stringify(url).replace(/</g,'\\u003c').replace(/>/g,'\\u003e');return '<!doctype html><html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Private coach setup</title><body style="background:#000;color:white;font:22px Arial"><h1>'+title+'</h1><script>location.replace('+js+')</script></body></html>'}
function makeTransfer(pack,{host=HOST,port=PORT,origin=PUBLIC,now=()=>Date.now(),onDone=()=>{}}={}){
 const raw=validatePack(pack),chunks=[];for(let k=0;k<raw.length;k+=SIZE)chunks.push(raw.slice(k,k+SIZE));
 const local='http://'+host+':'+port,limit=now()+30*60*1000,state=Object.fromEntries(['left','right'].map(side=>[side,{token:crypto.randomBytes(24).toString('hex'),code:crypto.randomBytes(6).toString('hex'),returnURL:safeReturn('',side),ip:null,next:0,done:false}]));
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
   s.done=true;send(res,200,'text/html',browserHTML('96 NCAA portraits installed · returning to original board',s.returnURL));onDone(side);return;
  }
  const i=Number(index);if(index==null||!Number.isInteger(i)||i<0||i>=chunks.length||i>s.next||i<s.next-1)return send(res,409,'text/plain','Invalid transfer sequence.');
  if(i===s.next)s.next++;
  const params=new URLSearchParams({t:token,side,i:String(i),n:String(chunks.length),data:chunks[i]});
  const target=origin+'cbb-coach-transfer.html#'+params.toString();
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
 const uploadToken=crypto.randomBytes(24).toString('hex'),uploadPath='/upload/'+uploadToken,MAX=12*1024*1024,expires=Date.now()+30*60*1000;
 let transfer=null,server;const html=(msg)=>'<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>NCAA coach setup</title><body style="background:#000;color:white;font:20px system-ui;padding:20px"><h1>Private NCAA coach setup</h1><p>Choose the downloaded NCAA-96-Private-Coach-Pack.json file. The two wings will install it and return to their regular pages.</p><input id="f" type="file" accept=".json,application/json"><button id="b">Install both wings</button><p id="s">'+msg+'</p><script>document.getElementById("b").onclick=async()=>{const f=document.getElementById("f").files[0],s=document.getElementById("s");if(!f){s.textContent="Choose the downloaded NCAA file.";return}document.getElementById("b").disabled=true;try{const r=await fetch(location.pathname,{method:"POST",body:f,headers:{"Content-Type":"application/json"}});s.textContent=await r.text()}catch(e){s.textContent=e.message}finally{document.getElementById("b").disabled=false}};</script></body></html>';
 function send(res,code,mime,data){res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});res.end(data)}
 function launch(){
  const links=transfer.shortLinks(),devices=findAssignedADB(),known={left:'192.168.4.29:5555',right:'192.168.4.28:5555'};
  for(const side of ['left','right']){
   console.log(side.toUpperCase()+' SETUP: '+links[side]);
   try{
    let d=devices[side],id=d?.id||known[side];if(!d){
      cp.execFileSync('adb',['connect',id],{timeout:6000,stdio:'ignore'});
      if(cp.execFileSync('adb',['-s',id,'get-state'],{timeout:5000,encoding:'utf8'}).trim()!=='device')continue;
      const focused=cp.execFileSync('adb',['-s',id,'shell','dumpsys','window','windows'],{timeout:6000,encoding:'utf8',maxBuffer:1024*1024}).split(/\r?\n/).filter(l=>/mCurrentFocus|mFocusedApp/.test(l)).join(' ');
      if(!focused.includes('com.amazon.cloud9'))continue;
    }else transfer.state[side].returnURL=d.returnURL;
    cp.execFileSync('adb',['-s',id,'shell','am','start','-a','android.intent.action.VIEW','-d',links[side],'-n','com.amazon.cloud9/.browsing.BrowserActivity'],{timeout:8000,stdio:'ignore'});console.log(side.toUpperCase()+' setup opened in Silk.');
   }catch{console.log(side.toUpperCase()+' needs its temporary setup link opened in Silk.')}
  }
 }
 server=http.createServer((req,res)=>{
  const ip=(req.socket.remoteAddress||'').replace(/^::ffff:/,'');
  if(req.headers.host!==HOST+':'+PORT||(!/^192\.168\.(?:4|5|6|7)\.\d+$/.test(ip)&&ip!=='127.0.0.1'))return send(res,403,'text/plain','Local setup only.');
  if(Date.now()>expires)return send(res,410,'text/plain','Private setup expired.');
  const u=new URL(req.url,'http://'+HOST+':'+PORT);
  if(u.pathname!==uploadPath)return transfer?transfer.handle(req,res):send(res,404,'text/plain','Upload the private NCAA pack first.');
  if(req.method==='GET')return send(res,200,'text/html',html(transfer?'Pack accepted. Keep the terminal open.':'Ready for your file.'));
  if(req.method!=='POST'||transfer)return send(res,409,'text/plain','Pack already uploaded or invalid method.');
  let chunks=[],size=0,failed=false;req.on('data',b=>{size+=b.length;if(size>MAX){failed=true;send(res,413,'text/plain','Pack too large');req.destroy()}else chunks.push(b)});
  req.on('end',()=>{if(failed)return;try{const pack=JSON.parse(Buffer.concat(chunks).toString('utf8'));transfer=makeTransfer(pack,{onDone:side=>{console.log('SUCCESS: '+side.toUpperCase()+' wing has all 96 NCAA coach portraits.');if(transfer.complete()){console.log('Both wings installed; closing temporary server.');setTimeout(()=>server.close(),2000)}}});send(res,200,'text/plain','96 NCAA portraits verified. Both wings are installing; keep Termius open.');setTimeout(launch,500)}catch(e){send(res,400,'text/plain','Upload rejected: '+e.message)}});
 });
 server.on('error',e=>{console.error('STOPPED: '+e.message);process.exitCode=1});
 server.listen(PORT,HOST,()=>console.log('Open from your iPhone on home Wi-Fi: http://'+HOST+':'+PORT+uploadPath));
 const timer=setTimeout(()=>{console.log('Private NCAA setup window closed.');server.close()},30*60*1000);timer.unref();
}
