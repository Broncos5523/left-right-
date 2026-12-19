#!/usr/bin/env bash
# Stage only. Never stops a running bridge or sends a console command.
set -euo pipefail
umask 077
source_base="https://raw.githubusercontent.com/Broncos5523/left-right-/740d40f71199d3807212f387c443c48e7fbb2c7c"
current=""
for candidate in "$HOME/mcsb-companion-v2" "$HOME/mcsb-companion-setup/dist/hardware-companion"; do
 if [ -f "$candidate/.env.local" ] && [ -d "$candidate/node_modules" ]; then current="$candidate"; break; fi
done
if [ -z "$current" ]; then echo "Existing companion was not found. Nothing changed."; exit 1; fi
if [ ! -s "$HOME/.mcsb-xbox-node/tokens.json" ] || [ ! -s "$HOME/.mcsb-xbox-node/console.json" ]; then
 echo "Existing Xbox sign-in or console selection is missing. Nothing changed."; exit 1
fi
destination="$HOME/mcsb-gaming-profile"
if [ -e "$destination" ]; then echo "Gaming profile staging already exists. Nothing overwritten."; exit 1; fi
node --version >/dev/null
stage="$(mktemp -d "$HOME/.mcsb-gaming-profile.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
while read -r digest name; do
 curl --fail --location --silent --show-error --connect-timeout 10 --max-time 45 "$source_base/$name" -o "$stage/$name"
 printf '%s  %s\n' "$digest" "$stage/$name" | sha256sum --check --status
done <<'CHECKSUMS'
5b1f934500457218acb22cb8f9cdb4ed38505231b7c7827fac7f084cd3d9fd0e  hardware-device-handler.mjs
6d31ceaf7e445264ea5fb9d90f91faef810c94f14570c31c0ab8b89192f755e1  hardware-device-listener.mjs
a25de1da905c763e0f0d35168c48cca64629e77ff40997a41a4591a2d5699010  hardware-device-protocol.mjs
4a186123a93fe3fe3d82921abade287f0e424aa57e216f99c47594ea4ddea722  hardware-device-rules.fragment.json
b1e804aa7ac25a3bb1c346c292a345020cd4318c776ddc3d7b12111ccd28fca6  hardware-local-command-adapter.mjs
406cf8729f375892ecbcc24e06120af71f4f8713e636d4df4e06011395013bbe  hardware-roku-apps.mjs
3007d6a761f70838f11ee020a15786b5998eed4e582da4b611546320781d6bb0  hardware-roku-executor.mjs
d4202a189c9529f962c17e0e32d34c509573248f482f1d9dceb31eeb202542fd  hardware-scene-executor.mjs
4a7ea5649cabde84f27c412d7c1dc5adfb3b965c6300508e5233b7b0b1297214  hardware-scene-listener.mjs
366ef29163a2ed3e57f201da4499166a4c28df387dab287064fa774867986338  hardware-scene-protocol.mjs
62eeea324b543177324d99cf8c2841aed42f8e148a29dcae1829da0f4451f3b0  hardware-scene-rules.fragment.json
0e5c729aaad8e157b7eedd2d3d934e767f8297571e3074d80ef3dde868c744f2  hardware-scheduler.mjs
1f1babc1c4fbc33023f6792173520bff4d3e0cffca8f3fc5aefc0e5deef02212  hardware-scope-preflight.mjs
18f557ba8e8af38ac49e7a7d277b89992cac9d9305e3ec3b2e305a0def34e16c  hardware-scoped-bridge-start.mjs
0cb112c22c15f7164f25f6cc9d8d40b1fcbefb0ea57be413a800cadbd228af6d  hardware-scoped-rules.mjs
f4551036ee9a68d76cfc208bb4bc58b9054a84deee276b6d4c9ce395167740de  hardware-xbox-network-adapter.mjs
fbcd4c9790292950abe156025b4a37b30281f0068e30d1d516464a68a6a3349a  hardware-xbox-network.mjs
c39b84e4815ed072fd6a1050a1837491d7c0c8f011c8dc1428462fe73d6e4430  hardware-xbox-power-discovery.mjs
CHECKSUMS
cp "$current/.env.local" "$stage/.env.local"
chmod 600 "$stage/.env.local"
ln -s "$current/node_modules" "$stage/node_modules"
for file in "$stage"/*.mjs; do node --check "$file"; done
# Read-only connection check. Does not power or launch the Xbox.
(cd "$stage" && MANCAVE_PREFLIGHT_ONLY=1 MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs)
mv "$stage" "$destination"
trap - EXIT
echo "GAMING PROFILE STAGED — existing bridge still running."
echo "Next: stop only the old dedicated hardware companion, then start the staged companion."
echo "Start command: cd ~/mcsb-gaming-profile && MANCAVE_ENABLE_XBOX_NETWORK=1 node --env-file=.env.local hardware-scoped-bridge-start.mjs"
