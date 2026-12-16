// Local-only Harmony proof of concept. Node.js >=22; no dependencies.
// Configure on the device, not in this repository:
// HARMONY_IP=... HARMONY_ID=... HARMONY_DEVICE=... node harmony-bridge.mjs
import http from 'node:http';
import {readHarmonyConfig} from './hardware-xbox-power-discovery.mjs';
import {sendSamsungInput} from './upper-tv-input-model.mjs';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync,writeFileSync,renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const ip=process.env.HARMONY_IP, hub=process.env.HARMONY_ID, device=process.env.HARMONY_DEVICE;
const port=Number(process.env.PORT || 8787);
if (!ip || !hub || !device || typeof WebSocket !== 'function') throw new Error('Node 22+ and HARMONY_IP, HARMONY_ID, HARMONY_DEVICE required');
const token=process.env.HARMONY_TOKEN;
if (!/^[0-9a-f]{32}$/.test(token || '')) throw new Error('Missing or invalid persistent HARMONY_TOKEN; refusing to rotate access code');
const groups=[["Power",[["Power on","PowerOn"],["Power off","PowerOff"]]],["Volume",[["Volume −","VolumeDown"],["Mute","Mute"],["Volume +","VolumeUp"]]],["Inputs",[["HDMI 2","InputHdmi2"],["HDMI 3","InputHdmi3"],["Bluetooth","InputBluetooth"]]]];
const allowed=new Set(groups.flatMap(group=>group[1].map(pair=>pair[1])));
let busy=false;

const wings=Object.freeze({
  left:{serial:'192.168.4.29:5555',url:'https://broncos5523.github.io/left-right-/left.html'},
  right:{serial:'192.168.4.28:5555',url:'https://broncos5523.github.io/left-right-/right.html'}
});
const wingBusy=new Set();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function adb(args,timeout=4500){
  return new Promise((resolve,reject)=>execFile('adb',args,{timeout,maxBuffer:2*1024*1024},(error,stdout,stderr)=>error?reject(new Error('ADB unavailable or command failed')):resolve(String(stdout))));
}
async function wingAdb(side,args){
  return adb(['-s',wings[side].serial,...args]);
}
function parseWing(power,window){
  const wake=power.match(/\bmWakefulness=(\w+)/)?.[1]||null;
  const display=power.match(/Display Power:\s*state=(\w+)/)?.[1]||null;
  const focus=window.split(/\r?\n/).find(line=>line.includes('mCurrentFocus=')&& !line.includes('mCurrentFocus=null'))||'';
  const app=focus.match(/\b([\w.]+)\/[\w.$]+/)?.[1]||null;
  return {wake,display,app,silk:app===null?null:app==='com.amazon.cloud9',board:null};
}
async function wingStatus(side){
  try{
    const state=(await wingAdb(side,['get-state'])).trim();
    if(state!=='device')return {side,connected:false,reason:state||'not authorized',checkedAt:Date.now()};
  }catch{
    try{
      await adb(['connect',wings[side].serial]);
      if((await wingAdb(side,['get-state'])).trim()!=='device')throw Error();
    }catch{return {side,connected:false,reason:'Unreachable or unauthorized; power unknown',checkedAt:Date.now()};}
  }
  try{
    const power=await wingAdb(side,['shell','dumpsys','power']);
    const window=await wingAdb(side,['shell','dumpsys','window','windows']);
    return {side,connected:true,...parseWing(power,window),checkedAt:Date.now()};
  }catch{return {side,connected:true,reason:'State query failed',checkedAt:Date.now()};}
}

const probingWings=new Set();
function identifyBoard(side,xml){
  if(!/<hierarchy\b/i.test(xml)||!/<\/hierarchy>/i.test(xml))return 'unverified';
  const nodes=xml.match(/<node\b[^>]*>/gi)||[];
  const webview=nodes.some(node=>/\bclass="[^"]*WebView[^"]*"/i.test(node));
  if(!webview)return 'unverified';
  const titles=new Set();
  for(const node of nodes){
    for(const match of node.matchAll(/\b(?:text|content-desc)="([^"]*)"/gi)){
      const title=match[1].trim();
      if(/^(?:LEFT RIGHT\s*\|\s*)?LEFT TV$/i.test(title))titles.add('left');
      if(/^(?:LEFT RIGHT\s*\|\s*)?RIGHT TV$/i.test(title))titles.add('right');
    }
  }
  return titles.size===1&&titles.has(side)?'marker-detected':titles.size===1?'other-wing-marker':'unverified';
}
async function checkBoard(side,state){
  if(!state.connected||state.wake!=='Awake'||state.display!=='ON'||state.silk!==true||wingBusy.has(side)||probingWings.has(side))return state;
  probingWings.add(side);
  const file='/sdcard/mancave-wing-'+randomUUID()+'.xml';
  try{
    const dump=await adb(['-s',wings[side].serial,'shell','uiautomator','dump',file],12000);
    if(!dump.includes(file)||/ERROR:|Exception/i.test(dump))return state;
    const xml=await wingAdb(side,['shell','cat',file]);
    const focus=await wingAdb(side,['shell','dumpsys','window','windows']);
    const power=await wingAdb(side,['shell','dumpsys','power']);
    const fresh=parseWing(power,focus);
    if(wingBusy.has(side)||fresh.silk!==true||fresh.display!=='ON'||fresh.wake!=='Awake')return {...state,...fresh,checkedAt:Date.now()};
    return {...state,...fresh,board:identifyBoard(side,xml),checkedAt:Date.now()};
  }catch{return state;}
  finally{
    try{await wingAdb(side,['shell','rm','-f',file])}catch{}
    probingWings.delete(side);
  }
}
async function observedWingStatus(side){
  return checkBoard(side,await wingStatus(side));
}


