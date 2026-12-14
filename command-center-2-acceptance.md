# Command Center 2.0 — consolidated installation and acceptance

## Release boundary
Use the native staging controller until acceptance. The old production entry point and local Harmony server stay available. Shared controller modules have been updated in the repository; this is not a guarantee that every old page is unchanged. Approved scene assets and display destinations are not redesigned.

Staging: https://broncos5523.github.io/left-right-/command-center-native-staging.html

## One local installation
1. Review the entire live Realtime Database ruleset and back it up. Compare against the two generated hardware rule subtrees. Existing parent grants must not give the dedicated bridge account access to unrelated data; preserve original controller and receiver access.
2. Create a separate Firebase Authentication user for hardware only, record its UID and the controller owner's UID. Keep passwords and Harmony authorization on the existing trusted local host only.
3. Extract the package from the Package hardware companion workflow to a separate directory on the existing Node 22+ hardware host. Do not replace the running Harmony server. In this new directory, run npm ci after the package lock is available.
4. Copy .env.example to .env.local, restrict file permissions, and fill the configuration locally. Generate review-only rules with npm run rules; merge only after reviewing the entire ruleset. Never upload .env.local or generated credentials.
5. Set the two local feature flags only if the corresponding bridge configuration is ready. Run npm run preflight first. It signs in as the dedicated account and checks read-scope boundaries without sending hardware commands. It does not prove all deployed write permissions. Review and emulator-check the full merged rules before running npm start.
6. Start the companion separately in the foreground. Confirm both hardware and scene heartbeats where enabled. No auto-start at boot until acceptance.

## One consolidated physical review
- Open staging on the iPhone, confirm sign-in, 13 TV tiles, seven tabs, eight scene tiles and existing sports/board selection.
- Verify one command on each Roku and its installed-app list; confirm actual foreground on the correct TV.
- Verify soundbar volume and discrete HDMI 2/3 selection; do not change unrelated TV inputs.
- Verify Onn status and portrait restoration, then the corner Apple TV GLANCE recovery if needed.
- Run npm run discover to inspect the actual Xbox power mapping without sending commands. Only enable Xbox after discrete PowerOn and PowerOff are physically verified. No game/app launches or separate main-TV switching.
- Exercise the eight scenes once each. Game Time/NFL Game Day: portrait rotation, both 19-inch GLANCE devices, Right 65 Xfinity/YouTube respectively, HDMI 2, FX enabled. Entertainment: existing approved wing and analytics artwork, HDMI 3, FX disabled. GTA 6: both wing showcases plus Leonida map on 32-inch analytics. Time to Audit: approved three-display artwork, HDMI 2, main Xfinity YouTube command, FX disabled. Programming and games selected manually. Xbox power is still a separate unresolved command mapping.
- Restore sports layout and verify a live game assignment, stats, Game Day FX, Live Sync and settings. Do not interpret Firebase writes or hardware acknowledgments as proof of visible playback.
- Keep production cutover separate and explicit until results are accepted.

## Rollback
Stop only the new companion. Retain the existing Harmony service and controller. Revert only reviewed Firebase rule changes from the backup if necessary and disable the new dedicated account. Never retry an unknown-outcome power/scene command before inspecting the room.

## Current blockers
No live Firebase rules, local host shell, or physical TV access are available from the repository workflow. The isolated emulator and mock hardware checks are not production acceptance. Xbox discrete power has not been mapped on the actual hub.
