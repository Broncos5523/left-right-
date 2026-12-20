#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/mcsb-companion-v2"
test -f .env.local
test -d node_modules
stage="$(mktemp -d "$HOME/.mcsb-profile-repair.XXXXXX")"
backup="$(mktemp -d "$HOME/.mcsb-profile-backup.XXXXXX")"
changed=false
cleanup(){ if [ "$changed" = true ]; then cp "$backup/hardware-xbox-network.mjs" .; cp "$backup/hardware-xbox-network-adapter.mjs" .; fi; rm -rf -- "$stage"; }
trap cleanup EXIT
source_base="https://raw.githubusercontent.com/Broncos5523/left-right-/61002b0a7847b657f231e0020c7266aed3e020ae"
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
echo "ACTIVE INSTALLATION UPDATED — existing process was not stopped."
echo "Checking profile with existing Microsoft authorization. No console command sent."
node hardware-xbox-network.mjs library | node --input-type=module -e '
let raw=""; for await (const part of process.stdin) raw+=part;
const result=JSON.parse(raw),s=result.snapshot;
if(!s)throw Error("Profile snapshot missing");
console.log(JSON.stringify({gamertag:s.gamertag,gamerscore:s.gamerscore,picture:s.gamerpic?"available":"unavailable",profileStatus:s.profileStatus,presenceStatus:s.presenceStatus},null,2));
'
echo "PROFILE CHECK COMPLETE — bridge restart still pending."
