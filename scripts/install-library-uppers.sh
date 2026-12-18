#!/data/data/com.termux/files/usr/bin/bash
set -eu
cd "$HOME/.man-cave-upper-tv"
f=gateway-corrected.cjs
if grep -q 'const libraryPick=' "$f"; then echo "Upper library already installed"; exit 0; fi
test ! -e "$f.before-library" || { echo 'Previous backup exists'; exit 1; }
pid=$(pgrep -f "^([^ ]*/)?node $HOME/.man-cave-upper-tv/gateway-corrected[.]cjs$" || true)
[[ "$pid" =~ ^[0-9]+$ ]] || { echo "Could not confirm one running gateway; no changes"; exit 1; }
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
