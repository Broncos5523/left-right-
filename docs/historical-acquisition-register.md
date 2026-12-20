# Historical source acquisition register — 2026-12-10

The target is every surviving game-level individual and team box score, not merely game outcomes. No unreviewed data source may be promoted to an approved redistributable archive. The game spine, observed individual lines, complete source box-score flags, and metric-level completeness are distinct.

| Source | Evidence / next step | Rights / access |
|---|---|---|
| Retrosheet National Association 1871, 1872, 1874 | https://www.retrosheet.org/game.htm ; direct 1871 ZIP returned only team metadata in CI. Official Chadwick mirror pinned to 118094bb3fc2ca292c25fccf54e7541762887bf6 provides 127, 178, 232 distinct game IDs respectively (537 total), with 9,710 batting, 1,160 pitching and 10,298 fielding source records normalized. All 537 IDs, source teams and dates match the result spine; player-run totals and both inning-score lines reconcile every game. Documentary extraction preserves 9,663 starting-lineup rows (534 complete starting lineups; three partial), 1,074 inning-score rows, 537 official-role observations, and 1,074 partial team-summary rows. Exact source line locations and raw-file SHA256s retained; no claim of complete player/stat coverage. https://github.com/chadwickbureau/retrosheet/tree/118094bb3fc2ca292c25fccf54e7541762887bf6 | Retrosheet attribution required. Source reuse notice reviewed at https://www.retrosheet.org/notice.txt ; free reuse allowed with prominent credit. |
| Retrosheet National Association 1873 and 1875 | https://www.retrosheet.org/ explicitly lists NA box-score seasons 1871, 1872, 1874 only. Pinned mirror requests for 1873.EBN and 1875.EBN returned HTTP 404 in this acquisition. These seasons remain open gaps; no box scores or zeros manufactured. | No access barrier bypassed; documentary research or future upstream release needed. |
| Retrosheet historical transactions 1873–2022 | https://www.retrosheet.org/transactions/tranDB.zip ; acquired 101,594 source rows representing 87,245 transaction groups, covering 16,665 stable Retrosheet player IDs. Archive SHA256 c5cd539f89991afa9a74fdc67b0f71e29413383792404013a2c69fdd450fd932. Year shards and original 16-column values preserved; source IDs group multi-player deals and are not unique row keys. One exact duplicate row and one invalid source date (19270010 at tran.txt line 90942) retained and flagged. 3,648 player-name rows remain unresolved; 1,513 rows have no player. This is not game or box-score coverage and is not a current transaction feed. | Retrosheet reuse notice applies with prominent attribution. Official landing page says the database is no longer maintained: https://www.retrosheet.org/transactions/index.html ; record definitions https://www.retrosheet.org/transactions/readme.txt . Source labels are not automatically accepted as franchise identities. |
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

## Reproducible local acquisition and uncertainty audit

`scripts/acquire-national-association-boxscores.py` accepts `--raw-cache`, `--output`, and `--spine`; importing it has no network or filesystem side effects. `scripts/normalize-national-association-boxscores.py` accepts `--input` and `--output`. Source team summaries currently parse documented `tline` fields only; extended `btline` and `dtline` records remain raw until their layouts are independently documented. A double-play participant list is not labeled play-by-play. An absent official and a missing lineup slot remain absent.

`scripts/acquire-retrosheet-transactions.py --archive PATH --output PATH` reuses a downloaded archive without another network request. Incomplete transaction dates preserve month/year precision and approximate markers; before-season dates can refer to the preceding calendar year. Malformed dates remain review issues. Player names do not become guessed player identifiers. The source has 1,371 approximate primary-date markers, 1,822 month-precision dates and 3,364 before-season dates. Its latest year is determined from actual rows (2022), rather than trusting the landing page's older 2021 upload label.

The nine focused tests in `tests/test_historical_acquisition.py` cover these failure modes and source-evidence locations. Passing these extraction tests does not certify historical truth or complete coverage. Generated staging data, approved canonical observations, and production encyclopedia integration remain separate states.
