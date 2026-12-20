# Gaming library expansion (branch review only)

Changes stay on `gaming-library-expansion`. No production site, Firebase rules, Xbox or PlayStation sign-in, TV routing, controller scenes, artwork, or local server configuration was changed. There is no new Gaming History screen.

## What is supported on this branch

| Feature | What this build reads | What it does not claim |
| --- | --- | --- |
| Xbox Installed | Existing companion inventory with exact Microsoft Store product matching; apps and add-ons stay excluded. | Unknown Store products are not games. |
| Xbox Owned | Account/browser-local physical titles, exact installed games manually marked owned, and hidden-title preferences. | Xbox Network activity and installation are not proof of a purchase or ownership. The connected adapter does not have the account's purchase inventory. |
| Xbox Game Pass | Existing public US console feed, refreshed Dec. 20, 2026: 625 games from 631 products, with six non-game products excluded and no unresolved Store IDs. Uses Store-reported Xbox One/Series compatibility and exact cross-gen edition IDs. | Inclusion in the catalog is not individual entitlement. |
| Xbox per-game progress | Optional achievement-history response via the existing signed-in XUID, isolated from the primary snapshot. Exact title ID; earned achievements, earned and potential Gamerscore where present. Last-play detail when the existing latest observation matches. | A bounded achievement-history response is not every game, playtime, total achievements, or story completion. HTTP failures leave independent fields unavailable. |
| Xbox storage | Existing valid console drive totals, with visible used/total/free amounts. | If Xbox does not return valid totals, storage is unavailable. Installed game sizes are not storage used. |
| PlayStation Installed | Existing exact named PS5 installed inventory; preserve installed-title byte reporting. | Not an inventory of a separate PS4 console. Actual capacity/used/free are separate from installed sizes. |
| PlayStation Owned | Existing explicit purchase membership plus account-provided PS4/PS5 play records marked presumed-owned and manual physical titles. Keep individual editions, group related display cards, support reversible exclusions. | Discs are not auto-detected as owned. Play history includes played games that may have been rented, borrowed, or included in Plus. |
| PlayStation playtime and trophies | Existing PSN client connection; bounded PS4/PS5 pagination, per-edition provider duration, exact trophy title lookup, gradual enrichment. | Provider limitations are shown as partial or unavailable; no story completion claims. Some games have no verified mapping or multiple trophy sets. |
| PlayStation Plus | Existing personal account claims; link to the official US finder for the current monthly, Game Catalog and Classics offerings. | Account claims are not the complete US tier catalog. No approved machine-readable public catalog source was found. Sony's website terms prohibit automated scraping and republishing. No counterfeit tier list. |

## Source notes

- [PlayStation US game finder](https://www.playstation.com/en-us/ps-plus/games/) and [website terms, section 10](https://www.playstation.com/en-us/legal/website-terms-of-use/).
- [PSN client played-game docs](https://psn-api.achievements.app/api-docs/users) and [per-title trophy lookup](https://psn-api.achievements.app/api-docs/user-trophies). The package is unofficial. Failure or missing capabilities do not change credentials or prevent the existing profile from rendering.
- [Sony PS5 storage guidance](https://www.playstation.com/en-us/support/hardware/ps5-manage-storage-space/).
- [Microsoft achievement title history](https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/uri/titlehistory/uri-titlehistoryusersxuidhistorytitlesgetv2). Bounded continuation paging with an account-scoped local cache; later page failures do not discard earlier results. No new token acquisition or service access granted.

## Consolidated Termius procedure (hold until release acceptance)

`scripts/install-gaming-library-expansion.mjs <40-character revision>` checks the existing companion paths, detects unexpected local Xbox code, and validates the snapshot hook, pinned downloads, checksums and JavaScript syntax without installing. Adding `--apply` is the one installation action, to be run from the usual companion Termius tab after the matching web release is approved. It backs up affected modules, checks the existing PlayStation snapshot with the same authentication, restores prior scripts if that check fails, and restarts only the verified Termux hardware-companion service. It does not start a standalone copy. If restart fails, it restores the prior files and checks the supervised service again. It does not edit Sony/Microsoft credentials, require a desktop, or deploy any web files. The branch-only UI and host changes are complementary: updating just the host does not publish the UI. Live account and server acceptance remain required before claiming integration.

## Checks

```sh
node --test tests/xbox*.test.mjs tests/hardware-xbox*.test.mjs tests/gaming*.test.mjs tests/playstation*.test.mjs
```

The fixture suite covers pagination past 100, capped or unavailable provider responses, exact trophy matching and legitimate zero values, grouped editions, private manual ownership exclusions, and isolated Xbox progress failures. Mobile Chromium also exercised the real Gaming module against simulated receipts at 390 and 320 px: Xbox stats and storage display, a grouped PS4/PS5 title, generation filtering, excluding and adding a physical title, and access to the official Plus link. No launch, wake, real account, LAN, or production traffic was used in the browser checks.

## Transport and installer checks

The installer ran in a disposable fake home for preflight, apply, mismatched local Xbox files, and rollback after an injected snapshot failure. The existing settings file remained byte-identical. Using the same PSN SDK version documented on the companion (2.18.1), a no-network integration test exercised the actual played-game and trophy request methods with mock responses. Xbox continuation and cache tests use synthetic account IDs and verify no tokens or cursors reach the display. To repeat the SDK check, pass the full path to the installed SDK's `dist/index.mjs` as `TEST_PSN_API_MODULE` when running the tests.

## PlayStation Plus catalog separation

The existing PlayStation Plus library now separates **My claims**, **Essential**, **Extra**, and **Premium** without adding a dashboard. With no approved data, each public tier says it is not loaded and links to the official US finder. An optional approved catalog JSON may be loaded locally through that screen; it is never uploaded, fetched from Sony, or treated as a personal entitlement. The input requires a US market, UTC date, source and license, a coverage statement for each tier, and no more than 2,500 records. An Essential offer needs the exact claim window, streaming-only games stay marked, and trial/demo/DLC rows are not full games. Stale snapshots are labeled; absent or expired listings do not claim the live service is empty.

The input format is schema version 1. Its envelope is `{version:1,market:"US",asOf:"<UTC timestamp>",source:{name,url,license,artworkAllowed},coverage:{Essential,Extra,Premium},games:[...]}`. A game row has `id`, `name`, `kind:"game"`, `tier`, `platforms`, and `access:"download"|"stream"|"download-and-stream"`. Optional fields are `conceptId`, `coverUrl`, `startsAt`, and `endsAt`; both timestamps are required for Essential. Coverage values are `complete`, `partial`, or `not-included`. Cover images are loaded only if the approved source includes permission. No live public PS Plus snapshot is bundled because a licensed, complete source was not verified.

The read-only Termius readiness mode downloads and verifies the pinned branch modules in a temporary directory, checks existing script compatibility, and prints only readiness flags and cached library counts. It does not start or stop the companion, execute the saved snapshot script, read authentication data, or call Xbox, PSN, Firebase, or TVs. It cannot certify provider access. A compatible PSN client and a recent cached snapshot are evidence that the host is ready for a separate live validation, not that new library fields have already worked on it.

Host preflight passed with Node 24, the running companion service, both PSN client methods, and a recent PlayStation snapshot. The saved snapshot reported 11 installed titles and no digital purchases or claimed Plus titles; the new history feed was not yet observed. The supervised restart and rollback were tested with a service fixture, not on the real server.
