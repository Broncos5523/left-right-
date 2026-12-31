#!/usr/bin/env bash
# Update only the already-installed Madden board renderer/coverage. No ADB or companion actions.
set -euo pipefail
umask 077
C="${1:?Pinned commit required}"
[[ "$C" =~ ^[a-f0-9]{40}$ ]] || exit 1
: "${PREFIX:?Run on the existing Man Cave Termux host}"
ROOT="$HOME/.man-cave/madden-franchise"
SVC="$PREFIX/var/service/man-cave-madden-franchise"
test -s "$ROOT/scene-targets.json" && test -f "$SVC/run" && test -s "$ROOT/incoming/index.json" || { echo "Existing Madden installation not found. No changes.";exit 1; }
HOST="$(node -e 'let u=new URL(require(process.argv[1]).origin);if(u.protocol!=="http:"||!/^192\.168\.4\.\d+$/.test(u.hostname)||u.port!=="8796")process.exit(1);console.log(u.hostname)' "$ROOT/scene-targets.json")"
DEST="$ROOT/releases/$C"
if [ ! -d "$DEST" ]; then
 stage="$(mktemp -d "$ROOT/runtime.XXXXXX")";trap 'rm -rf -- "$stage"' EXIT
 for f in franchise-model.cjs madden-gm.cjs franchise-view.cjs franchise-server.cjs headshots.json test-franchise.cjs;do curl -fsSL --retry 3 "https://raw.githubusercontent.com/Broncos5523/left-right-/$C/madden-franchise/runtime/$f" -o "$stage/$f";done
 (cd "$stage" && node --test test-franchise.cjs)
 mv "$stage" "$DEST";trap - EXIT
fi
backup="$ROOT/runtime-run-backup-$(date +%Y%m%d%H%M%S)"
cp "$SVC/run" "$backup"
sv down "$SVC" >/dev/null
cat > "$SVC/run.new" <<RUN
#!$PREFIX/bin/sh
exec "$PREFIX/bin/node" "$DEST/franchise-server.cjs" "$HOST" 8796
RUN
chmod 700 "$SVC/run.new";mv "$SVC/run.new" "$SVC/run"
ok=0
if sv up "$SVC" >/dev/null;then
 for i in $(seq 1 25);do if curl -fsS --max-time 3 "http://$HOST:8796/health" >/dev/null 2>&1;then ok=1;break;fi;sleep 1;done
fi
if [[ "$ok" != 1 ]];then sv down "$SVC" || true;cp "$backup" "$SVC/run";sv up "$SVC" || true;echo "Madden runtime upgrade failed; previous release restored.";exit 1;fi
echo "MADDEN DATA COVERAGE UPDATE VERIFIED — hardware companion and displays untouched."
