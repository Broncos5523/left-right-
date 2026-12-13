// Local-only Harmony proof of concept. Node.js >=22; no dependencies.
// Configure on the device, not in this repository:
// HARMONY_IP=... HARMONY_ID=... HARMONY_DEVICE=... node harmony-bridge.mjs
import http from 'node:http';
import { randomUUID } from 'node:crypto';
const ip=process.env.HARMONY_IP, hub=process.env.HARMONY_ID, device=process.env.HARMONY_DEVICE;
const port=Number(process.env.PORT || 8787);
if (!ip || !hub || !device || typeof WebSocket !== 'function') throw new Error('Node 22+ and HARMONY_IP, HARMONY_ID, HARMONY_DEVICE required');
const token=process.env.HARMONY_TOKEN;
if (!/^[0-9a-f]{32}$/.test(token || '')) throw new Error('Missing or invalid persistent HARMONY_TOKEN; refusing to rotate access code');
const groups=[["Power",[["Power on","PowerOn"],["Power off","PowerOff"]]],["Volume",[["Volume −","VolumeDown"],["Mute","Mute"],["Volume +","VolumeUp"]]],["Inputs",[["HDMI 2","InputHdmi2"],["HDMI 3","InputHdmi3"],["Bluetooth","InputBluetooth"]]]];
const allowed=new Set(groups.flatMap(group=>group[1].map(pair=>pair[1])));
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
const page="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Man Cave | Soundbar</title><style>body{background:#0b1420;color:#eaf5ff;font:16px system-ui;padding:20px;max-width:560px;margin:auto}h1{font-size:28px;margin:5px 0}h2{font-size:14px;letter-spacing:.12em;color:#75d9f5;text-transform:uppercase}p{color:#b5c9d8;line-height:1.45}button,input{font:inherit;padding:12px;border-radius:10px}button{min-height:48px;background:#17334b;color:white;border:1px solid #44738e;cursor:pointer}button:disabled{opacity:.55}input[type=password]{width:100%;box-sizing:border-box;background:#102337;color:white;border:1px solid #44738e}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.group{border:1px solid #29465e;border-radius:14px;padding:12px;margin:12px 0;background:#101e30}.eyebrow{color:#55d4fa;font-size:12px;font-weight:bold;letter-spacing:.1em}#status{position:sticky;bottom:0;background:#102337;border:1px solid #44738e;border-radius:10px;padding:12px;margin:12px 0}.settings{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}#forget{font-size:12px;min-height:36px;padding:8px}.note{font-size:12px}a{color:#75d9f5}</style></head><body><div class=\"eyebrow\">MAN CAVE SPORTS BOOK / HARDWARE CONTROL</div><h1>MartinLogan Cadence</h1><p>Soundbar remote · Harmony · Local network</p><input id=\"code\" type=\"password\" placeholder=\"Access code\" autocomplete=\"off\" aria-label=\"Access code\"><div class=\"settings\"><label><input type=\"checkbox\" id=\"remember\" checked> Remember on this device</label><button id=\"forget\" type=\"button\">Forget saved code</button></div><p class=\"note\">Only use this page on your trusted home network. HDMI and Bluetooth input switching still need a physical test.</p><div id=\"buttons\"></div><p id=\"status\" role=\"status\" aria-live=\"polite\">Ready. Equipment state is not measured.</p><script>const groups=[[\"Power\",[[\"Power on\",\"PowerOn\"],[\"Power off\",\"PowerOff\"]]],[\"Volume\",[[\"Volume −\",\"VolumeDown\"],[\"Mute\",\"Mute\"],[\"Volume +\",\"VolumeUp\"]]],[\"Inputs\",[[\"HDMI 2\",\"InputHdmi2\"],[\"HDMI 3\",\"InputHdmi3\"],[\"Bluetooth\",\"InputBluetooth\"]]]],s=document.getElementById(\"status\"),code=document.getElementById(\"code\"),remember=document.getElementById(\"remember\"),storageKey=\"mancave.harmony.code.v1\";let busy=false;function clearSaved(){try{localStorage.removeItem(storageKey)}catch{}}try{const saved=localStorage.getItem(storageKey);if(saved)code.value=saved}catch{}document.getElementById(\"forget\").onclick=()=>{clearSaved();code.value=\"\";remember.checked=false;s.textContent=\"Saved code cleared.\"};remember.onchange=()=>{if(!remember.checked)clearSaved()};async function send(cmd,label){if(busy)return;if(!code.value.trim()){s.textContent=\"Enter your access code first.\";code.focus();return}busy=true;const sentCode=code.value.trim();document.querySelectorAll(\"[data-command]\").forEach(b=>b.disabled=true);s.textContent=\"Sending \"+label+\"…\";try{const r=await fetch(\"/command\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer \"+sentCode},body:JSON.stringify({command:cmd})});const j=await r.json();if(r.ok&&remember.checked&&code.value.trim()===sentCode){try{localStorage.setItem(storageKey,sentCode)}catch{}}if(r.status===401)clearSaved();s.textContent=r.ok?\"Hub acknowledged \"+label+\". Verify equipment response.\":j.error||\"Command failed\"}catch(e){s.textContent=\"Connection failed; check the local bridge.\"}finally{busy=false;document.querySelectorAll(\"[data-command]\").forEach(b=>b.disabled=false)}}for(const [name,items] of groups){const section=document.createElement(\"section\"),title=document.createElement(\"h2\"),grid=document.createElement(\"div\");section.className=\"group\";title.textContent=name;grid.className=\"grid\";for(const [label,cmd] of items){const b=document.createElement(\"button\");b.type=\"button\";b.textContent=label;b.dataset.command=cmd;b.onclick=()=>send(cmd,label);grid.append(b)}section.append(title,grid);document.getElementById(\"buttons\").append(section)}</script></body></html>";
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
}).listen(port,'0.0.0.0',()=>console.log('Harmony soundbar remote on port '+port+'; persistent code loaded.\nUse only on trusted LAN. Do not forward port.'));
