# Approved room scenes

Five scene buttons use the fifteen supplied original images, without re-encoding
or changing their bytes. `assets/scenes/manifest.json` records every original's
dimensions, byte count, SHA-256 and screen assignment. Full-screen display uses
`object-fit: fill`: mismatched source proportions stretch to the TV viewport;
the stored originals remain intact. No extra backgrounds or image crops exist.

| Scene | Left wing | Right wing | Landscape 32-inch |
| --- | --- | --- | --- |
| First Amendment Audits | First supplied portrait | Second supplied portrait | Approved audit landscape |
| Watch WWE | First supplied superstar portrait | Second supplied superstar portrait | Arena without superstars |
| Xbox & Chill | Jason in Celtics jersey | Chuck in bedroom | Jason and Chuck |
| Play NBA 2K27 | Jayson Tatum facing right | Caitlin Clark facing left | Tatum and Clark |
| Play Madden | Bo Nix, orange throwback | Patrick Surtain II, navy alternate | Nix and Surtain |

## Live controls and receiver contract

- Command Center: `command-center-2-preview.html?view=scenes`.
- Existing authenticated controls: `command-center-2-controls.html?tab=presets`.
- Existing receivers: `left.html`, `right.html`, `analytics-tv.html`.
- A single Firebase `update(ref(db, 'screens'), patch)` replaces exactly `left`,
  `right` and `analytics`. `third`, cable screens and hardware assignments are
  excluded. Existing Firebase authentication and security rules still apply.
- Every assignment has `type: scene-artwork`, a catalog scene ID, its expected
  `screen`, the same `transitionId` and shared-clock `transitionAt`.
- A receiver that has not reported scene support gets the existing R8
  `receiverRefresh` command alongside its scene assignment. It reloads its same
  receiver URL, preserving rotation. Updated receivers do not reload on each
  scene change. The first upgrade allows six seconds for the shared transition;
  warm transitions allow 2.2 seconds after the controller preflight.
- Receivers preload their five artwork files and schedule the transition using
  Firebase's server offset. Network delivery, decoding and physical display
  latency can still affect when a real TV becomes visible.
- Only catalog scene/screen pairs can load. Arbitrary URLs are unsupported.
- Scene artwork has no tickers, controls, labels or Game Day FX. Leaving a
  scene restores the original sport routing, rotation and FX settings supplied
  by the next sports assignment.
- “Return to previous layout” stores all three pre-scene assignments on the
  controller and restores them in one update. Expired FX test and maintenance
  commands are omitted to prevent replay. A controller refresh retains this
  previous layout. Other controllers can select any sports content normally.
- Each receiver saves its scene locally. An isolated service worker caches the
  originals, scene code and receiver shells for an offline refresh. It handles
  only these resources; all other requests pass through. The server remains
  authoritative when Firebase reconnects. Receiver status contains a separate
  `scene` receipt, including stage, scene ID, transition ID and exact asset path.

## Existing hardware and hosting inspection

Production controller and receiver content is served by the existing GitHub
Pages site at `https://broncos5523.github.io/left-right-/`. The Cloudflare sports
feed (`cloudflare/room-feed`) and Xfinity bridge (`cloudflare/xfinity-bridge`)
are unchanged by this release. Scene timing uses the existing Firebase project
and does not require a new Cloudflare deployment.

The `harmony-local-bridge` branch's `hardware/harmony-bridge.mjs` was inspected.
Its authenticated local API exposes MartinLogan commands, existing wing
recovery and the existing Onn launch/status controls. It rejects cross-origin
commands and defines no Harmony activity-start or main-TV/Xbox input endpoint.
The controller already links to this bridge from Settings. This release leaves
those controls and the local configuration in place. Main-TV Audit/WWE
programming and Xbox input selection therefore remain in the existing TV
controls; this release sends no invented hardware command or source mapping.

## Verification and deployment

`tests/custom-scenes-browser.mjs` verifies all five scene selections, all fifteen
byte checksums, exact screen routing, the common deadline, full-screen sizing,
both portrait rotations, FX suppression, refresh, offline refresh, controller
refresh followed by sports return, cancellation of stale transitions and
unchanged unrelated screen assignments. Firebase and hardware are mocked in
these browser tests. They do not verify physical TV response or real account
write permissions.

The `Verify approved custom scenes` GitHub workflow runs this suite on the
isolated release branch and main. Existing shared-feed and Game Day FX checks
remain in place. Production acceptance also requires HTTP checks of all fifteen
artwork URLs against their SHA-256 values and checks of the deployed controller
and receiver sources. One room-level review covers the real TVs.

## Rollback

The pre-change source is commit `bb56f0fad2dec43bd89e169df8ca44fa887d556b`.
Keep the release's recorded backup branch before promoting to main. Roll back
by reverting the scene release commit on main, preserving subsequent unrelated
commits. The scene service worker uses network-first receiver/code requests;
a normal online refresh receives the restored pages. Returning to the previous
layout before rollback removes artwork assignments from the three TVs.

For a direct read-only artwork test, use
`scene-artwork.html?scene=play-madden&screen=left-wing` (or `right-wing` or
`landscape-32`). Replace the scene ID with any ID from the catalog. These links
do not send a TV assignment or any hardware command.
