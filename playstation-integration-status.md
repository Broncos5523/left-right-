# PlayStation gaming integration

## Implemented

The existing Gaming page keeps Xbox as its default. The adjacent PlayStation selector opens the same profile, activity, three portrait library tiles and storage layout with blue accents. The online indicator remains green. Xbox artwork, game commands, storage behavior and authentication are unchanged.

The PS5 page reads a bounded display-only snapshot from `hardwareDevices/<owner>/receipts/playstation-snapshot-v1` using the existing authenticated Firebase SDK. Profile avatar, online ID, trophy level, PSN online status, independently discovered console state, current PS5 title and recently played titles are mapped from the user's existing `~/mcsb-playstation/snapshot.mjs`. Trophy levels are strings in psn-api 2.18.1 and are converted explicitly. The recent list uses `data.gameLibraryTitlesRetrieve.games` and `image.url`, confirmed against that installed version. Game-dependent backgrounds use the returned title image; no new third-party title lookup is guessed.

The existing companion publishes every minute when `MANCAVE_ENABLE_PLAYSTATION=1`. Polls never overlap. The fixed local script executes with a timeout and without a shell. Its existing refresh-token/NPSSO flow is reused; token expiry renewal is not claimed verified. Raw responses, auth files, account identifiers and process errors never enter Firebase. A failed poll clears the public snapshot; a stopped publisher cannot leave a live online/current label after two minutes. Account changes unsubscribe and clear loaded data.

No database rules change, new server, duplicated Harmony/Roku listener or additional Firebase login is required: existing bridge receipts write rights and owner read rights are reused. Refresh PlayStation reconnects the status subscription; it does not force a separate PSN request. A new source poll arrives on the one-minute schedule.

## Local activation

Run `scripts/install-playstation-dashboard.mjs` on the existing Termux host with the exact repository commit as its argument. It downloads two checksum-verified display/publisher modules, performs one read-only snapshot check, backs up and patches only the existing startup file and one environment flag, then restarts only the uniquely identified companion process. Xbox and Harmony modules are not replaced. Existing runtime flags are preserved in memory. Existing PSN and TV pairing files are untouched.

Private backup: `~/mcsb-companion-v2/backup-before-ps5/dashboard-<timestamp>/`. Do not publish it; it contains the original environment configuration. After a successful update, future starts through the existing `.env.local` command retain PlayStation polling.

## Not established yet

- Installed game inventory and console storage: shown as unavailable.
- Owned library: psn-api 2.18.1 exports `getPurchasedGames` with pagination and membership fields, but authenticated results for this account have not been verified. Played history is not substituted for ownership.
- Complete PlayStation Plus library or subscription entitlement verification.
- PS5 remote wake, power-off or title launch. The power button is disabled and explains that wake is unconnected.
- Side TV wake, direct HDMI selection, standalone controls and the dedicated PlayStation scene. Existing pairing is not changed; these require physical acceptance. No other TV or lighting changes are attached to PS5 selection.
- Harmony activity `54073775` mapping. No Harmony listener or remote mapping is changed by this phase.

## Validation

`node --test tests/playstation-integration.test.mjs tests/gaming-activity.test.mjs tests/hardware-device-protocol.test.mjs tests/hardware-xbox-network-adapter.test.mjs tests/hardware-scene-executor.test.mjs`

These cover the exact snapshot schema, trophy conversion, title art identity, secret filtering, unknown power, stale activity, failed publication and publisher shutdown, alongside existing Xbox/device/scene regressions. Live account delivery and physical TV controls remain separate acceptance steps.


## Side TV control and isolated scene

The user verified authenticated TV reads, console-on state, and direct HDMI 2 read-back on 2026-12-20. HDMI selection uses the input list's canonical `hdmi2` identifier; the display label `HDMI-2` is rejected by this TV. The `ENABLED: "FALSE"` metadata is not treated as proof that canonical input selection is unsupported.

The dashboard now adds a dedicated PlayStation 5 scene and independent side TV on/off/HDMI 1/HDMI 2 buttons below the existing dashboard. The scene travels through the existing scene queue as `playstation-5`; it returns before all room-wide Harmony, Roku, Xbox, boards and lighting execution. The dedicated companion flag `MANCAVE_ENABLE_SIDE_TV=1` gates both queue handlers. New controls remain disabled until the enabled companion heartbeat is observed. PS5 remote wake remains manual, and the scene result is explicitly partial.

Activation requires the narrow Firebase migration `publish-ps5-rules-cloudshell.py`, followed by `scripts/install-ps5-tv-controls.mjs <pinned-commit>` on Termux. The migration changes only three validation strings within the uniquely identified existing explicit owner scope. Ownership/authentication grants and unrelated commands remain unchanged. It backs up live rules and verifies the published result. The installer backs up shared companion files, patches existing startup while preserving Xbox/Harmony configuration, validates staged imports with a read-only scope preflight and restarts only the existing companion. No new listener or server is created.

Cold-TV wake, power-off and physical selection of HDMI 1 still need the final consolidated acceptance review. Harmony Elite activity mapping remains outside this change.


## Gaming runtime recovery

The Home scene now uses an explicit PlayStation brand SVG image. `scripts/repair-gaming-companion.mjs` restores and persists Xbox Network, PlayStation polling and side-TV enable flags without replacing authentication or console modules. It identifies actual scoped-companion Node entry points beneath the existing user's home, compares owner/bridge/database and private configuration, preserves active room features, performs the existing read-only Firebase scope preflight and restarts verified same-account copies as one. Different accounts and other service entry points are excluded. The private environment backup remains in `backup-before-ps5`.

## PSN library expansion

The read-only `playstation-library-reader.mjs` reuses the snapshot's existing access token. It queries `getPurchasedGameList` separately for explicit `NONE` and `PS_PLUS` memberships, paginates up to 1,200 results with repeated-page protection, and deduplicates title/platform pairs. Owned means the digital non-Plus library returned by Sony; disc-only ownership is not inferred. Plus means claimed/account-linked entitlements, not the entire Extra/Premium catalogue.

`getUserDevices` queries installation details, selecting only the exact PS5-095 name/platform. Only title names, IDs, art, platform and installation sizes are retained. DUIDs, entitlement IDs and tokens are discarded. Where all installed sizes are returned, the panel shows their sum as **Installed titles**, explicitly excluding total capacity/free space. It never represents this sum as console used storage. Full capacity/free-space retrieval remains unestablished.

Libraries refresh hourly; installations every two minutes. A failed fetch preserves previously checked results with a stale label, and backs off for five minutes. Partial and unavailable results are distinct. Optional failures do not interrupt profile/presence/recent updates. No remote write, download, delete, power, or permissions are added.

Installation: stop the single running companion using Ctrl+C, then run the pinned `scripts/install-playstation-libraries.mjs` in that tab. It backs up and validates changes, injects one optional enrichment hook into the existing snapshot, verifies a complete local snapshot, then restarts the existing companion through the gaming repair. No second companion should be running.

Primary references: psn-api 2.18.1 npm implementation and Users API; sebastianwilczek/ha-ps5 API operation/model definitions (MIT notice in licenses/ha-ps5-MIT.txt). Console API behavior remains unverified on this account until the installer reports its results.
