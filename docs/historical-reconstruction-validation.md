# Historical reconstruction validation

The exact solver passes 37 regression and harness tests, including 100 small signed integer systems compared with an exhaustive integer oracle. Historical source validation is **blocked by source integrity**, and is not complete across all seven sports. No reconstructed observation has been promoted to official records by this work.

## Reproduce

```sh
python -m unittest discover -s tests -p 'test_historical_reconstruction.py' -v
python scripts/validate-historical-reconstruction.py --output historical-data/reconstruction/validation-report.json
```

The second command deliberately exits 1 while the pinned historical source sample has mismatches. Its report distinguishes `source_integrity_blocked` from an unexplained `failed_incorrect_recovery`. A workflow must preserve the report and the failed promotion gate; it must not silently turn a raw mismatch into a passing historical-validation claim.

The fixture is `tests/fixtures/historical-reconstruction-source-sample.json`. It contains 124 source-observed player-game rows from 95 distinct games, selected from seven bounded archive shards pinned to repository commit `aca7d5b5ae5b6ecc2206dedd3a3c7154ac3d6858`. Each shard retains its repository path, Git blob, SHA-256, upstream link and attribution. Selection uses SHA-256 identifier order and integer-field availability, with at most 20 rows per shard. It does not select records by whether their equations pass.

These are existing archived observations, not newly acquired games, independently certified official statistics, or a random sample of every historical era. League season labels retain their source convention: the 1947 BAA sample contains games played in 1946, and 2010 NHL sample games were played in 2009.

## Raw historical benchmark

| Ecosystem | Season labels | Player-game rows | Trials | Hidden fields | Recovered fields | Source matches | Mismatches |
|---|---|---:|---:|---:|---:|---:|---:|
| NFL | Not validated | 0 | 0 | 0 | 0 | 0 | 0 |
| NBA / BAA | 1947, 1980 | 40 | 120 | 180 | 102 | 86 | 16 |
| NHL | 2010 | 20 | 40 | 60 | 52 | 52 | 0 |
| MLB | 1897 | 20 | 40 | 60 | 20 | 20 | 0 |
| WNBA | 2005 | 20 | 80 | 120 | 84 | 84 | 0 |
| NCAA football | 2004 | 4 | 8 | 12 | 4 | 4 | 0 |
| NCAA men's basketball | 2015 | 20 | 80 | 120 | 86 | 86 | 0 |
| Total | Bounded sample | 124 | 368 | 552 | 348 | 332 | 16 |

Raw source-agreement precision is **332 / 348 = 95.4023%** among returned fields. Raw recovery rate is **348 / 552 = 63.0435%**. Unresolved simultaneous unknowns are not counted as wrong estimates. Neither number measures historical completeness, estimate accuracy, or independent historical truth.

Eight identifier-selected NBA 1980 rows contain mutually inconsistent rebound observations: recorded offensive rebounds and defensive rebounds are both zero while recorded total rebounds is positive. Hiding one contradictory component produces 16 source mismatches across single and simultaneous masks. For example, game `27900228`, player `76771`, team `1610612759`, records 2 total rebounds and zero offensive and defensive rebounds. The source sample cannot establish which field is wrong. Upstream placeholders are a possible explanation, not an established fact.

The source-integrity section lists these eight scopes. All selected rows remain in the raw blind denominator. An all-observed consistency diagnostic is reported separately and does not remove inconvenient rows or redefine the benchmark. Identifying and quarantining source conflicts is necessary before production reconstruction. A cleaned cohort may later be evaluated separately, with its selection and exclusions reported; it must not replace these raw results.

## Leakage controls and statistical meaning

The evaluator keeps withheld originals outside the solver input. It rebuilds adapter records with target values set to null, and passes only variables, equations, source locators and explicit scope/rule assertions. It never computes a supposed independent total by adding the hidden original to known values. The harness regression test intercepts the solver call and checks the target is absent.

Masks are determined by available category rather than target values or predicted outcomes. They include one missing field, two unknowns within one scoring identity, and two missing fields in separate identities. Exact results must retain `reviewRequired: true` and `eligibleForOfficialRecords: false`.

The benchmark measures arithmetic under explicit fixture definitions. Source values are provisionally trusted as test inputs so contradictions can be exposed; fixture use does not approve them for production. A matched result alone does not authenticate a newspaper, prove participant completeness, establish original-source independence, or certify historical rule metadata. Rule assumptions are recorded per scope, including BAA games without a three-point category, rather than inferred by production code from an ecosystem name or year.

Synthetic solver tests cover inconsistent evidence, parity-impossible integer systems, exact rationals, large integers, signed values, lower and upper bounds, nonnegative zero-sum uniqueness, partial coordinate recovery, enumeration exhaustion, estimates leaking through bounds, unreviewed reconstructed inputs, incomplete participation, roster closure, and review gates. Synthetic fixtures are not counted as historical source coverage.

Statistical-estimate validation belongs to the separate analytical layer. This exact benchmark records estimate accuracy as null.

## Remaining validation gaps

- NFL: the sampled stored player schema has no independently recorded additive total suitable for the selected holdouts. It does not store incompletions, and its statistical participants do not prove complete team scoring or receiving participation. No total is manufactured from a withheld original to force a passing NFL result.
- WNBA: the pinned gamebook has no 1997 shard. Its bounded June 1998 sample contains one game result and no player rows. Actual holdouts use 2005; inaugural-season recovery remains unvalidated.
- NCAA basketball: the bounded November 2002 sample labeled season 2003 has no player rows. Actual holdouts use season 2015; earlier historical validation remains open.
- Source-observed documentary/OCR holdouts, player-season and career accounting closures, representative postseason and exhibition samples, independent historical rule audits, and broader era coverage remain outstanding.
- The 1897 MLB fixture exercises the source-defined plate-appearance accounting identity. Walks include intentional walks; sacrifice hits and sacrifice flies remain separate Retrosheet fields. It does not retroactively assert that every nineteenth-century official record used modern category conventions.

The production gate remains closed. A successful unit suite or generated report is not equivalent to complete historical validation or production integration.

A later, separate NFL bounds supplement tests five qualifying archived 1999 passing rows after a prespecified 32-game inspection. It proves a zero-interception bound for perfect-completion rows only. It does not change this original unfiltered benchmark, repair its NBA contradictions or establish general NFL historical reconstruction. See `historical-data/reconstruction/nfl-bounds-validation-report.json` and `scripts/validate-historical-nfl-bounds.py`.
