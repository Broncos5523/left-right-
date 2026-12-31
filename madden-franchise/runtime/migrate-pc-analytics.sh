#!/usr/bin/env bash
# Correct only Madden's bottom display, restoring the misrouted Live Game Center.
set -euo pipefail
umask 077
C="${1:?Pinned commit required}"
[[ "$C" =~ ^[a-f0-9]{40}$ ]] || exit 1
: "${PREFIX:?Run on existing Man Cave Termux server}"
ROOT="$HOME/.man-cave/madden-franchise"
CFG="$ROOT/scene-targets.json"
SVC="$PREFIX/var/service/hardware-companion"
test -s "$CFG" && test -d "$SVC" || { echo "Existing installation not found";exit 1; }
B="https://raw.githubusercontent.com/Broncos5523/left-right-/$C"
W="$(mktemp -d "$ROOT/pc-fix.XXXXXX")";trap 'rm -rf -- "$W"' EXIT
for f in madden-franchise-scene.mjs test-pc-routing.mjs;do curl -fsSL --retry 3 "$B/$f" -o "$W/$f";done
curl -fsSL --retry 3 "$B/madden-franchise/runtime/update-runtime.sh" -o "$W/update-runtime.sh"
(cd "$W" && node --test test-pc-routing.mjs)
pid="$(sv status "$SVC" | sed -n 's/.*(pid \([0-9][0-9]*\)).*/\1/p')"
[[ "$pid" =~ ^[0-9]+$ ]] || { echo "Hardware companion not running";exit 1; }
localdir="$(readlink "/proc/$pid/cwd")"
test -f "$localdir/hardware-scoped-bridge-start.mjs" && test -f "$localdir/madden-franchise-scene.mjs" || { echo "Unrecognized companion directory";exit 1; }
BACKUP="$ROOT/pc-routing-backup-$(date +%Y%m%d%H%M%S)";mkdir -p "$BACKUP"
cp "$CFG" "$BACKUP/scene-targets.json";cp "$localdir/madden-franchise-scene.mjs" "$BACKUP/madden-franchise-scene.mjs"
# Build an exact new map, preserve the four device identities and all active flags.
node --input-type=module - "$W/madden-franchise-scene.mjs" "$CFG" "$W/targets.json" <<'JS'
import fs from 'node:fs';import {pathToFileURL} from 'node:url';
const [modulepath,cfgPath,out]=process.argv.slice(2);const {validateConfig}=await import(pathToFileURL(modulepath));const cfg=validateConfig(JSON.parse(fs.readFileSync(cfgPath,'utf8'))),old=cfg.targets.find(x=>x.role==='bottom');
if(old.target!=='emulator-5554'&&old.target!=='pc-analytics')throw Error('Unexpected existing bottom target; no changes');
const next={...cfg,targets:cfg.targets.map(x=>x.role==='bottom'?{role:'bottom',target:'pc-analytics',pkg:'browser',restoreUrl:'https://broncos5523.github.io/left-right-/analytics-tv.html'}:x)};
validateConfig(next);fs.writeFileSync(out,JSON.stringify(next,null,2)+'\n',{mode:0o600});
JS
bash "$W/update-runtime.sh" "$C"
# Do not let another scene request race this change.
sv down "$SVC" >/dev/null
rollback(){ cp "$BACKUP/scene-targets.json" "$CFG";cp "$BACKUP/madden-franchise-scene.mjs" "$localdir/madden-franchise-scene.mjs";sv up "$SVC" >/dev/null || true; }
# Restore ONLY old bottom's original receiver, using its pinned identity.
if ! node --input-type=module - "$W/madden-franchise-scene.mjs" "$CFG" "$ROOT/scene-active.json" <<'JS'
import fs from 'node:fs';import {pathToFileURL} from 'node:url';
const [mp,p,ap]=process.argv.slice(2);const {validateConfig,systemIO}=await import(pathToFileURL(mp));
const cfg=validateConfig(JSON.parse(fs.readFileSync(p,'utf8'))),old=cfg.targets.find(x=>x.role==='bottom'),active=fs.existsSync(ap)?JSON.parse(fs.readFileSync(ap,'utf8')):[];
if(old.target==='emulator-5554'&&active.includes('bottom')){const io=systemIO();const expected=old.identity.toLowerCase().padStart(16,'0');if(!await io.connect(old.target)||await io.identity(old.target)!==expected||!await io.hasBrowser(old))throw Error('Original Live Game Center not verified; no display change');await io.launch(old,old.restoreUrl);console.log('LIVE GAME CENTER RESTORED');}
JS
then rollback;exit 1;fi
if ! cp "$W/madden-franchise-scene.mjs" "$localdir/madden-franchise-scene.mjs.new" || ! mv "$localdir/madden-franchise-scene.mjs.new" "$localdir/madden-franchise-scene.mjs" || ! cp "$W/targets.json" "$CFG.new" || ! mv "$CFG.new" "$CFG" || ! sv up "$SVC" >/dev/null;then rollback;exit 1;fi
sleep 4
if ! sv status "$SVC" | grep -q '^run:';then rollback;exit 1;fi
H="$(node -e 'console.log(new URL(require(process.argv[1]).origin).origin)' "$CFG")"
curl -fsS --max-time 5 "$H/pc-analytics" >/dev/null
echo 'PC ANALYTICS ROUTING INSTALLED — other displays unchanged.'
echo "Refresh the existing GitHub analytics TV page; allow local network access if requested."
