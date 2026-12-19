#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/mcsb-gaming-profile"
test -f .env.local
test -d node_modules
source_base="https://raw.githubusercontent.com/Broncos5523/left-right-/61002b0a7847b657f231e0020c7266aed3e020ae"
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
734f278fafc6f3da58c0dc01c7f896997172ec47de6881fbe5869311a4e59928  hardware-xbox-network.mjs
2f0103c1001024332703c02d062c7af7413058c4aca0905b922f0a0dd417778c  hardware-xbox-network-adapter.mjs
CHECKSUMS
)
changed=true
cp "$stage/hardware-xbox-network.mjs" .
cp "$stage/hardware-xbox-network-adapter.mjs" .
changed=false
rm -rf -- "$stage"
trap - EXIT
echo "PROFILE UPDATE INSTALLED — starting companion. Previous code saved at $backup"
exec env MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs
