# NFL pregame matchup intelligence

The 32-inch analytics receiver routes NFL through `analytics-nfl-phase-router.html`. The router shows the new pregame dashboard only when ESPN explicitly reports `pre`. Live/final NFL games retain `analytics-32-inch-football-v5-live.html`. Other sports and scenes are untouched. No change to the upper field or wings.

Build the snapshot using Python 3 (no packages):

    python scripts/build_nfl_matchup.py --season 2026

The daily workflow refreshes the small derived JSON. Raw releases are not committed. A fresh temporary cache is used in each workflow. Current-day games are excluded intentionally. Snapshot metadata includes the last included game date; snapshots older than eight days show a warning. Early-season snapshots with fewer than 32 teams refuse replacement. A season mismatch shows an unavailable state, never invented values.

Sources: nflverse play-by-play (CC BY 4.0); FTN Data via nflverse charting (CC BY-SA 4.0). FTN-derived outputs and this source are distributed under CC BY-SA 4.0. See https://nflverse.com/data.html and https://creativecommons.org/licenses/by-sa/4.0/ . Derived metrics are not official NFL rankings or predictions.

The scatterplot uses run/pass plays with valid EPA, no spikes/kneels, regular season only. Success is the upstream EPA-positive flag. Directional cells display offense EPA and opponent EPA allowed separately, not an invented edge score. Both samples must have 20 plays. Teal means both values positive; red both negative; gold mixed. Direction is charted play description, not player tracking. Scrambles/sacks without a direction remain in the overall EPA but not directional cells.

Protection: 5+ pass-rusher rate is from charted dropbacks, not pressure. Hide it unless each defense has at least 30 charted dropbacks and 80% coverage. Sack rates use eligible dropbacks. QB EPA vs 5+ rushers requires 20 plays. Trend lines compare the last six games played; defense lower is better. Red zone means qualifying drives with a snap at or inside the 20; explosive means runs 10+ / dropbacks 20+; third-long means 3rd and 7+.

Preview directly with `analytics-nfl-pregame-intelligence.html?away=BUF&home=DEN&season=2026`. Production entry remains `analytics-tv.html`; preview deployment must include all new assets and the snapshot. Pending merge/release; do not assume a new branch is served by GitHub Pages.