const modes=new Set(['monitor','manual','auto']);
const config=Object.fromEntries(Object.keys(wings).map(side=>[side,{mode:'monitor',epoch:0,armed:false,badSince:0,badCount:0,lastAttempt:0,blocked:false,note:'Monitor only',latest:null}]));
const sampling=new Map();
const COOLDOWN=300000, MIN_BAD_MS=30000;
function awake(s){return s.connected===true&&s.wake==='Awake'&&s.display==='ON';}
function evaluateRecovery(p,s,now){
  if(p.mode!=='auto')return false;
  if(!awake(s)){p.armed=false;p.badSince=0;p.badCount=0;p.note='Paused: TV asleep, offline or power unknown';return false;}
  if(s.silk===true&&s.board==='marker-detected'){
    p.armed=true;p.badSince=0;p.badCount=0;p.blocked=false;p.note='Watching recognized board';return false;
  }
  const failure=s.silk===false||s.board==='other-wing-marker';
  if(!failure){p.badSince=0;p.badCount=0;p.note='Unverified: no automatic action';return false;}
  if(!p.armed){p.note='Waiting for a recognized board before arming';return false;}
  if(p.blocked){p.note='Recovery already attempted; verify manually or re-enable';return false;}
  if(!p.badCount)p.badSince=now;
  p.badCount++;
  if(p.badCount<2||now-p.badSince<MIN_BAD_MS){p.note='Confirming interruption';return false;}
  if(p.lastAttempt&&now-p.lastAttempt<COOLDOWN){p.note='Recovery cooldown';return false;}
  return true;
}
function publicWing(side){
  const p=config[side];return {...(p.latest||{side,connected:null}),mode:p.mode,recoveryNote:p.note,lastAttempt:p.lastAttempt||null};
}
function changeMode(side,mode){
  const p=config[side];p.mode=mode;p.epoch++;p.armed=false;p.badCount=0;p.badSince=0;p.blocked=false;
  p.note=mode==='auto'?'Waiting for a recognized board before arming':mode==='manual'?'Manual override: background board checks paused':'Monitor only';
  return publicWing(side);
}
async function sampleWing(side,explicit=false){
  if(sampling.has(side))return sampling.get(side);
  if(wingBusy.has(side))return publicWing(side);
  const p=config[side],epoch=p.epoch;
  if(p.mode==='manual'&&!explicit)return publicWing(side);
  const task=(async()=>{
    try{
      const s=p.mode==='manual'?await wingStatus(side):await observedWingStatus(side);
      p.latest=s;
      if(epoch!==p.epoch)return publicWing(side);
      if(evaluateRecovery(p,s,Date.now())){
        p.lastAttempt=Date.now();p.blocked=true;p.badSince=0;p.badCount=0;p.note='Automatic recovery in progress';
        const permitted=()=>p.mode==='auto'&&p.epoch===epoch;
        try{
          const result=await restoreWing(side,permitted,true);
          p.latest=result;
          if(permitted())p.note='Recovery sent; awaiting board recognition';
        }catch(e){if(permitted())p.note='Recovery stopped: '+e.message;}
      }
      return publicWing(side);
    }catch{if(epoch===p.epoch){p.badCount=0;p.badSince=0;p.note='Status unavailable; no automatic action';}return publicWing(side);}
  })();
  sampling.set(side,task);
  try{return await task;}finally{sampling.delete(side);}
}
let tickRunning=false;
async function monitorTick(){
  if(tickRunning)return;tickRunning=true;
  try{await Promise.all(Object.keys(wings).map(side=>sampleWing(side)));}finally{tickRunning=false;}
}

async function restoreWing(side,permitted=()=>true,automatic=false){
  if(wingBusy.has(side)||probingWings.has(side))throw Error('Recovery or status check already running; try again');
  wingBusy.add(side);
  try{
    const state=await wingStatus(side);
    if(!state.connected||state.display!=='ON'||state.wake!=='Awake')throw Error('TV must be connected, awake and display ON before recovery');
    if(!permitted())throw Error('Manual override selected');
    if(automatic&&state.silk===null)throw Error('Foreground app unknown');
    // Establish the same starting state as the successful manual test.
    await wingAdb(side,['shell','input','keyevent','3']);
    await delay(1000);
    if(!permitted())throw Error('Manual override selected');
    const started=await wingAdb(side,['shell','am','start','-a','android.intent.action.VIEW','-d',wings[side].url,'-n','com.amazon.cloud9/.browsing.BrowserActivity']);
    if(/Error:|Exception/i.test(started))throw Error('Silk failed to launch');
    await delay(5000);
    if(!permitted())throw Error('Manual override selected');
    const before=await wingAdb(side,['shell','dumpsys','window','windows']);
    if(parseWing('',before).silk!==true)throw Error('Silk is not in foreground; toolbar presses skipped');
    if(!permitted())throw Error('Manual override selected');
    await wingAdb(side,['shell','input','keyevent','82']);
    await delay(1000);
    if(!permitted())throw Error('Manual override selected');
    await wingAdb(side,['shell','input','keyevent','82']);
    return {side,sequenceSent:true,...await wingStatus(side)};
  }finally{wingBusy.delete(side);}
}


