# Command Center 2.0 — release candidate handoff

Date: 2026-12-10

Review entrypoint: https://broncos5523.github.io/left-right-/command-center-2-review.html?v=release-candidate-2

Review controls: command-center-2-controls-review.html

## Verification evidence
- [Consolidated mobile integration](https://github.com/Broncos5523/left-right-/actions/runs/48604733489): Chromium and WebKit passed.
- [Preset-readiness retest](https://github.com/Broncos5523/left-right-/actions/runs/48611472312): Chromium and WebKit passed with no write requests. Verified intro, navigation, score refresh, historical search, FX links, preset readiness and draft preservation.
- [Retest screenshots and browser-error evidence](https://github.com/Broncos5523/left-right-/actions/runs/48611472312/artifacts/16437220708).
- Approved portrait artwork hash is pinned in the test suite.
- Non-review entrypoints command-center-2-preview.html, command-center-2-controls.html, left.html and right.html were compared by Git blob SHA to 416de5df6e7905d9ca6304315eb5b61b40dd8e91 and match exactly.
- The review build is separate from production. Direct public Pages access could not be independently confirmed after the latest cache-version change; the preceding release inventory passed.

## Single consolidated on-site acceptance
1. Open the review link in Safari on the iPhone; check intro, dashboard and navigation.
2. Open a real matchup; inspect score, game detail, analytics, play data and search results. Confirm current feeds versus the television broadcast.
3. Open controls, confirm Firebase authentication and readbacks for all four board destinations. Check Xfinity box mappings without sending commands first.
4. At the user's chosen time, send a board to one selected display; visually confirm playback and that unselected displays stay unchanged. Repeat with game assignment and the other relevant destinations.
5. Capture a named layout, change a selected board, then restore the layout with confirmation. Confirm on-screen playback.
6. Review football and NHL FX settings and adjust Live Sync during suitable real events. Confirm celebrations, timing and return to the prior board. No sound is promised for visual-only effects.

## Release gates
Authenticated command acceptance and actual television playback are not established by mocked browser tests. Do not replace production URLs or claim physical operation is verified until acceptance is complete. Full historical coverage is not universal; see research/command-center-2-coverage.json. The 28-page board audit is out of scope. Unavailable cinematic footage is not substituted for the approved portrait intro. Retain existing receivers and transport settings.

## Rollback
Continue using existing production controller and receiver URLs if the review build has problems; no receiver reconfiguration is required solely to open the review candidate.
