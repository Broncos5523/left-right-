# NBA arena wings v1

An opt-in NBA presentation using the 30 supplied portrait venue photos. Five player rows fill the screen under the existing score header. Score and logo placement mirror toward/outside the center TV. Existing PTS/REB/AST, personal-foul labels, rally banners, player selection, shot flashes, and substitution/foul-out takeovers remain in use.

## Review and activation

Open `nba-arena-wing-review.html` for the actual renderer with a matchup picker. The default is a recorded Heat–Celtics Christmas game. Explicit labels distinguish final/pregame data from live data. The review never sends screen assignments.

On an NBA receiver, `nbaWingArt=arena-v1` enables this presentation. It can coexist with `wingArt=stadium-v1` for NFL on the same left/right receiver URL. `wingArt=arena-v1` also works for an NBA-only receiver. Removing the NBA setting restores the previous presentation. The direct renderer uses `wingArt=arena-v1`; `arenaPreview=1` permits a labeled recorded-game design review. Normal pre/postgame presentation remains unchanged.

Only NBA is enabled. WNBA and college basketball do not receive NBA venue art. Top-left, top-right, and 32-inch boards are unchanged.

## Source and behavior

All 30 arena images are unchanged source bytes, with original dimensions and SHA-256 in `nba-wing-arenas-manifest.json`. Each team loads its own local asset once. Failed art loads retain the original presentation.

The existing five-player selection is retained: exactly five active flags when supplied, otherwise existing current-game participant fallback. The visible secondary label says GAME PARTICIPANTS when a confirmed active five is absent, and HALFTIME at the break. No inferred court positions or shot trails were added.

Current-period team fouls come only from `competitor.fouls.teamFoulsCurrent`; timeouts come from `competitor.timeoutsRemaining`; bonus comes from the reported bonus state. These fields were verified in the live NBA summary for event 401910203. Missing values stay hidden; game-total fouls are never substituted for quarter fouls. NBA bonus is labeled BONUS, without a college-style DOUBLE BONUS label.

The opt-in renderer keeps each portrait DOM element while player ID and source URL remain unchanged. Actual substitutions replace the affected player image. Existing data polling, broadcast delay, scoring, and takeover logic are preserved.

## Validation

Chromium tests with recorded real ESPN summaries verified identical player/stat rows against the prior renderer; all five headshots and logo loaded using unchanged CDN bytes through a second network route. Stable portraits and one venue request were confirmed across polling, followed by a controlled substitution using a real bench participant. Full-height layout fit at 390×693, 720×1280, and 1080×1920. The native substitution overlay remained visible above the design. Labeled final-data preview, phase fallback, and phone matchup switching passed. Physical TV appearance still needs review.