const onnDevices={server:{ip:'192.168.4.27',port:33015,file:join(homedir(),'.mancave-onn-port')},portrait:{ip:'192.168.4.25',port:42007,file:join(homedir(),'.mancave-onn-portrait-port'),url:'https://man-cave-28-page.broncos5523.workers.dev/staging/tv3.html?rotate=ccw'}};
const onnTasks=new Set();
const validOnnPort=p=>Number.isInteger(p)&&p>=1024&&p<=65535&&![5037,5555,8022,8787].includes(p);
for(const d of Object.values(onnDevices)){try{const p=Number(readFileSync(d.file,'utf8').trim());if(validOnnPort(p))d.port=p;}catch{}}
function parseOnnApp(raw){
  const lines=raw.split(/\r?\n/);
  const line=lines.find(l=>/topResumedActivity\s*[:=]/i.test(l))||lines.find(l=>/\bResumedActivity\s*[:=]/i.test(l))||'';
  return line.match(/\b([\w.]+)\/[\w.$]+/)?.[1]||null;
}
async function onnStatus(id='server'){
  const d=onnDevices[id],serial=d.ip+':'+d.port;
  const run=(...args)=>adb(['-s',serial,...args]);
  try{
    let state='';try{state=(await run('get-state')).trim()}catch{}
    if(state!=='device'){await adb(['connect',serial]);state=(await run('get-state')).trim();}
    if(state!=='device')throw Error('Not authorized');
  }catch{return {port:d.port,connected:false,app:null,browser:null,note:'ADB unavailable. Check Wireless debugging connection port.'};}
  try{
    const raw=await run('shell','dumpsys','activity','activities');
    const app=parseOnnApp(raw);
    return {port:d.port,connected:true,app,browser:app===null?null:app==='com.phlox.tvwebbrowser',note:'Browser status only; attached TV power and board identity not verified.'};
  }catch{return {port:d.port,connected:true,app:null,browser:null,note:'Foreground status unavailable'};}
}
async function onnLaunch(id='server'){
  const d=onnDevices[id],status=await onnStatus(id);
  if(!status.connected)throw Error(status.note);
  const args=d.url?['shell','am','start','-a','android.intent.action.VIEW','-d',d.url,'-p','com.phlox.tvwebbrowser']:['shell','monkey','-p','com.phlox.tvwebbrowser','-c','android.intent.category.LAUNCHER','1'];
  const result=await adb(['-s',d.ip+':'+d.port,...args]);
  if(d.url?(!/Starting: Intent/.test(result)||/Error:|Exception/i.test(result)):! /Events injected:\s*1/.test(result))throw Error('TV Bro launch not acknowledged');
  await delay(1200);
  return {...await onnStatus(id),launchSent:true};
}

