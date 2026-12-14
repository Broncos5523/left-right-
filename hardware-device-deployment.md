# Hardware companion deployment — staging only

Do not replace the existing Harmony bridge. Run the companion as a separate process on the trusted LAN host.

## Preconditions
- Node.js 22 or newer and a working npm installation on Termux.
- Review the actual deployed Firebase rules against hardware-device-rules.fragment.json. Parent grants must not bypass restrictions.
- Provision a dedicated, least-privilege bridge identity. Do not copy a project-wide Admin credential onto the streaming device without reviewing its permissions. The current startup module uses Admin credentials and is not approved for production until this review is complete.
- Confirm owner UID and database URL locally. Never commit credentials.

## Staging
In a separate directory, obtain the main branch and install firebase-admin locally. Run:
```sh
node --test tests/hardware-device-protocol.test.mjs tests/hardware-local-command-adapter.test.mjs
```
Check the dependency works on Termux before configuring credentials.

## Acceptance
After security approval, start hardware-device-bridge-start.mjs with locally configured environment variables. Verify heartbeat, then one Home key and app discovery on each selected Roku. Verify app foreground separately. Check existing Harmony controls still work.

## Rollback
Stop only the companion process. Do not stop the Harmony server. Remove companion credentials and revert only the reviewed hardwareDevices rules changes if necessary.

No port forwarding. No automatic launch at boot until physical acceptance.

## Optional native Harmony controls
The companion reuses the existing local Harmony server at loopback port 8787; it does not expose it to the internet or replace it. After reviewing and deploying the scoped Firebase rules, enable only on the trusted host with MANCAVE_ENABLE_LOCAL_HARMONY=1 and the existing HARMONY_TOKEN supplied privately in its environment. The capability heartbeat reports configuration, not physical device availability. No token is sent to the browser or Firebase.
The staging controller supports eight soundbar keys and the existing GLANCE launch sequence. GLANCE acknowledgment can take longer than a Roku keypress. Do not repeat a timed-out command without checking the TV. Test actual soundbar response and Corner TV foreground once, using the existing LAN remote as fallback. Disabling the flag and restarting only the companion removes native Harmony availability.
The current Firebase Admin credential approach remains gated on least-privilege review; this documentation is not authorization to deploy broad credentials or replace live rules.

## Optional scene listener
The new scene listener is separately disabled by default. After security review of both scoped rule fragments, and only on the existing trusted host, MANCAVE_ENABLE_LOCAL_SCENES=1 enables the scene queue using the same private Harmony token. Existing LAN remote is not replaced. The scene executor implements the original bridge's six sports-room steps and the confirmed entertainment soundbar input. The soundbar handles HDMI source selection. Xbox requires discrete power on/off only; no automated Xbox game or app launches and no separate main-TV input switching are required. Xbox power commands remain unavailable until the actual device mapping is verified. Receipt status is partial even when every implemented step is accepted. Board/FX assignments and physical display state must be verified separately. Never repeat an unknown-outcome scene until checking the room.
The current scene and individual device queues are distinct; simultaneous requests can be rejected by the local bridge's busy guard. Consolidated tests should exercise one operation at a time. No production rules or server configuration are changed by these repository commits.

## Xbox power mapping (read-only discovery)
On the existing local Harmony host, run `node hardware-xbox-power-discovery.mjs` with the already configured HARMONY_IP and HARMONY_ID environment. It retrieves only the hub configuration and prints Xbox device candidates with their configured power command names. It never sends power commands. A candidate with both PowerOn and PowerOff is necessary but not sufficient: confirm it is the actual Series X and physically test each command before enabling the controller. Do not substitute PowerToggle, and do not start a Harmony activity that may power down other equipment. If the hub has no discrete mapping, evaluate authenticated Xbox Network remote power instead; do not store Xbox credentials in the repository.

## Preferred dedicated-account deployment (review required)
Use the new hardware-scoped-bridge-start.mjs instead of distributing an Admin service-account key. Create a separate Firebase Auth account for the companion (not the owner's login), record its UID, and use hardware-scoped-rules.mjs to generate the two explicit owner-path subtrees. The generator only prints JSON; it never changes Firebase.
Before merging those subtrees, inspect the entire deployed ruleset: any root or ancestor read/write grant that includes the new bridge account cannot be revoked by a deeper rule. Exclude this account from unrelated screen, account, and other project data grants before proceeding. Preserve existing receiver/controller access. Validate with an emulator and the actual rule configuration; do not replace the complete rules with the fragment.
Install the same Firebase JS SDK version used by the controller in the companion directory (firebase@10.14.1). Supply MANCAVE_OWNER_UID, MANCAVE_BRIDGE_UID, MANCAVE_BRIDGE_EMAIL, MANCAVE_BRIDGE_PASSWORD, MANCAVE_FIREBASE_API_KEY, MANCAVE_DATABASE_URL and, for enabled local Harmony/scenes, the existing HARMONY_TOKEN privately on the host. Keep the credentials in a protected local environment file, never in GitHub, browser storage or chat. Start hardware-scoped-bridge-start.mjs only after validating the dedicated account cannot access unrelated paths. The companion verifies the signed-in UID and disables the local Harmony/scene routes unless explicitly enabled.
The older Admin startup is retained as staging reference, not the preferred deployment path. Do not run both companions simultaneously.
