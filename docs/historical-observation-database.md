# Historical observation database and confidence gates

The additive `database/historical-reconstruction.sql` migration runs after
`database/historical-boxscores.sql`. It preserves raw observations and replaces
selected-statistic views with fail-closed confidence and provenance gates. Legacy
observations require an explicit assessment before re-entering selected totals.
This is an intentional integration requirement, not a claim that previously
imported observations have already been reviewed.

Selected direct observations require an approved source, matching game/team/player
identity, known phase, confirmed participation for players, a compatible metric
definition and era, original direct evidence, and a recorded approval. Selected
reconstructions also require an exact solver result, passing strict validation,
input/output/validation-report hashes, proof locator, retained evidence, and an
explicit review. Setting a `derived` value alone never qualifies it. Bounds,
unknowns, pending verification, conflicts and AI estimates are excluded. Every
attached evidence source must be approved; a direct document must match the
observation's raw source record.

AI estimates have an independent `statistical_estimates` table. Neither selected
views nor recorded/official total views query it. The separate analytical
inference module may generate evidence-based estimates for that layer; no estimate
is promoted by the importer.

`player_season_counting_totals` and `team_season_counting_totals` require final,
official-counting regular or postseason games. The recorded-sample season/career
views retain the official-counting flag and group by league, phase and definition.
They support incomplete archives without claiming complete seasons or careers.
Definitions are never silently mixed; percentages and rates are never summed.
Observed-game counts are coverage numerators, not known-universe denominators.
Franchise continuity is not inferred from source team IDs.

## First actual import

`historical-data/observation-import-report.json` records a real import of the
reconciled Retrosheet National Association 1871, 1872 and 1874 source rows. It is
an acquisition/development artifact, not a production deployment.

| Measure | Actual imported count |
|---|---:|
| Games | 537 |
| Source-ID players | 220 |
| Source-ID teams | 17 |
| Player source rows | 21,168 |
| Explicit team source rows | 1,074 |
| Player metric observations | 256,876 |
| Non-null player observations | 218,183 |
| Unavailable player observations | 38,693 |
| Team metric observations | 4,296 |
| Non-null team observations | 4,240 |
| Unavailable team observations | 56 |
| Selected whole-game player observations | 211,178 |
| Selected whole-game team observations | 4,240 |
| Estimated observations | 0 |

Forty-one thousand one hundred seventy-six lineup/position/sequence metadata
fields are kept in original source rows and excluded from counting statistics.
Repeated player-category source rows remain separate stints unless aggregation
can be proved; 7,005 non-null player values therefore remain outside whole-game
selection. NA games remain in their own league and default to
`official_counting=false`. Recorded-sample totals are available, but those values
do not enter official-major-league records.

Each original normalized player/team source row is stored once with its exact
upstream line locator, original source SHA256, row hash, and original record.
Per-statistic evidence references that row and retains its scalar field/value.
Original EBN evidence and normalized monthly gamebooks remain in the acquisition
artifacts. The generated SQLite database has 22,242 such source rows, 8,762
recorded player season-metric totals and 5,164 recorded career-metric totals.
Foreign-key and SQLite integrity checks pass. The local database is 347,930,624
bytes; its ZIP is 38,318,755 bytes. Binary databases are workflow artifacts and
are not committed into the repository.

## Reproduction

```sh
python scripts/test-historical-reconstruction-schema.py
python scripts/test-historical-observation-import.py
python scripts/import-historical-observations.py \
  --input national-association-normalized \
  --output historical-na.sqlite \
  --report historical-na-import-report.json \
  --reviewer Codex \
  --source-review-evidence https://www.retrosheet.org/notice.txt
```

Omit the reviewer/source-review options for unreviewed staging: raw values and
classifications are preserved but selected values remain empty. The adapter
requires matching original file hashes, source game IDs and source line locators
before source values can be promoted. A reviewed source decision does not claim
that every historical fact is independently corroborated. The
`retrosheet-source-review-v1` assessment reference means direct source parsing,
exact namespaced identity, original evidence retention and reconciliation,
with the source-use evidence stored in `sources.upstream_terms` and in the import
report. Automated parsing approval is distinct from human review of a
mathematically reconstructed candidate; this importer creates no such candidates.

`--official-competition` is a separate explicit option after competition
classification review. It is not used in the documented import. It would enable
NA-only counting views, not reclassify NA as an official MLB major league.

Ten synthetic schema regression tests and six synthetic importer tests cover
positive and negative cases. Both schema files were also loaded into DuckDB
1.4.4 and verified with signed values, evidenced zeros and confidence selection.
PostgreSQL execution has not been performed. Actual historical reconstruction
validation is reported separately; these schema tests do not count as historical
recovery accuracy tests.
