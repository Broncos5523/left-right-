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