function command(key, target=device) {
  return new Promise((resolve,reject)=>{
    const id=randomUUID(), ws=new WebSocket('ws://'+ip+':8088/?domain=svcs.myharmony.com&hubId='+encodeURIComponent(hub));
    let done=false;
    function finish(error,value){if(done)return;done=true;clearTimeout(timer);try{ws.close()}catch{};error?reject(error):resolve(value);}
    const timer=setTimeout(()=>finish(new Error('Hub response timeout; equipment state unknown')),5000);
    ws.addEventListener('open',()=>{try{ws.send(JSON.stringify({hubId:hub,timeout:30,hbus:{cmd:'vnd.logitech.harmony/vnd.logitech.harmony.engine?holdAction',id,params:{status:'pressrelease',timestamp:'0',verb:'render',action:JSON.stringify({command:key,type:'IRCommand',deviceId:target})}}}))}catch(e){finish(e)}});
    ws.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(String(m.id)!==id)return;if(Number(m.code)===200)finish(null,{accepted:true});else finish(new Error('Hub returned '+String(m.code)));}catch{}});
    ws.addEventListener('error',()=>finish(new Error('WebSocket connection failed')));
    ws.addEventListener('close',()=>finish(new Error('Connection closed before acknowledgment')));
  });
}
const page="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Man Cave | Hardware Control</title><style>body{background:#0b1420;color:#eaf5ff;font:16px system-ui;padding:20px;max-width:560px;margin:auto}h1{font-size:28px;margin:5px 0}h2{font-size:14px;letter-spacing:.12em;color:#75d9f5;text-transform:uppercase}p{color:#b5c9d8;line-height:1.45}button,input{font:inherit;padding:12px;border-radius:10px}button{min-height:48px;background:#17334b;color:white;border:1px solid #44738e;cursor:pointer}button:disabled{opacity:.55}input[type=password]{width:100%;box-sizing:border-box;background:#102337;color:white;border:1px solid #44738e}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.group{border:1px solid #29465e;border-radius:14px;padding:12px;margin:12px 0;background:#101e30}.eyebrow{color:#55d4fa;font-size:12px;font-weight:bold;letter-spacing:.1em}#status{position:sticky;bottom:0;background:#102337;border:1px solid #44738e;border-radius:10px;padding:12px;margin:12px 0}.settings{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}#forget{font-size:12px;min-height:36px;padding:8px}.note{font-size:12px}a{color:#75d9f5}</style></head><body><div class=\"eyebrow\">MAN CAVE SPORTS BOOK / HARDWARE CONTROL</div><h1>Hardware Control</h1><p>Fire TV wings and MartinLogan Cadence · Local network</p><input id=\"code\" type=\"password\" placeholder=\"Access code\" autocomplete=\"off\" aria-label=\"Access code\"><div class=\"settings\"><label><input type=\"checkbox\" id=\"remember\" checked> Remember on this device</label><button id=\"forget\" type=\"button\">Forget saved code</button></div><p class=\"note\">Only use this page on your trusted home network. HDMI and Bluetooth input switching still need a physical test.</p><section class=\"group\"><h2>Sports Board Recovery</h2><div id=\"wingRows\"></div><button id=\"restoreBoth\" type=\"button\">Restore both boards</button><button id=\"refreshWings\" type=\"button\">Refresh status</button><p class=\"note\">Auto Recover is optional and may interrupt other apps on an awake TV. Select Manual before intentional app changes. Unknown readings never trigger recovery. Modes reset to Monitor Only when the bridge restarts. Board recognition does not verify live statistics.</p></section><section class=\"group\"><h2>Onn Streaming Player · Hardware Server</h2><p id=\"onnInfo\" role=\"status\">Status not checked</p><button id=\"onnLaunch\" type=\"button\">Launch TV Bro</button> <button id=\"onnRefresh\" type=\"button\">Check status</button> <button id=\"onnPort\" type=\"button\">Change ADB port</button><p class=\"note\">Uses the browser's existing startup page. No player power commands or automatic recovery on the hardware server. Wireless debugging may require manual reconnection after restart.</p></section><section class=\"group\"><h2>Onn · 32-inch Portrait Board</h2><p id=\"portraitInfo\" role=\"status\">Status not checked</p><button id=\"portraitLaunch\" type=\"button\">Restore portrait board</button> <button id=\"portraitRefresh\" type=\"button\">Check status</button> <button id=\"portraitPort\" type=\"button\">Change ADB port</button><p class=\"note\">Opens the Cloudflare portrait receiver with counterclockwise rotation. Browser foreground is checked; board contents are not yet verified.</p></section><section class=\"group\"><h2>RCA · Side 40-inch</h2><button id=\"rcaPower\" type=\"button\">Toggle RCA power</button><p class=\"note\">Manual only. No measured power state.</p></section><section class=\"group\"><h2>TCL · 32-inch Analytics</h2><button id=\"tclInput\" type=\"button\">HDMI 1</button> <button id=\"tclStatus\" type=\"button\">Check status</button><p id=\"tclInfo\" role=\"status\">Not checked</p></section><section class=\"group\"><h2>Roku Players</h2><h3>Right 65-inch</h3><button data-roku=\"right65:xfinity\">Xfinity Stream</button> <button data-roku=\"right65:youtube\">YouTube</button><h3>19-inch Stat Boards</h3><button data-roku=\"left19:glance\">Left GLANCE</button> <button data-roku=\"right19:glance\">Right GLANCE</button><p id=\"rokuInfo\" role=\"status\">Ready</p></section><section class=\"group\"><h2>Apple TV · Corner 32-inch</h2><button id=\"appleGlance\" type=\"button\">Launch GLANCE</button><p id=\"appleInfo\" role=\"status\">Ready · GLANCE must remain top-left on Apple TV Home.</p><p class=\"note\">Harmony Bluetooth navigation; app state cannot be measured. Use only if GLANCE needs restoring.</p></section><h2>MartinLogan Cadence</h2><div id=\"buttons\"></div><p id=\"status\" role=\"status\" aria-live=\"polite\">Ready. Equipment state is not measured.</p><script>const groups=[[\"Power\",[[\"Power on\",\"PowerOn\"],[\"Power off\",\"PowerOff\"]]],[\"Volume\",[[\"Volume −\",\"VolumeDown\"],[\"Mute\",\"Mute\"],[\"Volume +\",\"VolumeUp\"]]],[\"Inputs\",[[\"HDMI 2\",\"InputHdmi2\"],[\"HDMI 3\",\"InputHdmi3\"],[\"Bluetooth\",\"InputBluetooth\"]]]],s=document.getElementById(\"status\"),code=document.getElementById(\"code\"),remember=document.getElementById(\"remember\"),storageKey=\"mancave.harmony.code.v1\";let busy=false;function clearSaved(){try{localStorage.removeItem(storageKey)}catch{}}try{const saved=localStorage.getItem(storageKey);if(saved)code.value=saved}catch{}document.getElementById(\"forget\").onclick=()=>{clearSaved();code.value=\"\";remember.checked=false;s.textContent=\"Saved code cleared.\"};remember.onchange=()=>{if(!remember.checked)clearSaved()};async function send(cmd,label){if(busy)return;if(!code.value.trim()){s.textContent=\"Enter your access code first.\";code.focus();return}busy=true;const sentCode=code.value.trim();document.querySelectorAll(\"[data-command]\").forEach(b=>b.disabled=true);s.textContent=\"Sending \"+label+\"…\";try{const r=await fetch(\"/command\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer \"+sentCode},body:JSON.stringify({command:cmd})});const j=await r.json();if(r.ok&&remember.checked&&code.value.trim()===sentCode){try{localStorage.setItem(storageKey,sentCode)}catch{}}if(r.status===401)clearSaved();s.textContent=r.ok?\"Hub acknowledged \"+label+\". Verify equipment response.\":j.error||\"Command failed\"}catch(e){s.textContent=\"Connection failed; check the local bridge.\"}finally{busy=false;document.querySelectorAll(\"[data-command]\").forEach(b=>b.disabled=false)}}for(const [name,items] of groups){const section=document.createElement(\"section\"),title=document.createElement(\"h2\"),grid=document.createElement(\"div\");section.className=\"group\";title.textContent=name;grid.className=\"grid\";for(const [label,cmd] of items){const b=document.createElement(\"button\");b.type=\"button\";b.textContent=label;b.dataset.command=cmd;b.onclick=()=>send(cmd,label);grid.append(b)}section.append(title,grid);document.getElementById(\"buttons\").append(section)}\nconst wingRows=document.getElementById(\"wingRows\"),wingButtons={};let wingRequest=false;\nfor(const side of [\"left\",\"right\"]){const row=document.createElement(\"div\"),heading=document.createElement(\"h3\"),info=document.createElement(\"p\"),button=document.createElement(\"button\");heading.textContent=side===\"left\"?\"Left Wing\":\"Right Wing\";info.textContent=\"Status not checked\";info.setAttribute(\"aria-live\",\"polite\");button.textContent=\"Restore \"+side+\" board\";button.type=\"button\";button.onclick=()=>recover([side]);const mode=document.createElement(\"select\"),note=document.createElement(\"p\");mode.setAttribute(\"aria-label\",side+\" recovery mode\");mode.style.cssText=\"display:block;width:100%;margin:8px 0;padding:12px;background:#102337;color:white;border:1px solid #44738e;border-radius:10px;font:inherit\";for(const [value,label] of [[\"monitor\",\"Monitor Only\"],[\"auto\",\"Auto Recover\"],[\"manual\",\"Manual Override\"]]){const opt=document.createElement(\"option\");opt.value=value;opt.textContent=label;mode.append(opt)}mode.disabled=true;mode.onchange=()=>setWingMode(side,mode.value);note.className=\"note\";row.append(heading,info,mode,note,button);wingRows.append(row);wingButtons[side]={info,button,mode,note}}\nasync function wingApi(path,body){const sentCode=code.value.trim();if(!sentCode)throw Error(\"Enter your access code first.\");const r=await fetch(path,{method:\"POST\",headers:{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer \"+sentCode},body:JSON.stringify(body)});const j=await r.json();if(r.status===401)clearSaved();if(!r.ok)throw Error(j.error||\"Request failed\");if(remember.checked&&code.value.trim()===sentCode){try{localStorage.setItem(storageKey,sentCode)}catch{}}return j;}\nasync function setWingMode(side,mode){const w=wingButtons[side];if(mode===\"auto\"&&!confirm(\"Enable Auto Recover on \"+side+\"? It may interrupt other apps while this TV is awake. Use Manual Override before switching apps.\")){w.mode.value=w.savedMode||\"monitor\";return}w.mode.disabled=true;try{const j=await wingApi(\"/wings/mode\",{side,mode});showWing(j.wing)}catch(e){w.mode.value=w.savedMode||\"monitor\";w.note.textContent=e.message}finally{w.mode.disabled=false}}\nfunction showWing(w){const row=wingButtons[w.side],info=row?.info;if(!info)return;if(w.mode){row.savedMode=w.mode;row.mode.value=w.mode;row.mode.disabled=false}row.note.textContent=w.recoveryNote||\"\";info.textContent=w.connected===null?\"Status not checked\":!w.connected?\"Connection unavailable · TV power unknown\":(\"Connected · Display \"+(w.display||\"unknown\")+\" · \"+(w.wake||\"wake unknown\")+\" · \"+(w.silk===true?\"Silk foreground\":w.silk===false?\"Other app foreground\":\"App unknown\")+\" · \"+(w.board===\"marker-detected\"?\"Correct board marker detected\":w.board===\"other-wing-marker\"?\"Other wing marker detected\":\"Board visibility unverified\"));}\nfunction lockWings(v){wingRequest=v;for(const w of Object.values(wingButtons))w.button.disabled=v;document.getElementById(\"restoreBoth\").disabled=v;document.getElementById(\"refreshWings\").disabled=v;}\nasync function refreshWings(){if(wingRequest||!code.value.trim())return;lockWings(true);try{const j=await wingApi(\"/wings/status\",{});for(const w of j.wings)showWing(w)}catch(e){for(const w of Object.values(wingButtons))w.info.textContent=e.message+\" · state unknown\"}finally{lockWings(false)}}\nasync function recover(sides){if(wingRequest)return;if(!confirm(\"Restore \"+sides.join(\" and \")+\" sports board(s)? This will interrupt their current app.\"))return;lockWings(true);s.textContent=\"Restoring sports board(s)…\";try{const j=await wingApi(\"/wings/restore\",{sides});for(const w of j.wings){if(w.error)wingButtons[w.side].info.textContent=w.error;else showWing(w)}s.textContent=j.wings.map(w=>w.side+\": \"+(w.error||\"launch sequence sent; check display\")).join(\" / \")}catch(e){s.textContent=e.message}finally{lockWings(false)}}\ndocument.getElementById(\"restoreBoth\").onclick=()=>recover([\"left\",\"right\"]);document.getElementById(\"refreshWings\").onclick=refreshWings;code.addEventListener(\"change\",refreshWings);if(code.value.trim())refreshWings();setInterval(()=>{if(!document.hidden)refreshWings()},30000);\n\nlet onnPending=false,shownOnnPort=33015;\nasync function updateOnn(path=\"/onn/status\",body={}){\n if(onnPending||!code.value.trim())return;\n onnPending=true;const info=document.getElementById(\"onnInfo\");\n for(const id of [\"onnLaunch\",\"onnRefresh\",\"onnPort\"])document.getElementById(id).disabled=true;\n try{const {onn}=await wingApi(path,body);shownOnnPort=onn.port;info.textContent=(onn.connected?\"ADB connected · \"+(onn.browser===true?\"TV Bro foreground\":onn.browser===false?\"Other app foreground\":\"App unknown\"):\"ADB unavailable\")+\" · Port \"+onn.port+\" · \"+onn.note;}\n catch(e){info.textContent=e.message+\" · state unknown\";}\n finally{onnPending=false;for(const id of [\"onnLaunch\",\"onnRefresh\",\"onnPort\"])document.getElementById(id).disabled=false;}\n}\ndocument.getElementById(\"onnLaunch\").onclick=()=>updateOnn(\"/onn/launch\");\ndocument.getElementById(\"onnRefresh\").onclick=()=>updateOnn();\ndocument.getElementById(\"onnPort\").onclick=()=>{const p=prompt(\"Enter the connection port on the main Wireless debugging screen (not the pairing port).\",String(shownOnnPort));if(p===null)return;if(!/^\\d{4,5}$/.test(p.trim())){document.getElementById(\"onnInfo\").textContent=\"Enter a valid numeric port.\";return}updateOnn(\"/onn/port\",{port:Number(p)});};\ncode.addEventListener(\"change\",()=>updateOnn());if(code.value.trim())updateOnn();setInterval(()=>{if(!document.hidden)updateOnn()},30000);\n\nlet portraitPending=false,shownPortraitPort=42007;\nasync function updatePortrait(path=\"/onn/status\",body={}){\n if(portraitPending||!code.value.trim())return;\n portraitPending=true;const info=document.getElementById(\"portraitInfo\");\n for(const id of [\"portraitLaunch\",\"portraitRefresh\",\"portraitPort\"])document.getElementById(id).disabled=true;\n try{const {onn}=await wingApi(path,{...body,device:\"portrait\"});shownPortraitPort=onn.port;info.textContent=(onn.connected?\"ADB connected · \"+(onn.browser===true?\"TV Bro foreground\":onn.browser===false?\"Other app foreground\":\"App unknown\"):\"ADB unavailable\")+\" · Port \"+onn.port+\" · \"+(onn.launchSent?\"Board launch sent; check display. \": \"\")+onn.note;}\n catch(e){info.textContent=e.message+\" · state unknown\";}\n finally{portraitPending=false;for(const id of [\"portraitLaunch\",\"portraitRefresh\",\"portraitPort\"])document.getElementById(id).disabled=false;}\n}\ndocument.getElementById(\"portraitLaunch\").onclick=()=>updatePortrait(\"/onn/launch\");\ndocument.getElementById(\"portraitRefresh\").onclick=()=>updatePortrait();\ndocument.getElementById(\"portraitPort\").onclick=()=>{const p=prompt(\"Enter the connection port on the main Wireless debugging screen.\",String(shownPortraitPort));if(p===null)return;if(!/^\\d{4,5}$/.test(p.trim())){document.getElementById(\"portraitInfo\").textContent=\"Enter a valid numeric port.\";return}updatePortrait(\"/onn/port\",{port:Number(p)});};\ncode.addEventListener(\"change\",()=>updatePortrait());if(code.value.trim())updatePortrait();setInterval(()=>{if(!document.hidden)updatePortrait()},30000);\ndocument.getElementById(\"rcaPower\").onclick=()=>{if(confirm(\"Toggle RCA Side TV power?\"))send(\"RcaPowerToggle\",\"RCA power toggle\")};\nlet tclBusy=false;async function tclRequest(action){if(tclBusy)return;tclBusy=true;const info=document.getElementById(\"tclInfo\");for(const id of [\"tclInput\",\"tclStatus\"])document.getElementById(id).disabled=true;try{const j=await wingApi(\"/tcl\",{action});info.textContent=j.message}catch(e){info.textContent=e.message}finally{tclBusy=false;for(const id of [\"tclInput\",\"tclStatus\"])document.getElementById(id).disabled=false}}\ndocument.getElementById(\"tclInput\").onclick=()=>tclRequest(\"hdmi1\");document.getElementById(\"tclStatus\").onclick=()=>tclRequest(\"status\");\nasync function sportsRoom(nfl){const results=[];for(const [label,path,body] of [[\"Soundbar HDMI 2\",\"/command\",{command:\"InputHdmi2\"}],[\"Portrait board\",\"/onn/launch\",{device:\"portrait\"}],[\"Analytics HDMI 1\",\"/tcl\",{action:\"hdmi1\"}],[\"Left GLANCE\",\"/roku\",{device:\"left19\",app:\"glance\"}],[\"Right GLANCE\",\"/roku\",{device:\"right19\",app:\"glance\"}],[\"Right 65\",\"/roku\",{device:\"right65\",app:nfl?\"youtube\":\"xfinity\"}]]){try{const j=await wingApi(path,body);results.push(label+\": \"+(j.message||\"command accepted\"))}catch(e){results.push(label+\": \"+e.message)}s.textContent=results.join(\" / \")}};for(const [label,nfl] of [[\"Game Time hardware\",false],[\"NFL Game Day hardware\",true]]){const b=document.createElement(\"button\");b.textContent=label;b.type=\"button\";b.onclick=async()=>{if(busy)return;busy=true;try{await sportsRoom(nfl)}finally{busy=false}};document.getElementById(\"buttons\").prepend(b);const requested=new URLSearchParams(location.search).get(\"scene\");if(requested===(nfl?\"nfl-game-day\":\"game-time\")){b.textContent=\"Confirm \"+label;b.style.borderColor=\"#75d9f5\";b.scrollIntoView({block:\"center\"});}};const entertainmentScenes=[[\"xbox-and-chill\",\"Xbox & Chill\",\"InputHdmi3\"],[\"nba-2k27\",\"NBA 2K27\",\"InputHdmi3\"],[\"play-madden\",\"Madden 27\",\"InputHdmi3\"],[\"gta6\",\"GTA 6\",\"InputHdmi3\"],[\"watch-wwe\",\"Wrestling\",\"InputHdmi3\"],[\"first-amendment-audits\",\"Time to Audit\",\"InputHdmi2\"]];for(const [id,label,command] of entertainmentScenes){const b=document.createElement(\"button\");b.type=\"button\";b.textContent=label+\" hardware\";b.onclick=()=>send(command,label+\" soundbar input\");document.getElementById(\"buttons\").prepend(b);if(new URLSearchParams(location.search).get(\"scene\")===id){b.textContent=\"Confirm \"+label+\" soundbar input\";b.style.borderColor=\"#75d9f5\";b.scrollIntoView({block:\"center\"});}};let rokuBusy=false;for(const b of document.querySelectorAll(\"[data-roku]\"))b.onclick=async()=>{if(rokuBusy)return;rokuBusy=true;const info=document.getElementById(\"rokuInfo\");const [device,app]=b.dataset.roku.split(\":\");for(const x of document.querySelectorAll(\"[data-roku]\"))x.disabled=true;try{const j=await wingApi(\"/roku\",{device,app});info.textContent=j.message}catch(e){info.textContent=e.message}finally{rokuBusy=false;for(const x of document.querySelectorAll(\"[data-roku]\"))x.disabled=false}};\ndocument.getElementById(\"appleGlance\").onclick=async()=>{const b=document.getElementById(\"appleGlance\"),info=document.getElementById(\"appleInfo\");if(b.disabled)return;b.disabled=true;info.textContent=\"Sending GLANCE navigation sequence…\";try{const j=await wingApi(\"/apple/glance\",{});info.textContent=j.message}catch(e){info.textContent=e.message}finally{b.disabled=false}};\n</script></body></html>";
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
http.createServer(async(req,res)=>{
  if(req.method==='GET' && req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'});return res.end(page);}
  if(req.method!=='POST'||!['/command','/wings/status','/wings/restore','/wings/mode','/onn/status','/onn/launch','/onn/port','/tcl','/roku','/apple/glance','/upper-samsung/input'].includes(req.url))return json(res,404,{error:'Not found'});
  if(req.headers.authorization!=='Bearer '+token)return json(res,401,{error:'Invalid session code'});
  if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return json(res,403,{error:'Cross-origin request denied'});
  if(req.url==='/upper-samsung/input'){
    if(req.socket.remoteAddress!=='127.0.0.1'&&req.socket.remoteAddress!=='::1'&&req.socket.remoteAddress!=='::ffff:127.0.0.1')return json(res,403,{error:'Loopback only'});
    if(busy)return json(res,429,{error:'Harmony command in progress'});
    busy=true;
    try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const v=JSON.parse(body);if(!v||Object.keys(v).join(',')!=='command')return json(res,400,{error:'Invalid upper TV request'});
      const result=await sendSamsungInput(v.command,{enabled:process.env.HARMONY_UPPER_TVS_ENABLED==='1',readConfig:()=>readHarmonyConfig({ip,hub}),send:command});
      return json(res,200,result);
    }catch(e){return json(res,502,{error:e.message})}finally{busy=false}
  }
  if(req.url==='/apple/glance'){
    if(busy)return json(res,429,{error:'Harmony command in progress'});
    busy=true;
    try{
      let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const request=JSON.parse(body||'{}');if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).length)return json(res,400,{error:'Invalid GLANCE request'});
      await command('Home','84055193');await delay(1800);
      for(let i=0;i<8;i++){await command('DirectionUp','84055193');await delay(350);}
      for(let i=0;i<5;i++){await command('DirectionLeft','84055193');await delay(350);}
      await command('Select','84055193');
      return json(res,200,{message:'GLANCE navigation acknowledged; verify app on Corner TV.',verified:false});
    }catch(e){return json(res,502,{error:'GLANCE sequence stopped: '+e.message});}finally{busy=false;}
  }
  if(req.url==='/roku'){
    try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const {device,app}=JSON.parse(body);
      const devices={right65:{ip:'192.168.4.39',apps:{xfinity:'123132',youtube:'837'}},left19:{ip:'192.168.4.43',apps:{glance:'883742'}},right19:{ip:'192.168.4.44',apps:{glance:'883742'}}};
      if(typeof device!=='string'||!Object.hasOwn(devices,device)||typeof app!=='string'||!Object.hasOwn(devices[device].apps,app))return json(res,400,{error:'Unsupported Roku assignment'});
      const d=devices[device],id=d.apps[app],base='http://'+d.ip+':8060';
      const query=async()=>{const q=await fetch(base+'/query/active-app',{signal:AbortSignal.timeout(5000),redirect:'error'});if(!q.ok)throw Error('Roku status HTTP '+q.status);return (await q.text()).match(/<app\b[^>]*\bid="([^"]+)"/)?.[1]||null};
      let active=null;try{active=await query()}catch{}
      if(active===id)return json(res,200,{message:device+': '+app+' already active',verified:true});
      const response=await fetch(base+'/launch/'+id,{method:'POST',signal:AbortSignal.timeout(5000),redirect:'error'});
      if(!response.ok)throw Error('Roku returned HTTP '+response.status);
      for(let i=0;i<3;i++){await delay(1500);try{if(await query()===id)return json(res,200,{message:device+': '+app+' foreground confirmed',verified:true})}catch{}}
      return json(res,200,{message:device+': launch accepted; foreground unverified',verified:false});
    }catch(e){return json(res,502,{error:e.message});}
  }
  if(req.url==='/tcl'){
    try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const action=JSON.parse(body).action;
      if(!['status','hdmi1'].includes(action))return json(res,400,{error:'Unsupported TCL action'});
      const base='http://192.168.4.35:8060';
      const response=await fetch(base+(action==='hdmi1'?'/keypress/InputHDMI1':'/query/device-info'),{method:action==='hdmi1'?'POST':'GET',signal:AbortSignal.timeout(5000),redirect:'error'});
      if(!response.ok)throw Error('TCL returned HTTP '+response.status);
      if(action==='hdmi1')return json(res,200,{message:'HDMI 1 command accepted; verify display.'});
      const raw=await response.text();const power=raw.match(/<power-mode>([^<]+)<\/power-mode>/)?.[1]||'unknown';
      return json(res,200,{message:'TCL reachable · Power: '+power});
    }catch(e){return json(res,502,{error:e.message});}
  }
  if(req.url.startsWith('/onn/')){
    let id,locked=false;
    try{
      let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const request=JSON.parse(body||'{}');id=request.device??'server';
      if(typeof id!=='string'||!Object.hasOwn(onnDevices,id))return json(res,400,{error:'Invalid Onn device'});
      if(onnTasks.has(id))return json(res,429,{error:'Onn status check or command running; try again'});
      onnTasks.add(id);locked=true;const d=onnDevices[id];
      if(req.url==='/onn/port'){
        const p=request.port;if(!validOnnPort(p))return json(res,400,{error:'Invalid wireless debugging port'});
        writeFileSync(d.file+'.new',String(p),{mode:0o600});renameSync(d.file+'.new',d.file);d.port=p;
      }
      return json(res,200,{onn:await (req.url==='/onn/launch'?onnLaunch(id):onnStatus(id))});
    }catch(e){return json(res,502,{error:e.message});}finally{if(locked)onnTasks.delete(id);}
  }
  if(req.url.startsWith('/wings/')){
    try{
      if(req.url==='/wings/status'){const now=Date.now();return json(res,200,{wings:await Promise.all(Object.keys(wings).map(side=>{const p=config[side];return p.latest&&now-p.latest.checkedAt<25000?publicWing(side):sampleWing(side,true)}))});}
      let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return json(res,413,{error:'Request too large'});}
      const request=JSON.parse(body);
      if(req.url==='/wings/mode'){if(typeof request.side!=='string'||!Object.hasOwn(wings,request.side)||!modes.has(request.mode))return json(res,400,{error:'Invalid mode'});return json(res,200,{wing:changeMode(request.side,request.mode)});}
      const sides=request.sides;
      if(!Array.isArray(sides)||!sides.length||sides.length>2||new Set(sides).size!==sides.length||sides.some(side=>typeof side!=='string'||!Object.hasOwn(wings,side)))return json(res,400,{error:'Invalid wing selection'});
      const results=await Promise.all(sides.map(async side=>{try{if(sampling.has(side))throw Error('Status check running; try again');const result=await restoreWing(side);config[side].latest=result;return publicWing(side)}catch(e){return {side,error:e.message}}}));
      return json(res,200,{wings:results});
    }catch(e){return json(res,400,{error:'Invalid wing request'});}
  }
  if(busy)return json(res,429,{error:'Command in progress'});
  busy=true;
  try{let body='';for await(const chunk of req){body+=chunk;if(body.length>1024){return json(res,413,{error:'Request too large'});}}
    const key=JSON.parse(body).command;
    if(key==='RcaPowerToggle')return json(res,200,await command('PowerToggle','84055054'));
    if(!allowed.has(key))return json(res,400,{error:'Unsupported command'});
    return json(res,200,await command(key));
  }catch(e){return json(res,502,{error:e.message});}finally{busy=false;}
}).listen(port,'0.0.0.0',()=>{console.log('Hardware monitor on port '+port+'; persistent code loaded.\nUse only on trusted LAN. Do not forward port.');monitorTick();setInterval(monitorTick,35000);});
