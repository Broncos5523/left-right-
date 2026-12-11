# Historical statistical consistency quarantine

Blinded reconstruction exposed contradictory source observations in the existing NBA archive. In the deterministic 20-row November 1980 fixture cohort, eight player rows have incompatible `reb`, `oreb`, and `dreb` values. For example, the source row identified by game `27900228`, player `76771` reports total rebounds 2 and component rebounds 0 + 0.

A targeted check of the entire existing November 1980 source shard found:

| Measure | Count |
|---|---:|
| Inspected player rows | 3,155 |
| Complete rebound identities checked | 3,155 |
| Contradictory player rows | 1,423 |
| Disputed metric slots | 4,269 |
| Arithmetically consistent rebound identities | 1,732 |
| Corrected values | 0 |

The input SHA-256 is `fca25b0bbff3fb7ed04261ff1227604fdebd3bd59fef83073703d0c4d7c2cbaa`, matching the pinned source shard in the historical validation fixture. This is a bounded audit of one existing monthly shard, not a complete NBA or seven-sport archive audit. It does not increase acquired games or observations.

The importer `scripts/build-nba-gamebook.py` preserves absent/non-numeric inputs as null. Inspection did not identify a local missing-to-zero conversion. The observed contradictions may reflect upstream placeholder values or source errors; their precise origin remains unverified. Arithmetic alone cannot determine which field is wrong. No zero or other source value was changed.

`scripts/audit-historical-stat-consistency.py` checks complete exact identities before withholding any target value. It reports contradictions and explicit pending independent-verification gaps, preserving the original values and source identifiers. Sparse quarantine JSONL identifies affected metric groups. A clean identity shows internal consistency only; it does not independently authenticate the historical document or certify complete participation.

The auditor accepts canonical HSRE fixture records, JSONL records, and existing NBA gamebook shards. It processes input shards one at a time, streams quarantine results, hashes files in chunks and supports an explicit row limit. A limited run reports `truncated: true`. It never silently turns a bounded sample into an archive-wide denominator.

Reproduction with the existing raw monthly shard:

```sh
python scripts/audit-historical-stat-consistency.py \
  historical-data/nba-gamebook/seasons/1980/11.json \
  --format nba-gamebook \
  --source-path historical-data/nba-gamebook/seasons/1980/11.json \
  --output historical-data/nba-1980-rebound-consistency-audit.json \
  --quarantine historical-data/quarantine/nba-1980-11-rebound-conflicts.jsonl
```

The full deterministic historical fixture is audited separately in `historical-data/fixture-stat-consistency-audit.json`. Its 124 observed rows contain 184 complete identities, with eight conflicting rows and 24 disputed metric slots. These fixture counts are source observations inspected, not newly verified observations or acquired games.

The NBA derived leaderboard builder now excludes all three disputed rebound fields from each contradictory player row. It preserves unrelated metrics, source participation counts and original raw rows. Per-metric observed-game counts omit the quarantined slots, and new generated metric outputs expose their exclusion counts. This protects future leaderboard generation from these detected contradictions. Previously generated NBA career/season/franchise artifacts remain stale until rebuilt and reviewed; this code change alone does not repair or deploy existing production statistics.

For blinded validation, retain the unconditional attempted-recovery result as an error-detection benchmark. A separate cohort with source-conflicted rows quarantined can measure recovery among internally consistent source observations. Report its selection rule and exclusion counts; its accuracy is conditional on this reviewed input cohort and cannot replace unconditional results or establish independent historical accuracy.

Tests cover the actual pinned 1980 conflicts, unchanged raw values, legitimate zeros, incomplete counts, negative counts, exact source identity, streamed limits and downstream aggregate exclusion. No full historical rebuild or user-side review is required to execute these tests.

The subsequent historical-branch rebuild at commit `95e48e3637c8ed798f7ffb9c9d712d952dd72326` completed successfully: 71,638 source games and 1,440,058 player rows, preserving the known scoring checks. This produces fresh confidence-bounded artifacts. It does not replace production statistics or resolve the historical source contradictions.
