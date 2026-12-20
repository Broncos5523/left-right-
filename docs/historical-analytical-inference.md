# Historical analytical inference

`scripts/historical-analytical-inference.py` provides a deliberately conservative
empirical baseline in a separate analytical JSON output. It does not recover
historical facts, create exact-reconstruction inputs or write statistical
observations. Successful output is classified `ai_estimated` and is explicitly
ineligible for official records and exact reconstruction.

Each target requires stable game, observation, entity, team, league, ecosystem,
metric, definition and era identifiers; known participation; an explicit game
phase and whole-game segment; and evidence references. At least 20 distinct,
reviewed, verified earlier games must match those fields exactly. Unknown eras,
mixed phases, target-game records, same-date/future games, pending observations,
estimates and mathematical reconstructions are excluded. Duplicated game/source
aliases cannot inflate the sample, and conflicting duplicated values stop the
estimate. No missing value becomes zero.

The point estimate is the sample median. The reported range comprises the
empirical 10th and 90th percentiles of comparable prior games, using linear
interpolation. It is descriptive: it is neither a calibrated prediction interval
nor a mathematical feasibility bound. The model does not adjust for opponent,
playing opportunity, injuries, lineups or schedules. Fractional point estimates
are permitted for integer statistics because estimates are not claimed to be
recorded outcomes.

CLI input has `target` and `samples` objects. `--validate-holdouts` instead reads
`records`, removes each hidden target value and evaluates it using only earlier
dates. The report separates mean absolute error, root mean squared error, signed
error and descriptive-range coverage from exact reconstruction accuracy, which
is always null for this model. Source review labels are supplied by the caller
and require an evidence audit; synthetic contract tests are not historical
validation. The existing `statistical_estimates` database table is the appropriate
future destination after a separately reviewed ingestion bridge; this module
does not automatically insert into it.
