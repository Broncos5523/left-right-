set -eu
umask 077
cd "$HOME"
base="$HOME/.man-cave-upper-tv"
bridge="$HOME/harmony-bridge.mjs"
hook="$HOME/.termux/boot/95-upper-services"
backup="$base/pre-recovery.mjs"
test -f "$base/gateway-corrected.cjs" && test -f "$PREFIX/etc/profile.d/start-services.sh" || { echo "Missing gateway or Termux services"; exit 1; }
sv status harmony | grep '^run:'
if [ -e "$backup" ] || [ -e "$hook" ]; then echo "Existing recovery files found. No changes."; exit 1; fi
curl -fsS --max-time 6 -o /dev/null "http://$3:8794/follow.html"
stage=$(mktemp -d "$base/stage.XXXXXX")
trap 'rm -rf "$stage"' EXIT
cat >"$stage/upper-recovery.mjs" <<'MODULE'
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {homedir} from 'node:os';
const base=homedir()+'/.man-cave-upper-tv/', file=base+'recovery.json';
const run=promisify(execFile);
const adb=async (...args)=>(await run('adb',args,{timeout:10000})).stdout.trim();
const config=JSON.parse(readFileSync(file,'utf8'));
const targets=config.devices.map(d=>({...d,pending:true}));
let boards=config.boards, generation=0, running=false, failures=0, lastGateway=0;
function save(){
 config.boards=boards;
 writeFileSync(file+'.tmp',JSON.stringify(config),{mode:0o600});
 renameSync(file+'.tmp',file);
}
function note(d,state){
 if(d.state!==state){d.state=state; console.log('Upper recovery',d.side,state)}
}
async function gateway(){
 try{const res=await fetch('http://'+config.host+':8794/follow.html',{signal:AbortSignal.timeout(3500)});
 await res.body?.cancel(); failures=0;return res.ok}
 catch{
 if(++failures>=3&&Date.now()-lastGateway>90000){
 lastGateway=Date.now();
 const ps=await run('ps',['-ef'],{timeout:4000});
 if(!ps.stdout.includes('gateway-corrected.cjs')&&existsSync(base+'gateway-corrected.cjs')){
 const cmd='cd "$HOME" && nohup env UPPER_TV_REVISION=59720f660d20f9cc44a3fb5296c5bac5cfb1dd1c UPPER_TV_INTEGRATED=1 UPPER_TV_FOOTBALL_PREVIEW=1 UPPER_TV_LOCAL_SCENES=1 UPPER_TV_LOCAL_FX=1 node "$HOME/.man-cave-upper-tv/gateway-corrected.cjs" >>"$HOME/.man-cave-upper-tv/log" 2>&1 </dev/null &';
 await run('sh',['-c',cmd],{timeout:5000});
 }
 }
 return false;
 }
}
async function restore(d,list,token){
 try{
 const attached=list.split('\n').map(x=>x.split(/\s+/)).filter(([id,status])=>status==='device'&&(id.startsWith(d.ip+':')||id.startsWith('adb-'+d.serial+'-')));
 let id=attached[0]?.[0];
 if(!id){
 d.pending=true;
 let services='';
 try{services=await adb('mdns','services')}catch{}
 const peer=services.split('\n').find(x=>x.includes('_adb-tls-connect._tcp')&&x.includes(d.ip+':')&&x.includes('adb-'+d.serial+'-'));
 id=peer?.trim().split(/\s+/).find(x=>x.startsWith(d.ip+':'))||d.address;
 if(!boards||generation!==token)return;
 await adb('connect',id);
 }
 const shell=(...args)=>adb('-s',id,'shell',...args);
 if(await shell('getprop','ro.serialno')!==d.serial){note(d,'identity mismatch');return}
 if(await shell('getprop','sys.boot_completed')!=='1'){d.pending=true;note(d,'booting');return}
 const boot=await shell('settings','get','global','boot_count').catch(()=>null);
 if(d.boot!==boot){d.boot=boot;d.pending=true}
 if(!boards||generation!==token)return;
 if(d.side==='right'&&!await gateway()){d.pending=true;note(d,'waiting for gateway');return}
 if(!d.pending&&d.done===token){note(d,'connected');return}
 if(!boards||generation!==token)return;
 const out=await shell('am','start','-W','-a','android.intent.action.VIEW','-d',d.url,'-p','com.phlox.tvwebbrowser');
 if(/Error:|Exception|Status:\s*timeout/i.test(out)||!/Status:\s*ok|brought to the front|delivered to/i.test(out))throw Error('launch');
 d.pending=false;d.done=token;note(d,'launch accepted');
 }catch{d.pending=true;note(d,'retrying connection or launch')}
}
async function tick(){
 if(running||!boards)return;
 const token=generation;running=true;
 try{const list=await adb('devices');await Promise.all(targets.map(d=>restore(d,list,token)))}
 catch{console.log('Upper recovery waiting for ADB')}
 finally{running=false;if(generation!==token&&boards)void tick()}
}
export function upperMode(command){
 boards=command==='InputHdmi3';generation++;
 try{save()}catch{console.error('Upper recovery mode could not be saved')}
 if(boards)void tick();
}
setInterval(tick,20000).unref();
setTimeout(tick,3000).unref();
MODULE
node --check "$stage/upper-recovery.mjs"
node --input-type=module - "$stage" "$@" <<'NODE'
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const [stage,left,right,host]=process.argv.slice(2);
const file='harmony-bridge.mjs',src=fs.readFileSync(file,'utf8');
const trigger="if(v.command==='InputHdmi3') launchUpperBoards().catch(console.error);";
if(src.split(trigger).length!==2)throw Error('Expected Boards update missing');
const list=execFileSync('adb',['devices'],{encoding:'utf8'}).split('\n');
const devices=[left,right].map((ip,i)=>{
 const address=list.find(row=>row.startsWith(ip+':')&&/\sdevice$/.test(row.trim()))?.split(/\s/)[0];
 if(!address)throw Error('Reconnect '+ip+' first');
 const serial=execFileSync('adb',['-s',address,'shell','getprop','ro.serialno'],{encoding:'utf8',timeout:7000}).trim();
 if(!serial||serial==='unknown')throw Error('Device ID unavailable');
 return {side:i?'right':'left',ip,address,serial,url:i?'http://'+host+':8794/follow.html':'https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-left'};
});
if(devices[0].serial===devices[1].serial)throw Error('Duplicate ID');
fs.writeFileSync(stage+'/recovery.json',JSON.stringify({host,devices,boards:true}));
fs.writeFileSync(stage+'/bridge.mjs',"import {upperMode} from './.man-cave-upper-tv/upper-recovery.mjs';\n"+src.replace(trigger,'upperMode(v.command);'));
NODE
node --check "$stage/bridge.mjs"
mkdir -p "$HOME/.termux/boot"
printf '#!%s/bin/sh\n. "%s/etc/profile.d/start-services.sh"\n' "$PREFIX" "$PREFIX" > "$stage/hook"
chmod 700 "$stage/hook"
cp -p "$bridge" "$backup"
rollback(){
 trap - ERR
 cp -p "$backup" "$bridge"
 rm -f "$hook"
 sv restart harmony || true
 echo "Previous bridge restored"
 exit 1
}
trap rollback ERR
mv "$stage/upper-recovery.mjs" "$stage/recovery.json" "$base/"
mv "$stage/hook" "$hook"
mv "$stage/bridge.mjs" "$bridge"
sv restart harmony
sleep 5
curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:8787/
trap - ERR
echo "Upper recovery installed"
server=$(adb devices | awk -v ip="$3:" 'index($1,ip)==1 && $2=="device"{print $1;exit}')
if [ -n "$server" ] && adb -s "$server" shell pm path com.termux.boot 2>/dev/null | grep -q package:; then
 echo "Termux:Boot detected; open it once if never opened"
else echo "Termux:Boot not confirmed on server"; fi
