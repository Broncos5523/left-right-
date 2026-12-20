#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/mcsb-companion-v2"
test -f .env.local
test -d node_modules
find_companions(){
 node --input-type=module - "$PWD" <<'NODE'
import {readdirSync,readFileSync,readlinkSync} from 'node:fs';
const target=process.argv[2];
for(const pid of readdirSync('/proc').filter(p=>/^\d+$/.test(p))){try{
 if(Number(pid)===process.pid||readlinkSync('/proc/'+pid+'/cwd')!==target)continue;
 const args=readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0');
 if(args.some(a=>a==='hardware-scoped-bridge-start.mjs'||a.endsWith('/hardware-scoped-bridge-start.mjs')))console.log(pid);
}catch{}}
NODE
}
active="$(find_companions)"
case "$active" in *$'\n'*) echo "More than one companion found. Nothing changed."; exit 1;; esac
stage="$(mktemp -d "$HOME/.mcsb-activity-repair.XXXXXX")"
backup="$(mktemp -d "$HOME/.mcsb-activity-backup.XXXXXX")"
changed=false
cleanup(){ if [ "$changed" = true ]; then for file in hardware-xbox-network.mjs hardware-xbox-network-adapter.mjs hardware-device-handler.mjs hardware-device-listener.mjs; do cp "$backup/$file" "$file"; done; fi; rm -rf -- "$stage"; }
trap cleanup EXIT
source_base="https://raw.githubusercontent.com/Broncos5523/left-right-/29852fac017dad49af5cce01f4ab465a95855427"
echo "Downloading and verifying the Xbox storage update..."
for file in hardware-xbox-network.mjs hardware-xbox-network-adapter.mjs hardware-device-handler.mjs hardware-device-listener.mjs; do
 cp "$file" "$backup/$file"
 curl -fLsS --connect-timeout 10 --max-time 45 "$source_base/$file" -o "$stage/$file"
 node --check "$stage/$file"
done
(cd "$stage" && sha256sum --check --status <<'CHECKSUMS'
f4c7b3df2f520a3d5df6154b3941bc101fa26fa37f3cc288778b38f0e6cadbe7  hardware-xbox-network.mjs
253470085f5aa982509a6ab24745c972ddb27b2070f265f29369ae8423afc1ab  hardware-xbox-network-adapter.mjs
02c61d4ec8eef1fd3a447764cf583e41af5b716c6d587e5fb54501cca6cc18a9  hardware-device-handler.mjs
66021d90de76201fd5d2e77dfcd4b8a0422b72da405a00d967f07e2df7d84808  hardware-device-listener.mjs
CHECKSUMS
)
changed=true
for file in hardware-xbox-network.mjs hardware-xbox-network-adapter.mjs hardware-device-handler.mjs hardware-device-listener.mjs; do cp "$stage/$file" "$file"; done
changed=false
echo "UPDATE INSTALLED. Existing sign-in and database permissions unchanged."
echo "Checking Xbox storage..."
if ! (node hardware-xbox-network.mjs library | node --input-type=module -e '
let raw="";for await(const part of process.stdin)raw+=part;
const s=JSON.parse(raw).snapshot;
console.log(JSON.stringify({storage:s?.storage,storageStatus:s?.storageStatus},null,2));
'); then echo "Storage service unavailable; continuing with normal companion startup."; fi
active="$(find_companions)"
case "$active" in *$'\n'*) echo "Multiple companions found; no process stopped."; exit 1;; esac
if [ -n "$active" ]; then
 echo "Restarting only the hardware companion: $active"
 kill -TERM "$active"
 for ((attempt=0;attempt<15;attempt++)); do if ! kill -0 "$active" 2>/dev/null; then break; fi; sleep 1; done
 if kill -0 "$active" 2>/dev/null; then echo "Companion has not stopped; a duplicate was not started."; exit 1; fi
 for ((attempt=0;attempt<8;attempt++)); do
  replacement="$(find_companions)"
  if [ -n "$replacement" ]; then echo "Existing launcher restarted the updated companion: $replacement"; exit 0; fi
  sleep 1
 done
fi
echo "Starting the updated companion. Leave this session running."
exec env MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs

