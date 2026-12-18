#!/data/data/com.termux/files/usr/bin/bash
set -eu
cd "$HOME/.man-cave-upper-tv"
f=gateway-corrected.cjs
if grep -q 'const libraryPick=' "$f"; then echo "Upper library already installed"; exit 0; fi
test ! -e "$f.before-library" || { echo 'Previous backup exists'; exit 1; }
gateway_pid(){
 node - "$PWD/$f" <<'FIND'
const fs=require('fs'),target=process.argv[2],found=[];
for(const id of fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x))){
 try{
  const args=fs.readFileSync('/proc/'+id+'/cmdline','utf8').split('\0').filter(Boolean);
  if(!/(^|\/)node$/.test(args[0])||args.length>3||args.length<2)continue;
  if(args.length===3&&!/(^|\/)node$/.test(args[1]))continue;
  const file=args.at(-1);
  if(file===target||(['./gateway-corrected.cjs','gateway-corrected.cjs'].includes(file)&&fs.realpathSync('/proc/'+id+'/cwd')===process.cwd()))found.push(id);
 }catch{}
}
console.log(found.join(' '));
FIND
}
pid=$(gateway_pid)
if ! [[ "$pid" =~ ^[0-9]+$ ]]; then
 echo "Expected one gateway. Matching PIDs: ${pid:-none}. No changes."
 ps -ef | awk '/[g]ateway-corrected[.]cjs/{print "Gateway candidate PID",$2,"parent",$3}' || true
 curl -sS --max-time 5 -o /dev/null -w 'Gateway HTTP %{http_code}\n' http://192.168.4.27:8794/follow.html || true
 exit 1
fi
node <<'NODE'
const fs=require('fs'),crypto=require('crypto'),f='gateway-corrected.cjs',s=fs.readFileSync(f,'utf8');
if(crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex')!=='25a0113b09681c82970107bfe974dcc5532deefe')throw Error('Gateway version changed. No changes made.');
const patched=s.replace("const sceneIds=new Set(['gta6'", "const sceneIds=new Set(['broncos-history','gta6'")
.replace("const a=JSON.parse(body.toString());",`const raw=JSON.parse(body.toString());
  const libraryPick=raw?.upperLibrary?.['top-right'];
  if(sceneIds.has(libraryPick?.scene)&&Number.isFinite(libraryPick.at)){
   assignmentAt=Date.now();
   return lastAssignment={mode:'scene',scene:libraryPick.scene,key:'library-'+libraryPick.scene+libraryPick.at,at:libraryPick.at};
  }
  const a=raw?.libraryBase||raw;`)
.replace("const {body:manifest}=await request(root+", "const artRoot=scene==='broncos-history'?'https://raw.githubusercontent.com/Broncos5523/left-right-/b57e2f45a801ed14da18382842eb695c61afdc97/':root;const {body:manifest}=await request(artRoot+")
.replace("request(root+a.path)","request(artRoot+a.path)");
if(!patched.includes("request(artRoot+a.path)")||!patched.includes("const libraryPick="))throw Error('Patch mismatch');
fs.writeFileSync(f+'.library.cjs',patched);
NODE
node --check "$f.library.cjs"
[[ "$(gateway_pid)" == "$pid" ]] || { echo "Gateway changed, no restart"; exit 1; }
cp -p "$f" "$f.before-library"
start(){
 nohup env UPPER_TV_REVISION=59720f660d20f9cc44a3fb5296c5bac5cfb1dd1c UPPER_TV_INTEGRATED=1 UPPER_TV_FOOTBALL_PREVIEW=1 UPPER_TV_LOCAL_SCENES=1 UPPER_TV_LOCAL_FX=1 node "$HOME/.man-cave-upper-tv/$f" >>log 2>&1 </dev/null &
 newpid=$!
}
mv "$f.library.cjs" "$f"
kill "$pid" || { cp "$f.before-library" "$f"; exit 1; }
sleep 1
start
sleep 2
if kill -0 "$newpid" && curl -fsS --max-time 6 -o /dev/null http://192.168.4.27:8794/follow.html; then
 echo "Upper library installed"
else
 kill "$newpid" 2>/dev/null || true
 cp "$f.before-library" "$f"
 sleep 1
 start
 echo "Restored previous gateway"
 exit 1
fi
