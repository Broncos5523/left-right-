# Sports Encyclopedia historical development release

**Status: substantial development and acquisition completed; full encyclopedia and production acceptance remain incomplete.** The production gate is deliberately blocked by contradictory source observations and missing historical validation. No overall completeness percentage is claimed.

## Delivered and verified

- Exact integer reconstruction now supports simultaneous equations, signed statistics, integer divisibility, bounds, unique coordinates and conservative refusal of ambiguous or resource-limited problems. Provenance is retained. Every reconstructed output remains a review candidate.
- Seven ecosystem adapters preserve historical league IDs, statistical definitions, documented scoring rules and closed participation scopes. The metric registry contains **39 initial metrics**, not every obtainable statistic.
- An independent empirical inference layer uses reviewed comparable prior observations, with leakage checks and at least 20 samples. Its estimates remain separate from official statistics and the exact solver. Historical estimate accuracy has not been established.
- A confidence migration prevents estimates, unsupported observations and unreviewed reconstructions from entering selected record calculations. Phase, identity, source approval and definition checks apply. Recorded incomplete-coverage season/career totals remain distinct from official totals.
- **537 NA gamebooks** now retain **21,168 player source rows**, **9,663 lineup rows**, **1,074 inning-score lines**, **537 official-role observations** and explicit partial team statistics. There are 534 complete starting-lineup sets and three partial sets; full individual box-score completeness is not implied.
- **101,594 historical transaction rows**, representing 87,245 transaction groups and 16,665 source player IDs, are acquired for 1873–2022. One exact duplicate, one invalid source date and 3,648 unresolved-name rows remain visible. This is an unmaintained historical source, not a current transaction service.
- A source-hashed compressed archive and read-only browser adapter provide actual gamebook and player-transaction lookup. All **175 compressed members** pass compressed and original-byte hash checks. The archive occupies **2,797,233 compressed bytes**; documentary bytes and indexes total 30,188,229 bytes. These source records add **zero games** to the existing primary result catalog.
- A real SQLite build ingests **261,172 player/team metric observations**: 222,423 documented nonnull observations and 38,749 explicitly unavailable fields. Selected whole-game source observations total 211,178 player fields and 4,240 team fields. There are zero AI estimates in this build. NA official counting remains disabled.

## Validation and blockers

**152 Python regression tests pass**, including 100 small bounded integer systems checked against an exhaustive independent oracle. The browser data adapter integration test verifies real game lookup, a historical player transaction lookup, stable source row IDs, caching and corruption refusal. SQLite integrity and foreign-key checks pass; both SQL migrations were smoke-tested with DuckDB.

The raw historical blinded benchmark includes 124 source-observed records from 95 games, seven source shards and six ecosystems. It hides 552 fields across 368 trials. Of 348 recovered fields, 332 agree with source observations and 16 disagree: **95.4% source agreement**, **63.0% field recovery**. Contradictory NBA source rows account for every mismatch. No failing rows were removed to inflate these results. Agreement with an archived observation is not independent authentication of the original historical document.

A complete November 1980 NBA shard inspection finds **1,423 rebound contradictions among 3,155 player rows**, involving 4,269 metric slots. Raw values are preserved. New leaderboard builds omit disputed rebound groups while retaining unrelated statistics and source participation. Existing generated production NBA files have not been repaired or deployed by this change.

NFL lacks an eligible independent historical holdout in the selected source schema. WNBA inaugural-season recovery is unvalidated. All-seven-sport historical reconstruction acceptance therefore remains incomplete. The source-quality gate reports `source_integrity_blocked` and exits nonzero; consolidated development validation records that blocker explicitly and grants no production eligibility.

## Coverage and integration

The primary catalog still reports **514,318 game-result records** across seven ecosystems. Supplemental and individual archives overlap it and are never added automatically. Historical-game universes, fully complete box-score denominators and full identity/metric coverage remain unknown. The acquisition queue identifies 142 reported season/category row gaps; this is an operational queue, not an estimate of all missing historical games.

The documentary archive and data adapter are integrated into the historical development branch and its validation workflow. The approved controller's visual navigation, production URLs, TV pairings, live boards, artwork and assignments are unchanged. Controller consumption, production database hosting and deployment remain separate unfinished acceptance gates.

The workflow regenerates reports and a compressed confidence-gated database. Workflow success certifies that development checks executed; the summary explicitly states production deployment is blocked. Large redundant databases are artifacts rather than repository copies. Source data remain committed in the compact documentary release.

## Reproduce and inspect

```sh
python scripts/run-historical-encyclopedia-validation.py --build-database
python scripts/validate-historical-reconstruction.py
node scripts/test-encyclopedia-documentary.mjs
```

The standalone historical benchmark intentionally exits 1 while its source-integrity blocker exists. The consolidated development report retains the raw failure and prevents production promotion.

See [coverage report](encyclopedia-coverage-report.md), [raw validation report](historical-reconstruction-validation.md), [source consistency](historical-stat-consistency.md), [database safeguards](historical-observation-database.md), [documentary adapter](encyclopedia-documentary-integration.md), [acquisition register](historical-acquisition-register.md) and [inference limitations](historical-analytical-inference.md).

The goal remains every player, game, team, statistic, season and era. This release does not certify that the goal has been reached. Major pre-modern football, basketball, hockey and college gaps, cross-provider identity work, official record reconciliation, current-season refresh integration and production consumption remain outstanding.

Retrosheet attribution: The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at www.retrosheet.org. Upstream terms and source hashes are retained with the archive.
