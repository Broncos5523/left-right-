# Historical source acquisition register — 2026-12-10

The target is every surviving game-level individual and team box score, not merely game outcomes. No unreviewed data source may be promoted to an approved redistributable archive. The game spine, observed individual lines, complete source box-score flags, and metric-level completeness are distinct.

| Source | Evidence / next step | Rights / access |
|---|---|---|
| Retrosheet National Association 1871, 1872, 1874 | https://www.retrosheet.org/game.htm ; direct 1871 ZIP returned only team metadata in CI. Official Chadwick mirror pinned to 118094bb3fc2ca292c25fccf54e7541762887bf6 provides 127, 178, 232 distinct game IDs respectively (537 total), with 9,710 batting, 1,160 pitching and 10,298 fielding source records inspected. Exact-ID reconciliation and normalization pending; no claim of complete player coverage. https://github.com/chadwickbureau/retrosheet/tree/118094bb3fc2ca292c25fccf54e7541762887bf6 | Retrosheet attribution required. |
| Retrosheet 1897–2025 | https://www.retrosheet.org/downloads/csvdownloads.html ; existing annual importer. | Attribution required. |
| Retrosheet Negro Leagues | https://www.retrosheet.org/downloads/negroleagues.zip ; 8,215 games, 7,536 with batting and pitching rows, 4,652 with source box flag in published manifest. | Attribution required; estimates and official eligibility separate. |
| PFRA Gamebooks Committee | https://www.profootballresearchers.com/gamebooks-committee.html ; organization reports historical inventory of 12,134 of 12,847 NFL/AFL regular/postseason games since 1960. This is a reported inventory snapshot, not independently verified current coverage. | Request written access and permission to extract structured factual statistics; no member-only scraping. |
| Kendall Gillies NFL game logs | https://github.com/kendallgillies/NFL-Statistics-Scrape ; https://www.kaggle.com/datasets/kendallgillies/nflstatistics ; original code scrapes NFL.com game logs by player. | Dataset year range not independently inspected; upstream terms unresolved; no publish. |
| Zack Thoutt NFL player game logs | https://github.com/zackthoutt/nfl-player-stats ; https://www.kaggle.com/zynicide/nfl-football-player-stats/data ; historical PFR-derived data. | Uploader CC0 label does not resolve upstream restrictions; do not import without rights review. |
| Historical NFL PFR participation | https://faq.sports-reference.com/portal/en/kb/articles/new-participation-data ; includes APFA, NFL, AAFC and AFL participation back to 1920. | No automated collection without permission. |
| Official NBA/WNBA historical API | Historical season player/team log query proposed; actual rows and use terms unverified. | No bulk harvesting pending rights and sample validation. |
| NHL historical REST API | Historical game-level query proposed; early seasons and field completeness unverified. | No bulk harvesting pending rights and sample validation. |
| NCAA university archives | Source-by-source research and permission; prioritize digitized historical game box scores over season totals. | Document-specific rights; no generic scraper. |

## PFRA outreach draft (not sent)
Subject: Historical NFL/AFL/AAFC gamebooks — research and data-use inquiry

Hello PFRA Gamebooks Committee,

I am building Man Cave Sports Book, a personal sports-history and statistics project. Our goal is to preserve access to surviving game-by-game player and team statistics, identify gaps explicitly, and compute historical records without inventing missing values.

Your gamebook collection seems particularly relevant to the pre-1999 NFL, AFL and AAFC. Could you let me know what historical years and games are available, whether any machine-readable index or structured statistical exports exist, and whether permission is available to transcribe factual box-score statistics for display in a personal web-based encyclopedia? We would credit PFRA and the original source and honor restrictions, and would not republish scans or private documents without permission.

We are prioritizing free access. If a membership or data agreement is required, please let us know before any work proceeds.

Thank you for your time and for preserving football history.

## Validation requirements
For each accepted source record source URL, release/hash, exact game ID, league, game phase, evidence for identity, coverage flags, stat availability, and applicable attribution. Never treat a best estimate as independently official; never sum estimates with bounds. No fuzzy match is automatically accepted. No payments or account changes without explicit approval.
