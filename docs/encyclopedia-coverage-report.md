# Sports Encyclopedia coverage audit

Reported primary game records: **514,318**. This is a sum of seven catalog manifest claims, not a deduplicated all-source universe or an independently recounted set of final games.

The historical-game universe is not yet established. Overall completeness, confidence-classified observation totals across all seven leagues and complete box-score counts remain unknown. No supplemental records have been added to the primary count.

| League | Game records | Years | Games with player rows (reported known sum) | Games with team rows (reported known sum) | Complete boxes |
|---|---:|---|---:|---:|---|
| NFL | 18,234 | 1920–2025 | 7,273 | Unknown | Unknown |
| NBA | 71,638 | 1947–2027 | 69,721 | Unknown | Unknown |
| NHL | 22,377 | 2010–2027 | 22,377 | Unknown | Unknown |
| MLB | 233,634 | 1871–2025 | Unknown | Unknown | Unknown |
| WNBA | 6,074 | 1998–2026 | 5,910 | 5,651 | Unknown |
| NCAAF | 18,579 | 2004–2025 | 18,348 | Unknown | Unknown |
| NCAAB | 143,782 | 2002–2027 | 126,328 | 127,525 | Unknown |

These row-presence counts apply only to listed seasons and fields. They do not certify every participant or every statistic, and they do not imply team boxes can be reconstructed by summing player rows.

## Separate and overlapping archives

| Dataset | Game records | Games with player rows | Added to primary total |
|---|---:|---:|---|
| mlb-individual-gamebook | 226,221 | 225,533 | No |
| supplemental-negroLeagues | 8,215 | 7,536 | No |

The documentary release is persisted under `historical-data/documentary-release/manifest.json` with 175 compressed members and a read-only data adapter. The release manifest and both compressed source manifests were hashed and reconciled. Production integration and official-record eligibility remain disabled; the coverage audit does not recount the remaining compressed members.

## Inspected documentary acquisitions

- National Association: 537 gamebooks with 21,168 batting, pitching and fielding source records; 0 run-total conflict records. Complete starting-lineup sets: 534; without complete sets: 3. Full box-score completeness remains unknown.
- Historical transactions (1873–2022): 101,594 source rows, 87,245 distinct deal groups and 16,665 source player IDs; 3,648 unresolved-name rows, 1 invalid date and 1 exact duplicate row. Transactions contribute no game coverage.

These source manifests were inspected and hashed. Persisted documentary records remain separate from primary result totals, official statistics and production profiles.

## Inspected observation database build

`historical-data/observation-import-report.json` reports 537 National Association games, 220 source players, 17 source teams and 45 metrics. Its source confidence classifications contain 222,423 verified-source observations and 38,749 unavailable observations. Selected game observations: 211,178 player and 4,240 team observations. AI estimates: 0.

These are scoped build-report counts, not a seven-league recount or official historical totals. Metadata fields remain separate from statistical observations. Reported database integrity: passed; foreign-key check: passed. Official counting enabled: false; production integrated: false. Source verification does not establish official-record eligibility.

## Integration and remaining work

The audit reads small manifests and records their hashes. It does not recount archive shards. Workflow artifacts, committed JSON archives, database ingestion and production use are separate acceptance gates.

1. Establish independently documented expected-game indexes by league, season and phase; retain unknown denominators for incomplete eras.
2. Reconcile exact game and player IDs across archives before counting unions. Preserve doubleheaders, historical league membership and official eligibility.
3. Audit complete participant sets and metric availability per game; report complete boxes separately from any-row presence.
4. Apply observation confidence and reconstruction review gates at database ingestion. Estimate counts and verified counts remain separate.
5. Verify controller/database consumption and production deployment independently of workflow success.

Reproduce with `python3 scripts/audit-encyclopedia-coverage.py`. The persisted documentary release and observation import report are detected automatically using repository-relative paths. For acquisitions not yet packaged, supply `--staged-manifest national-association-normalized/manifest.json --staged-manifest retrosheet-transactions/manifest.json` (these two locations are also auto-detected at repository root). Counts are reported only when actual evidence is available. Use `--previous previous-audit.json` to report incremental input/count changes. All dates/years retain their source season convention.
