#!/usr/bin/env bash
# Stage a separate Xbox-enabled companion without touching the running process.
set -euo pipefail
umask 077
old="$HOME/mcsb-companion-setup/dist/hardware-companion"
dest="$HOME/mcsb-companion-v2"
base="https://raw.githubusercontent.com/Broncos5523/left-right-/7619918ee1d0af4ca7d79ad5f2ad3a1222b0a5ec"
test -f "$old/.env.local"
test -d "$old/node_modules"
test -s "$HOME/.mcsb-xbox-node/tokens.json"
test -s "$HOME/.mcsb-xbox-node/console.json"
if [ -e "$dest" ]; then echo "Existing staging directory; nothing overwritten"; exit 1; fi
stage="$(mktemp -d "$HOME/.mcsb-v2.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
for file in hardware-scoped-bridge-start.mjs hardware-scoped-rules.mjs hardware-scope-preflight.mjs hardware-device-listener.mjs hardware-device-handler.mjs hardware-device-protocol.mjs hardware-roku-executor.mjs hardware-roku-apps.mjs hardware-local-command-adapter.mjs hardware-scene-listener.mjs hardware-scene-executor.mjs hardware-scene-protocol.mjs hardware-scheduler.mjs hardware-xbox-power-discovery.mjs hardware-xbox-network.mjs hardware-xbox-network-adapter.mjs hardware-device-rules.fragment.json hardware-scene-rules.fragment.json; do
 curl -fLsS --retry 2 "$base/$file" -o "$stage/$file"
done
cp "$old/.env.local" "$stage/.env.local"
chmod 600 "$stage/.env.local"
ln -s "$old/node_modules" "$stage/node_modules"
cd "$stage"
for file in *.mjs; do node --check "$file"; done
MANCAVE_PREFLIGHT_ONLY=1 MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs
cd "$HOME"
mv "$stage" "$dest"
trap - EXIT
echo "XBOX COMPANION V2 STAGED — existing companion still running."
