set -e
cd "$HOME"
export LEFT_IP="$1" RIGHT_IP="$2" GATEWAY_IP="$3"
sv status harmony | grep -q '^run:'
node --input-type=module <<'NODE'
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const f='harmony-bridge.mjs', s=fs.readFileSync(f,'utf8');
const re=/^ *const result=await sendSamsungInput\(v\.command,.*;$/gm;
if(s.includes('launchUpperBoards'))throw Error('Already installed');
if(s.match(re)?.length!==1||!s.includes('function adb(args'))throw Error('Unexpected bridge version');
const {LEFT_IP:L,RIGHT_IP:R,GATEWAY_IP:G}=process.env;
if(new Set([L,R,G]).size!==3||![L,R,G].every(x=>/^192\.168\.\d{1,3}\.\d{1,3}$/.test(x)))throw Error('Check LAN addresses');
const extra=`
async function launchUpperBoards(){
 const list=await adb(['devices']);
 await Promise.all(['${L}','${R}'].map(async ip=>{
  const left=ip==='${L}';
  try{
   const peers=list.split('\\n').map(row=>row.trim().split(/\\s+/)).filter(([id,state])=>id.startsWith(ip+':')&&state==='device');
   if(peers.length!==1)throw Error('Check ADB connection');
   const url=left?'https://broncos5523.github.io/left-right-/upper-screen-integrated-review.html?side=top-left':'http://${G}:8794/follow.html';
   const out=await adb(['-s',peers[0][0],'shell','am','start','-W','-a','android.intent.action.VIEW','-d',url,'-p','com.phlox.tvwebbrowser'],12000);
   console.log('Upper board',ip,out.trim());
  }catch(e){console.error('Upper board',ip,e.message)}
 }));
}
`;
const next=s.replace(re,line=>line+"\n      if(v.command==='InputHdmi3') launchUpperBoards().catch(console.error);")+extra;
execFileSync(process.execPath,['--input-type=module','--check'],{input:next});
fs.copyFileSync(f,f+'.before-boards',fs.constants.COPYFILE_EXCL);
fs.writeFileSync(f+'.boards-new',next,{mode:0o600,flag:'wx'});
fs.renameSync(f+'.boards-new',f);
NODE
if ! (sv restart harmony && sleep 3 && curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:8787/); then
 cp harmony-bridge.mjs.before-boards harmony-bridge.mjs
 sv restart harmony
 echo "Restored backup"; exit 1
else echo "Boards update installed"; fi
