// Local-only Harmony proof of concept. Node.js >=22; no dependencies.
// Configure on the device, not in this repository:
// HARMONY_IP=... HARMONY_ID=... HARMONY_DEVICE=... node harmony-bridge.mjs
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
const ip=process.env.HARMONY_IP, hub=process.env.HARMONY_ID, device=process.env.HARMONY_DEVICE;
const port=Number(process.env.PORT || 8787);
if (!ip || !hub || !device || typeof WebSocket !== 'function') throw new Error('Node 22+ and HARMONY_IP, HARMONY_ID, HARMONY_DEVICE required');
const token=process.env.HARMONY_TOKEN || randomBytes(16).toString('hex');
const allowed=new Set(['PowerOn','PowerOff','VolumeUp','VolumeDown','Mute','MuteOn','MuteOff']);
let busy=false;
function command(key) {
  return new Promise((resolve,reject)=>{
    const id=randomUUID(), ws=new WebSocket('ws://'+ip+':8088/?domain=svcs.myharmony.com&hubId='+encodeURIComponent(hub));
    let done=false;
    function finish(error,value){if(done)return;done=true;clearTimeout(timer);try{ws.close()}catch{};error?reject(error):resolve(value);}
    const timer=setTimeout(()=>finish(new Error('Hub response timeout; equipment state unknown')),5000);
    ws.addEventListener('open',()=>{try{ws.send(JSON.stringify({hubId:hub,timeout:30,hbus:{cmd:'vnd.logitech.harmony/vnd.logitech.harmony.engine?holdAction',id,params:{status:'pressrelease',timestamp:'0',verb:'render',action:JSON.stringify({command:key,type:'IRCommand',deviceId:device})}}}))}catch(e){finish(e)}});
    ws.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(String(m.id)!==id)return;if(Number(m.code)===200)finish(null,{accepted:true});else finish(new Error('Hub returned '+String(m.code)));}catch{}});
    ws.addEventListener('error',()=>finish(new Error('WebSocket connection failed')));
    ws.addEventListener('close',()=>finish(new Error('Connection closed before acknowledgment')));
  });
}
const page='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Harmony Local Test</title><style>body{background:#101820;color:#fff;font:18px system-ui;padding:20px;max-width:500px;margin:auto}button,input{font:inherit;padding:14px;margin:5px;border-radius:9px}button{background:#123a50;color:white;border:1px solid #39cfff}input[type="password"]{width:85%}input[type="checkbox"]{width:auto}</style><h1>Harmony Local Test</h1><p>Enter the session code displayed on the bridge device. Commands are limited to the configured soundbar.</p><input id="code" type="password" placeholder="Session code" autocomplete="off"><label><input type="checkbox" id="remember" checked> Remember on this device</label><button type="button" id="forget">Forget saved code</button><div id="buttons"></div><p id="status" role="status"></p><script>const s=document.getElementById("status"),code=document.getElementById("code"),remember=document.getElementById("remember"),storageKey="mancave.harmony.code.v1";function forget(){try{localStorage.removeItem(storageKey)}catch{};code.value="";remember.checked=false;s.textContent="Saved code cleared."}try{const saved=localStorage.getItem(storageKey);if(saved)code.value=saved}catch{};document.getElementById("forget").onclick=forget;remember.onchange=()=>{if(!remember.checked){try{localStorage.removeItem(storageKey)}catch{}}};let busy=false;for(const cmd of ["PowerOn","PowerOff","VolumeUp","VolumeDown","Mute"]){const b=document.createElement("button");b.textContent=cmd;b.onclick=async()=>{if(busy)return;busy=true;s.textContent="Sending…";try{const r=await fetch("/command",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+document.getElementById("code").value},body:JSON.stringify({command:cmd})});const j=await r.json();if(r.ok&&remember.checked){try{localStorage.setItem(storageKey,code.value)}catch{}}if(r.status===401){try{localStorage.removeItem(storageKey)}catch{}}s.textContent=r.ok?"Hub acknowledged; verify soundbar physically.":j.error}catch(e){s.textContent="Connection failed"}finally{busy=false}};document.getElementById("buttons").append(b)}</script>';
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
http.createServer(async(req,res)=>{
  if(req.method==='GET' && req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'});return res.end(page);}
  if(req.method!=='POST'||req.url!=='/command')return json(res,404,{error:'Not found'});
  if(req.headers.authorization!=='Bearer '+token)return json(res,401,{error:'Invalid session code'});
  if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return json(res,403,{error:'Cross-origin request denied'});
  if(busy)return json(res,429,{error:'Command in progress'});
  busy=true;
  try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024){return json(res,413,{error:'Request too large'});}}
    const key=JSON.parse(body).command;
    if(!allowed.has(key))return json(res,400,{error:'Unsupported command'});
    return json(res,200,await command(key));
  }catch(e){return json(res,502,{error:e.message});}finally{busy=false;}
}).listen(port,'0.0.0.0',()=>console.log('Local test on port '+port+'; session code: '+token+'\nUse only on trusted LAN. Do not forward port.'));
