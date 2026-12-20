# Man Cave Sports Book — Sports Encyclopedia
Approved navigation baseline, 2026-12-10. Data-development branch only; do not modify the review or production controller, TV pairings, presets, artwork or boards before the consolidated implementation.

## Navigation
- Stats: seven league logos (NFL, NBA, NHL, MLB, WNBA, NCAA football, NCAA men's basketball).
- League: exactly two entry buttons, League Stats and Teams. League Stats: Record Book/All-Time Leaders, Championship History, Past Seasons. Place awards, honors, drafts, coaches/managers and search inside relevant sections rather than adding home-screen cards.
- Teams: division-grouped logos for professional leagues; conference logos before school logos for college. Team dashboard: Current Season, Past Seasons, Franchise Leaders, Player Directory, Franchise History.
- Past Seasons: era artwork with visible year ranges, then year buttons. NFL approved: Pre-Merger 1920–1969 (Early NFL 1920–1959; NFL & AFL 1960–1965; Road to the Merger 1966–1969), Steel & Stars 1970–1979, Montana 1980–1989, Dynasty Wars 1990–1999, Brady–Manning 2000–2017, Mahomes 2018–2023, Current 2024–present. Other era names not yet approved.
- League season: standings, game results, season leaders, playoffs, awards. Football game drill-down by week; other sports by month/date; team/opponent filtering and box scores. Back retains selection. Buttons, not dropdowns.
- Record Book: sport-specific category buttons; Team Leaders and Player Leaders; career/franchise, single season, single game, regular/postseason; Top 10/25/50/All where supported. Comparisons in both branches, with same/different seasons, career, career stage, head-to-head and totals/per-game; era adjustment only with validated methodology. Team logos, player headshots and era-correct identity. Universal search; awards, honors, retired numbers, Hall of Fame, coaches/managers, draft history and head-to-head results as contextual drill-downs.

## Data inventory (existing repository manifests, not certification)
| League | Existing coverage | Acquisition priority |
|---|---|---|
| NFL | Team results from 1920; player counting data 1999–2025; annual leaders and selected older careers; rosters and drafts separate | Pre-1999 player seasons, complete historical box scores, team/player postseason and defensive/special teams categories; reconcile relocated franchise IDs |
| NBA | Unified player archive 1947–2027 ending-year; modern replacement data; early gaps; known Wilt scoring discrepancy | Official career records reconciliation, defunct teams, early games/box scores, team records |
| NHL | Historical team identity from 1918; season leaders live API | Historical skater, goalie, team career and season records, game IDs and box scores |
| MLB | Lahman 1871–2025, 24,015 players, 202 source franchise identities; batting/pitching/fielding/postseason and rosters | Expand league leader indexes from existing shards; Retrosheet historical games and box scores |
| WNBA | Player archive 1997–2026; coverage varies | Official career and team season leaders, game logs, postseason, awards |
| NCAA football | Player archive 2004–2025; historical identity records back to 1869; incomplete career leaders | Historical results, official record book, older player careers, FBS scope and season definitions |
| NCAA men's basketball | Player archive 2003–2026; sparse early years | Official records, earlier seasons, school history, tournaments and player careers |

## Candidate source registry
- NFL: existing nflverse (CC BY 4.0 as recorded by repo); https://www.pro-football-reference.com/about/coverage.htm (coverage reference, redistribution permission unconfirmed).
- NBA: https://www.nba.com/stats/alltime-leaders (verification); existing SportsDataverse and CC0 box score source.
- NHL: https://records.nhl.com/records/skater-records and https://api.nhle.com/stats/rest/en/skater/summary (official endpoints; access/redistribution terms to verify before bulk import).
- MLB: https://sabr.org/lahman-database (existing CC BY-SA 3.0 archive); https://retrosheet.org/downloads/csvdownloads.html (game data; check attribution/terms and coverage).
- WNBA: existing https://github.com/sportsdataverse/wehoop-wnba-data and official WNBA stats (verify source coverage/terms).
- NCAA football: https://www.ncaa.org/championships/statistics-and-records/football/ and https://api.collegefootballdata.com/data-availability (API access/terms required); existing cfbfastR.
- NCAA basketball: https://www.ncaa.org/championships/statistics-and-records/mens-basketball/ and existing hoopR.

## Acceptance gates
Coverage by metric, entity and season; official vs derived, regular vs postseason, historical league and franchise IDs; no averages summed, no missing values treated as zero; rate stats require documented denominators/qualification; game and career totals independently cross-check against known official records; no complete/all-time label if underlying coverage incomplete; retain citations, source terms, and source-specific licenses. Preserve active production assets. No paid source purchases without approval. Data acquisition and UI deployment are distinct stages.

## Approved incremental encyclopedia display policy (2026-12-13)
- Launch goal: use existing archived data first, maximize usable coverage across all seven sports, and improve the encyclopedia incrementally rather than waiting for full historical completeness.
- The only per-statistic visual uncertainty indicator is a plain asterisk immediately after a displayed numeric value (example: `125*`). Do not add colored status badges or extra per-value labels.
- Display source-observed provisional or conflicting statistics when their source use is permitted, with the asterisk. Preserve all original observations, their provenance, and competing values; choose a display value using documented evidence, never an invented average or a source chosen merely to produce a preferred result. If no defensible selection exists, allow the source-specific values to be inspected instead of fabricating a consensus. A short shared footnote or accessible explanation may clarify the asterisk; no extra per-value label.
- Keep missing values blank or as an em dash, never zero. Do not present unsupported estimates as observed facts. Keep source/coverage scope accurate, including for career rankings with missing seasons.
- This is an exploratory display policy, not a change to official-record eligibility, source rights, confidence classifications, validation gates, or production acceptance. Provisional observations remain separate from certified record calculations. Keep the approved navigation, design, live boards and controller unchanged until the agreed implementation is tested.
- Before any new historical acquisition, audit and consolidate existing committed data and retained staging artifacts, identify exact gaps, and target those gaps only. Retain source evidence and existing records across corrections.
