#!/usr/bin/env bash
# Installs an isolated local Madden service, validates data and stages the five-board scene.
# No display launch, EA account actions, unrelated hardware changes, or public data.
set -euo pipefail
umask 077
COMMIT="${1:?Pinned repository commit required}"
ROSTER_URL="${2:?Madden GM roster CSV URL required}"
TARGET_MAP="${3:?Private display map file required}"
test -s "$TARGET_MAP" || { echo "Missing private display map"; exit 1; }
[[ "$COMMIT" =~ ^[a-f0-9]{40}$ ]] || { echo "Invalid release"; exit 1; }
[[ "$ROSTER_URL" =~ ^https://maddengm\.com/wp-json/maddenscout/v1/league/[a-zA-Z0-9]+/export/rosters\.csv$ ]] || { echo "Invalid roster download link"; exit 1; }
: "${PREFIX:?Run on your existing Man Cave Termux server}"
for bin in node curl adb sv; do command -v "$bin" >/dev/null || { echo "Missing $bin"; exit 1; }; done
ROOT="$HOME/.man-cave/madden-franchise"
SERVICE="$PREFIX/var/service"
MADDEN_SVC="$SERVICE/man-cave-madden-franchise"
COMPANION_SVC="$SERVICE/hardware-companion"
BASE="https://raw.githubusercontent.com/Broncos5523/left-right-/$COMMIT"
mkdir -p "$ROOT"
test -s "$ROOT/incoming/index.json" || { echo "Initial Companion export not found. No service changes made."; exit 1; }
test -d "$COMPANION_SVC" || { echo "Existing hardware-companion service not found. No service changes made."; exit 1; }
stage="$(mktemp -d "$ROOT/stage.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
for f in franchise-model.cjs madden-gm.cjs franchise-view.cjs franchise-server.cjs headshots.json test-franchise.cjs; do curl -fsSL --retry 3 "$BASE/madden-franchise/runtime/$f" -o "$stage/$f"; done
for f in hardware-scene-executor.mjs hardware-scene-listener.mjs hardware-scene-protocol.mjs madden-franchise-scene.mjs; do curl -fsSL --retry 3 "$BASE/$f" -o "$stage/$f"; node --check "$stage/$f"; done
(cd "$stage" && node --test test-franchise.cjs)
# Before touching the real companion, resolve the active service directory without reading credentials.
status="$(sv status "$COMPANION_SVC")"
pid="$(printf '%s\n' "$status" | sed -n 's/.*(pid \([0-9][0-9]*\)).*/\1/p')"
[[ "$pid" =~ ^[0-9]+$ ]] || { echo "Hardware companion not running. Stopped before changes."; exit 1; }
companion="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
if [[ ! -f "$companion/hardware-scoped-bridge-start.mjs" || ! -f "$companion/hardware-scene-executor.mjs" ]]; then
 echo "Cannot identify the running companion directory safely. Stopped before changes."; exit 1
fi
# Only the exact, known mapped displays; pin Android identities before any launch.
cp "$TARGET_MAP" "$stage/targets.json"
HOST="$(node -e 'const x=require(process.argv[1]);const u=new URL(x.origin);if(u.protocol!=="http:"||!/^192\.168\.4\.\d+$/.test(u.hostname)||u.port!=="8796"||u.pathname!=="/"||u.search||u.hash||u.username||u.password)process.exit(1);console.log(u.hostname)' "$stage/targets.json")"
ORIGIN="http://$HOST:8796"
if [[ -f "$ROOT/scene-active.json" ]] && node -e 'let a=require(process.argv[1]);process.exit(a.length?0:1)' "$ROOT/scene-active.json"; then echo "Return to normal boards before updating. No changes.";exit 1;fi
# User's local roster link never enters GitHub, logs, browser pages or Firebase.
printf '%s\n' "$ROSTER_URL" > "$ROOT/madden-gm-roster-url.txt"
chmod 600 "$ROOT/madden-gm-roster-url.txt"
mkdir -p "$ROOT/releases/$COMMIT"
for f in franchise-model.cjs madden-gm.cjs franchise-view.cjs franchise-server.cjs headshots.json test-franchise.cjs; do cp "$stage/$f" "$ROOT/releases/$COMMIT/$f";done
# Verify all three private downloads before installing the service.
node - "$ROOT" "$ROOT/releases/$COMMIT/madden-gm.cjs" <<'NODE'
const fs=require('fs'),path=require('path');const root=process.argv[2],gm=require(process.argv[3]);
gm.refresh(fs.readFileSync(path.join(root,'madden-gm-roster-url.txt'),'utf8').trim(),root).then(v=>console.log('ROSTERS / SCHEDULE / STANDINGS VERIFIED:',v.roster.filter(r=>r.Abbr).length,'assigned roster records;',v.schedule.length,'scheduled games.')).catch(()=>{console.error('Madden GM data unavailable or inconsistent. No hardware changes made.');process.exitCode=1});
NODE
# Create or update only the isolated franchise service with immutable release path.
if [[ -d "$MADDEN_SVC" ]]; then sv down "$MADDEN_SVC" >/dev/null; else mkdir -p "$MADDEN_SVC";touch "$MADDEN_SVC/down";fi
cat > "$MADDEN_SVC/run.new" <<RUN
#!$PREFIX/bin/sh
exec "$PREFIX/bin/node" "$ROOT/releases/$COMMIT/franchise-server.cjs" "$HOST" 8796
RUN
chmod 700 "$MADDEN_SVC/run.new";mv "$MADDEN_SVC/run.new" "$MADDEN_SVC/run"
rm -f "$MADDEN_SVC/down"
for i in $(seq 1 12);do if sv up "$MADDEN_SVC" >/dev/null 2>&1;then break;fi;sleep 1;done
ok=0
for i in $(seq 1 25); do if curl -fsS --max-time 3 "$ORIGIN/health" > "$stage/health.json" 2>/dev/null; then ok=1;break;fi;sleep 1;done
if [[ "$ok" != 1 ]]; then echo "Madden board service not healthy; existing companion left unchanged.";exit 1;fi
echo "MADDEN BOARD SERVICE HEALTHY"
cat "$stage/health.json";echo
# Pin all five identities in the private configuration. No TV launch or power commands.
node "$stage/madden-franchise-scene.mjs" --configure "$stage/targets.json" || { echo "Franchise service ready, but display mapping not verified. Existing companion left unchanged.";exit 1; }
for role in top-left top-right left right bottom; do curl -fsS --max-time 5 "$ORIGIN/board?role=$role" >/dev/null;done
# Back up four existing modules, stop/start only hardware companion; rollback if health fails.
backup="$ROOT/companion-backup-$(date +%Y%m%d%H%M%S)"
mkdir -p "$backup"
files=(hardware-scene-executor.mjs hardware-scene-listener.mjs hardware-scene-protocol.mjs madden-franchise-scene.mjs)
for f in "${files[@]}";do [[ ! -f "$companion/$f" ]] || cp "$companion/$f" "$backup/$f";done
rollback(){ echo "Rolling back companion modules";sv down "$COMPANION_SVC" >/dev/null || true;for f in "${files[@]}";do if [[ -f "$backup/$f" ]];then cp "$backup/$f" "$companion/$f";else rm -f "$companion/$f";fi;done;sv up "$COMPANION_SVC" >/dev/null || true; }
sv down "$COMPANION_SVC" >/dev/null
for f in "${files[@]}";do if ! cp "$stage/$f" "$companion/$f.new" || ! mv "$companion/$f.new" "$companion/$f";then rollback;exit 1;fi;done
if ! sv up "$COMPANION_SVC";then rollback;exit 1;fi
sleep 4
if ! sv status "$COMPANION_SVC" | grep -q '^run:';then rollback;exit 1;fi
echo "READY: Five board endpoints verified; hardware companion restarted. No displays changed."
echo "The existing controller needs the owner-scoped scene rules update and website publication before the scene appears."
