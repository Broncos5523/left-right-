# Historical reconstruction adapters

The adapters emit evidence-gated integer equations for the seven parent ecosystems and explicitly retain predecessor league IDs. They do not claim that a source's full player list, box score or season is complete. Source-specific normalization and identity review happen before these adapters run.

`build_problem(record)` returns `status`, `variables`, `equations` and `refused`. Pass the variables and equations to `solve` in `scripts/historical-reconstruction-engine.py`. `ready` means at least one identity could be built; inspect `refused` for identities that lacked evidence. It does not certify the record, the source, or all other metrics.

```json
{
  "ecosystem": "NBA",
  "scopeVerified": true,
  "scopeEvidence": "source/release/document#game/team/player",
  "scope": {
    "id": "NBA:season:game:team:player:game",
    "league": "NBA",
    "season": "source-season-id",
    "phase": "regular",
    "game": "source-game-id",
    "team": "source-team-id",
    "entity": "source-player-id",
    "entity_type": "player",
    "segment": "game",
    "identityVerified": true
  },
  "metrics": {
    "points": {
      "value": null,
      "definition": "basketball.scoring_points",
      "classification": "unavailable",
      "evidence": "source/release/document#confirmed-player-stat-slot",
      "scope_id": "NBA:season:game:team:player:game"
    }
  },
  "rules": {
    "three_point_scoring": {
      "value": true,
      "fieldGoalPoints": 2,
      "freeThrowPoints": 1,
      "threePointPoints": 3,
      "verified": true,
      "evidence": "applicable scoring rule evidence for this competition and era",
      "scope_id": "NBA:season:game:team:player:game"
    }
  }
}
```

This abbreviated example needs observed `field_goals_made`, `free_throws_made` and `three_pointers_made` before a scoring equation can be produced. Each metric must use its registry definition and exact scope ID. `definition_for(ecosystem, metric)` retrieves the canonical definition. Known metric values must have classification `verified`. A null is an unknown supported by identity/scope evidence; it is never converted to zero. Missing fields, conflicting definitions, estimated inputs and unreviewed reconstructed inputs cannot serve as verified evidence.

| Family | Exact identities | Required source attestations |
|---|---|---|
| Basketball: NBA, WNBA, NCAAB | Scoring; individual offensive + defensive rebounds | Explicit field-goal/free-throw values and whether three-point scoring applies. Total field goals include threes. No three-point variable is inserted into eras without that rule. Team rebound totals are excluded from the individual rebound identity. |
| Hockey: NHL | Player goals + assists = scoring points; goalie shots against = saves + goals against | Goalie identity requires `goalie_shots_identity` verified true, excluding shootout and empty-net quantities. Player scoring points cannot be confused with team standings points. |
| Football: NFL, NCAAF | Total offense; individual kicking points; team scoring | `total_offense_identity` must attest compatible yardage and sack treatment. Scoring requires source-specific coefficient tables, including a complete accounting of scoring categories. No historical era receives modern point values by default. |
| Baseball: MLB | Hit categories; total bases; plate appearances | `hit_category_identity`, `total_bases_identity`, and `plate_appearance_identity` attest source definitions. PA additionally requires `categoriesComplete: true`; walks include intentional walks, sacrifice hits exclude sacrifice flies, and interference has its own category. Historical walks-as-hits conventions cannot enter the standard hit identity. |

All rules also require exact `scope_id`, nonempty `evidence`, and literal `verified: true`. Boolean strings and integer truthy flags are refused. Football `team_scoring_values` and `kicking_scoring_values` have positive integer coefficient maps in `value` and literal `categoriesComplete: true`. A category omitted from those maps may be omitted only when the attested scoring scope is complete; an absent metric in the map never becomes zero. Kicking requires both field-goal and extra-point coefficients.

`closed_sum_problem(total, members, scope, closure)` supports player-to-team, game-to-season and season-to-career accounting. It requires a complete, duplicate-free, explicitly certified member list, matching definitions and competition, stable identities and evidence for every member. Player-to-team accounting additionally requires confirmed `played` participation. A uniform scope ID represents the reviewed accounting scope; source/entity IDs remain separate. Unknown participation, dressed-only status and DNPs cannot be silently added as zeros. Known totals must also be verified. Closure certificates are evidence inputs requiring upstream review, not conclusions drawn from whichever rows happen to be present.

The machine-readable `historical-data/metric-registry.json` is a **bootstrap** registry for these exact identities. It explicitly declares that the complete metric catalog remains unfinished. Introduction, discontinuation and inconsistent-tracking years remain source-attested rather than guessed. Signed yardage and plus-minus are supported; rates, percentages and fractional sacks are outside these integer adapters.

Reference definitions consulted for baseball normalization:

- [Retrosheet CSV field definitions](https://www.retrosheet.org/downloads/csvcontents.html), including separate SH/SF fields and interference; source documentation notes that its normalized sacrifice categories can differ from historical official category combinations.
- [MLB plate appearance definition](https://www.mlb.com/glossary/standard-stats/plate-appearance).

Tests in `tests/test_historical_reconstruction_adapters.py` are explicitly synthetic adapter contracts. Real historical holdout accuracy is measured separately by the validation runner.
