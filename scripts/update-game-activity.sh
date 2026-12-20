#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/mcsb-companion-v2"
test -f .env.local
test -d node_modules
source_base="https://raw.githubusercontent.com/Broncos5523/left-right-/957e6915f959b6219f1872ed3cf07952c46dca7d"
stage="$(mktemp -d "$HOME/.mcsb-profile-update.XXXXXX")"
backup="$(mktemp -d "$HOME/.mcsb-profile-backup.XXXXXX")"
changed=false
cleanup(){ if [ "$changed" = true ]; then cp "$backup/hardware-xbox-network.mjs" .; cp "$backup/hardware-xbox-network-adapter.mjs" .; fi; rm -rf -- "$stage"; }
trap cleanup EXIT
for file in hardware-xbox-network.mjs hardware-xbox-network-adapter.mjs; do
 cp "$file" "$backup/$file"
 curl -fLsS --connect-timeout 10 --max-time 45 "$source_base/$file" -o "$stage/$file"
 node --check "$stage/$file"
done
(cd "$stage" && sha256sum --check --status <<'CHECKSUMS'
407e91fa9d4fd4c217a7dec2329f968b65c076ad84a00515d05a3c07d43d3ae6  hardware-xbox-network.mjs
0eb6b1dda23dc383600256a98b7f40177d5370295ecf4116626f5b78248cb37a  hardware-xbox-network-adapter.mjs
CHECKSUMS
)
changed=true
cp "$stage/hardware-xbox-network.mjs" .
cp "$stage/hardware-xbox-network-adapter.mjs" .
changed=false
rm -rf -- "$stage"
trap - EXIT
echo "GAME ACTIVITY UPDATE INSTALLED — starting companion. Previous code saved at $backup"
echo "Read-only current/last-played check:"
if ! (node hardware-xbox-network.mjs library | node --input-type=module -e '
let raw=""; for await(const part of process.stdin)raw+=part;
const s=JSON.parse(raw).snapshot;
console.log(JSON.stringify({currentGame:s?.currentTitle,lastGame:s?.lastTitle,lastPlayed:s?.lastPlayedAt,historyStatus:s?.historyStatus},null,2));
'); then echo "Activity check unavailable; starting the companion for normal controller use."; fi
exec env MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs

