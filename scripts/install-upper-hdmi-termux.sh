#!/data/data/com.termux/files/usr/bin/bash
# Staged, pinned upper Samsung upgrade. Does not touch the sports gateway.
set -Eeuo pipefail
REV=59b11d28c7c3e77d0f04a8269af3ad3e97e24167
ROOT="https://raw.githubusercontent.com/Broncos5523/left-right-/$REV"
COMP="$HOME/mcsb-companion-v2"
RUN="$PREFIX/var/service/harmony/run"
BRIDGE="$HOME/harmony-bridge.mjs"
BACK="$HOME/.mcsb-hdmi-backup-$(date +%s)"
STAGE="$BACK/stage"
[ -f "$BRIDGE" ] && [ -f "$COMP/hardware-device-protocol.mjs" ] && [ -f "$COMP/hardware-local-command-adapter.mjs" ] && [ -f "$RUN" ] && [ ! -L "$RUN" ] || { echo "Expected service layout not found; nothing changed"; exit 1; }
sv status harmony | grep -q '^run:'
sv status hardware-companion | grep -q '^run:'
grep -q 'harmony-bridge.mjs' "$RUN" || { echo "Unexpected Harmony start script; nothing changed"; exit 1; }
mkdir -p "$STAGE" "$BACK/home" "$BACK/companion"
chmod 700 "$BACK"
download() {
 curl -fsSL --max-time 35 "$ROOT/$1" -o "$STAGE/$1"
 node --check "$STAGE/$1"
 node -e 'const b=require("fs").readFileSync(process.argv[1]);if(require("crypto").createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")!==process.argv[2])process.exit(1)' "$STAGE/$1" "$2"
}
download h.mjs 1a090c347dc4309f0abf51b27e02fc6ab48ea671
download hardware-xbox-power-discovery.mjs 139a4aabaa58596219cc5d2b4837e38e26e23c1e
download upper-tv-input-model.mjs 7311a1bec9ddcb81e34ff7d38a745f23c5dad72d
download hardware-device-protocol.mjs 33201b5bf80e9378e57af1bf8f66850a5c89de4c
download hardware-local-command-adapter.mjs 62e5bbfbeddcd572ea46760d0bdb856d1b1e027c
cp -p "$RUN" "$BACK/run"
for file in harmony-bridge.mjs hardware-xbox-power-discovery.mjs upper-tv-input-model.mjs; do
 if [ -f "$HOME/$file" ]; then cp -p "$HOME/$file" "$BACK/home/$file"; fi
done
for file in hardware-device-protocol.mjs hardware-local-command-adapter.mjs; do cp -p "$COMP/$file" "$BACK/companion/$file"; done
rollback() {
 trap - ERR
 echo "Upgrade check failed; restoring previous hardware service files"
 sv down hardware-companion || true
 sv down harmony || true
 cp -p "$BACK/run" "$RUN"
 for file in harmony-bridge.mjs hardware-xbox-power-discovery.mjs upper-tv-input-model.mjs; do
  if [ -f "$BACK/home/$file" ]; then cp -p "$BACK/home/$file" "$HOME/$file"; else rm -f "$HOME/$file"; fi
 done
 cp -p "$BACK/companion/"*.mjs "$COMP/"
 sv up harmony || true
 sv up hardware-companion || true
 exit 1
}
trap rollback ERR
sv down hardware-companion
sv down harmony
cp "$STAGE/h.mjs" "$BRIDGE"
cp "$STAGE/hardware-xbox-power-discovery.mjs" "$STAGE/upper-tv-input-model.mjs" "$HOME/"
cp "$STAGE/hardware-device-protocol.mjs" "$STAGE/hardware-local-command-adapter.mjs" "$COMP/"
# Preserve all existing service configuration and credentials; only enable this feature.
if ! grep -q '^export HARMONY_UPPER_TVS_ENABLED=1$' "$RUN"; then
 sed -i '1a export HARMONY_UPPER_TVS_ENABLED=1' "$RUN"
fi
sv up harmony
sleep 3
curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:8787/
sv up hardware-companion
sleep 5
sv status harmony | grep '^run:'
sv status hardware-companion | grep '^run:'
curl -fsS --max-time 5 -o /dev/null http://192.168.4.27:8794/follow.html
trap - ERR
echo "Hardware processes updated; no input commands sent. Firebase authorization and TV behavior still need verification."
echo "Backup: $BACK"
