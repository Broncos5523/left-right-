# NFL + NBA board redesign — staged review release
Base repository: 01a143a34518c4f3d5954fc0ed24e6a97480c24f. NFL and NBA only; no other league, existing live TV address, scene, Harmony/remote configuration, or controller assignment changed by this review commit.

## Source and coverage
- NFL: 32 original team field mappings with 21 calibrated 5-yard anchors each (672 total), one alternate Colts image. All retain original proportions. The calibrated overlay is explicitly a team-side schematic, not physical tracking; lines are withheld when reported situation is missing. Approved existing R3 halftime and field logic retained, no drive trails.
- NBA: 30 original user-supplied overhead court images, no live shot/position markers. Oversized latest/last-play layout, NFL-family halftime with reported comparison + rotating leaders, dynamic pregame and final phase candidates. Existing in-game wing and analytics renderer paths remain the direct live fallback.
- Top-left: copy of existing venue selection, no cropping, all 62 current team catalog mappings verified including same-building Houston aliases (legacy artwork may depict old branding). This is approved legacy illustrative venue artwork, not a new photo claim. Actual final home/away winner and records rendered dynamically. Full-screen final design is staged.
- Existing approved portrait background assets are already in the main repo: 32 NFL, 30 NBA.

## Review entry points
`nfl-nba-review-index.html` is a standalone review launcher; it does not control TVs or write Firebase. Read-only actual event pages and explicit recorded/scheduled fixtures are separate.
- `stadium-nfl-nba-phase-review.html?league=NBA&eventId=401909098` or `?fixture=nba-final`.
- `nfl-field-art-review.html?league=NFL&eventId=401873142&screen=tv` (in-game reported situation).
- `nfl-phase-review.html?league=NFL&eventId=401873142&phase=post&view=top-right`; other views are left-wing, right-wing, 32-inch.
- `nba-review/index.html?screen=top-right&league=NBA&event=401909098&tv=1` direct isolated review wrapper. For production integration use the parent-owned controller route, not this nested wrapper.
- The four `*-nfl-nba-integration-review.html` copies contain the existing receiver assignment handlers and an opt-in `boardRelease=nfl-nba-v1` flag. They keep the old default, use direct child URLs, and cancel asynchronous phase selection when the assignment changes. They are not activated by the current controller. The exact active local gateway must be verified before applying those paths.

## Validation performed
- NFL field model: all 32 teams/672 mapped anchors, alternate, two directions, missing state, phase clearing; Chromium verified retained SVG art and no false lines. Final and pregame sample tests, four views each, no pane overflow.
- NBA: 8 model checks, 7 browser scenarios; all 30 unique original court files verified, including alias mapping; recorded final, live-like controlled fixture, half and no stale pregame totals.
- Top-left model: 15 checks; 62 team venue mappings, shared stadium and aliases; 4 real pre/final browser samples, 1920×1080 and phone, no crop or score overflow.
- Receiver route model plus 12 mocked parent-entrypoint browser scenarios: safe direct live fallback, phase transition, disabled release flag, unrelated sport untouched, correctly swapped wing assignments, current upper routes. Actual swapped NFL/NBA phase child rendering verified reported team ID plus mirrored side.
- All artwork bytes are preserved in this review commit. Remote CI and physical TV/host service verification are separate.

## Release gates / rollback
Do not replace the active receiver files from this branch until the consolidated physical receiver/gateway compatibility and existing room FX regression suites pass. NFL pre/post candidate has not been compared pixel-for-pixel against the locked approved design; production integration of advanced pregame analytics PR #13 is separate. Existing locally pinned upper gateway must be inspected for allowlists, asset paths, summaries, current service launcher and the R3 field restore. Do not introduce nested live V5 iframe (Game Day FX identification relies on the direct URL). Ensure no new Firebase assignment/control paths. Rollback: omit the review flag, keep the original receivers and previous gateway revision. No production checkout, TV assignment or local gateway files modified.

## Production-path candidate (not deployed)
The existing four hosted receiver names are included in the candidate only, using default-on NFL/NBA routing with `boardRelease=legacy` for immediate receiver-level fallback. Review aliases remain opt-in. Existing live 32-inch routes, controller assignments and non-NFL/NBA routes are retained. Expanded tests exercise the original TV addresses plus explicit legacy opt-out. The exact local gateway must be confirmed before merge/activation; the same local follow URL is pinned to a separate revision and cannot be remotely verified. No main or gateway change has been made.

## Local 8794 gateway candidate
The currently approved fallback is pinned separately to R3 (97626913...). Keep that revision unchanged: the new NFL/NBA assets use a separate immutable release root, persisted in an individual config file. `scripts/gateway-nfl-nba-patcher.cjs` uses narrow structural assertions on the actual existing LAN gateway, preserves its read-only method/host restrictions, local FX and direct child, and adds an exact 77-file allowlist, bounded binary cache, same-origin NBA summary and schedule. Missing release pointer or unsupported local source leaves existing behavior/installer unchanged. `scripts/install-nfl-nba-local-gateway.cjs` defaults to read-only validation and refuses unexpected process or managed launcher. Apply mode backs up the current source, preserves original pinned fallback and env, validates live assignment and two actual image responses, and attempts rollback on failed health check. Test fixture is the previously committed consolidated gateway source from `bec3164d715a41026c8ef2bba61eee358da92e65`; four mock suites passed locally, not a proof of exact currently installed local source. Local host not reachable from connected cloud computer. Activation and physical receiver check remain pending.
