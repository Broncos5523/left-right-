# Narrow NFL interception-bound validation

A separate, bounded historical experiment validates one NFL case: a player with positive official pass attempts and an equal number of completions must have zero interceptions thrown. It does not complete NFL historical validation or change the main benchmark's NBA source-integrity block.

```sh
python -m unittest discover -s tests -p 'test_historical_nfl_bounds.py' -v
python scripts/validate-historical-nfl-bounds.py --output historical-data/reconstruction/nfl-bounds-validation-report.json
```

The fixture preserves the first **32 source-ID-sorted 1999 NFL box-score paths**, fixed before inspecting player values, at repository commit `aca7d5b5ae5b6ecc2206dedd3a3c7154ac3d6858`. All 32 files retain their source path, Git blob, SHA-256, upstream link and attribution. This is reuse of existing archived observations, not a new game acquisition.

| Inspected scope | Count |
|---|---:|
| Source game files | 32 |
| Recorded statistical-participant rows | 2,095 |
| Positive-attempt rows retained in fixture | 88 |
| Zero-attempt rows excluded from eligibility | 2,007 |
| Positive-attempt rows with attempts = completions | 5 |
| Independently archived interception targets recovered | 5 |
| Targets matching archived values | 5 |
| Source contradictions found in the inspected passing fields | 0 |

All five qualifying rows remain in the benchmark. Eligibility reads attempts and completions only; it never selects by the hidden interception value.

| Game | Player | Source player ID | Attempts | Completions | Archived / recovered INT |
|---|---|---|---:|---:|---:|
| 1999_01_CIN_TEN | Scott Covington | 00-0003557 | 1 | 1 | 0 / 0 |
| 1999_01_MIN_ATL | Tony Graziani | 00-0006299 | 1 | 1 | 0 / 0 |
| 1999_01_PIT_CLE | Pete Gonzalez | 00-0006100 | 1 | 1 | 0 / 0 |
| 1999_01_PIT_CLE | Mike Tomczak | 00-0016538 | 8 | 8 | 0 / 0 |
| 1999_02_ARI_MIA | Michael Pittman | 00-0013013 | 1 | 1 | 0 / 0 |

## Mathematical basis

The NFL's [public GSIS statistical definitions](https://www.nflgsis.com/gsis/documentation/Partners/StatIDs_files/sheet001.html), stat IDs 14, 15 and 19, distinguish incomplete, completed and intercepted pass attempts. Its [Guide for Statisticians](https://www.nflgsis.com/gsis/documentation/stadiumguides/guide_for_statisticians.pdf#page=13), page 13, establishes the corresponding attempt accounting. The [nflfastR source-variable documentation](https://nflfastr.com/articles/stats_variables.html) connects the archived variable names to NFL-defined attempts and interceptions thrown. The guide is referenced for factual definitions; its text and document are not reproduced in the repository.

Completed and intercepted attempts are disjoint outcomes, so:

`0 <= interceptions <= attempts - completions`

The solver encodes `attempts - completions = interceptions + auxiliary`, with both unknowns nonnegative. When recorded attempts equal completions, their difference is zero and both unknowns are uniquely zero. The auxiliary is a mathematical residual. It is never imported, exported, or counted as an observed historical incompletions statistic.

The archived interception value remains only in the evaluator. The solver receives null for that target and for the auxiliary; attempts and completions are separately recorded source values. Sixteen regression tests cover this separation, target-independent selection, retained contradictory targets, missing target truth, zero-attempt exclusion, estimated inputs, identity and definition mismatches, source-bound enforcement, auxiliary export restrictions and limited acceptance wording.

## Limits

Five matches establish correct zero-bound recovery within this prespecified qualifying subset. They do not establish general NFL recovery accuracy: only 5 of the 88 inspected positive-attempt rows qualify, and the experiment tests neither nonzero interception recovery nor missing attempts or completions. The source-defined player statistics are limited to NFL 1999; the method is not automatically applied to AFL, AAFC or other eras.

The original historical documents have not been independently authenticated here. Source matches are not official-record certification. All candidates retain review restrictions and no production observation is added. The standalone report records overall NFL recovery rate as null and all-seven-sport historical validation as incomplete. The original raw benchmark, its 16 NBA mismatches and its closed production gate remain unchanged.
