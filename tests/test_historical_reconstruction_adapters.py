"""Synthetic adapter contracts, separate from historical blinded validation."""
import copy
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

A = load("hsre_adapters", "historical-reconstruction-adapters.py")


def record(ecosystem, values, rules=None, entity_type="player", league=None):
    scope = {"id": "synthetic-scope", "league": league or ecosystem, "season": "synthetic-season",
             "phase": "regular", "game": "synthetic-game", "team": "synthetic-team",
             "entity": "synthetic-player", "entity_type": entity_type, "segment": "game",
             "identityVerified": True}
    r = {"ecosystem": ecosystem, "scope": scope, "scopeVerified": True,
         "scopeEvidence": "synthetic scope certificate", "metrics": {}, "rules": {}}
    for key, value in values.items():
        r["metrics"][key] = {"value": value, "scope_id": scope["id"], "evidence": "synthetic evidence:" + key,
                              "definition": A.definition_for(ecosystem, key),
                              "classification": "verified" if value is not None else "unavailable"}
    for name, rule in (rules or {}).items():
        r["rules"][name] = {"verified": True, "evidence": "synthetic rules:" + name,
                             "scope_id": scope["id"], **rule}
    return r


def basketball(ecosystem="NBA", three=True):
    values = {"points": None, "field_goals_made": 5, "free_throws_made": 2}
    if three:
        values["three_pointers_made"] = 2
    return record(ecosystem, values, {"three_point_scoring": {"value": three,
                  "fieldGoalPoints": 2, "freeThrowPoints": 1, "threePointPoints": 3}})


class AdapterContracts(unittest.TestCase):
    def assert_ready(self, r):
        p = A.build_problem(r)
        self.assertEqual(p["status"], "ready", p)
        self.assertTrue(p["equations"])
        return p

    def test_three_basketball_ecosystems(self):
        for ecosystem in ("NBA", "WNBA", "NCAAB"):
            with self.subTest(ecosystem=ecosystem):
                p = self.assert_ready(basketball(ecosystem))
                self.assertEqual(p["equations"][0]["terms"], {"points": 1, "field_goals_made": -2,
                                  "free_throws_made": -1, "three_pointers_made": -1})

    def test_no_three_point_era_has_no_zero_inserted(self):
        p = self.assert_ready(basketball(three=False))
        self.assertNotIn("three_pointers_made", p["variables"])
        self.assertNotIn("three_pointers_made", p["equations"][0]["terms"])

    def test_early_basketball_nonmodern_point_values(self):
        r = basketball("NCAAB", three=False)
        r["rules"]["three_point_scoring"]["fieldGoalPoints"] = 3
        p = self.assert_ready(r)
        self.assertEqual(p["equations"][0]["terms"]["field_goals_made"], -3)

    def test_basketball_scoring_values_cannot_be_implicit(self):
        r = basketball()
        del r["rules"]["three_point_scoring"]["fieldGoalPoints"]
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_null_is_unknown(self):
        p = self.assert_ready(basketball())
        self.assertIsNone(p["variables"]["points"]["value"])
        self.assertEqual(p["variables"]["points"]["classification"], "unavailable")

    def test_absent_metric_is_not_zero(self):
        r = basketball()
        del r["metrics"]["free_throws_made"]
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_absent_value_state_refused(self):
        r = basketball()
        del r["metrics"]["free_throws_made"]["value"]
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_strict_scope_boolean(self):
        for flag in ("true", 1, None, False):
            r = basketball()
            r["scopeVerified"] = flag
            self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_rule_scope_mismatch(self):
        r = basketball()
        r["rules"]["three_point_scoring"]["scope_id"] = "other"
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_observation_scope_mismatch(self):
        r = basketball()
        r["metrics"]["field_goals_made"]["scope_id"] = "other"
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_metric_definition_mismatch(self):
        r = basketball()
        r["metrics"]["field_goals_made"]["definition"] = "two_point_field_goals_only"
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_no_estimated_or_unreviewed_evidence(self):
        for classification in ("ai_estimated", "mathematically_reconstructed", "pending_verification", None):
            r = basketball()
            r["metrics"]["free_throws_made"]["classification"] = classification
            self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_bool_is_not_count(self):
        r = basketball()
        r["metrics"]["free_throws_made"]["value"] = True
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_predecessor_is_retained(self):
        r = basketball()
        r["scope"]["league"] = "BAA"
        p = self.assert_ready(r)
        self.assertEqual(r["scope"]["league"], "BAA")
        self.assertTrue(p["equations"][0]["scopeVerified"])

    def test_unrelated_league_cannot_be_mislabeled(self):
        r = basketball()
        r["scope"]["league"] = "NHL"
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_rebounds_individual_only(self):
        values = {"rebounds": None, "offensive_rebounds": 3, "defensive_rebounds": 5}
        p = self.assert_ready(record("NBA", values))
        self.assertEqual(p["equations"][0]["id"], "basketball.player_rebounds")
        self.assertEqual(A.build_problem(record("NBA", values, entity_type="team"))["status"], "insufficient_evidence")

    def test_hockey_player_points(self):
        p = self.assert_ready(record("NHL", {"points": None, "goals": 2, "assists": 1}))
        self.assertEqual(p["equations"][0]["terms"], {"points": 1, "goals": -1, "assists": -1})

    def test_hockey_team_standings_points_not_skater_points(self):
        r = record("NHL", {"points": None, "goals": 2, "assists": 1}, entity_type="team")
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_goalie_needs_empty_net_and_shootout_exclusion(self):
        values = {"shots_against": 30, "saves": None, "goals_against": 2}
        r = record("NHL", values, entity_type="goalie")
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")
        r["rules"] = {"goalie_shots_identity": {"value": True, "verified": True,
                      "scope_id": "synthetic-scope", "evidence": "synthetic documented exclusions"}}
        self.assert_ready(r)

    def test_football_signed_yards_and_both_ecosystems(self):
        for ecosystem in ("NFL", "NCAAF"):
            r = record(ecosystem, {"total_offense": 8, "passing_yards": 10, "rushing_yards": None},
                       {"total_offense_identity": {"value": True}})
            p = self.assert_ready(r)
            self.assertIsNone(p["variables"]["rushing_yards"]["lower"])

    def test_football_sack_treatment_requires_definition_attestation(self):
        r = record("NFL", {"total_offense": 8, "passing_yards": 10, "rushing_yards": None})
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_individual_kicker(self):
        r = record("NCAAF", {"field_goals_made": 2, "extra_points_made": 3, "total_kicking_points": None},
                   {"kicking_scoring_values": {"value": {"field_goals_made": 3, "extra_points_made": 1}, "categoriesComplete": True}})
        self.assertEqual(self.assert_ready(r)["equations"][0]["terms"]["field_goals_made"], -3)

    def test_team_historical_scoring_values_not_assumed(self):
        values = {"touchdowns": 1, "field_goals_made": 1, "points": None}
        r = record("NFL", values, {"team_scoring_values": {"value": {"touchdowns": 4, "field_goals_made": 5}, "categoriesComplete": True}}, "team")
        p = self.assert_ready(r)
        self.assertEqual(p["equations"][0]["terms"]["touchdowns"], -4)
        r["rules"]["team_scoring_values"]["categoriesComplete"] = False
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_baseball_hit_definition_is_explicit(self):
        values = {"hits": None, "singles": 1, "doubles": 1, "triples": 0, "home_runs": 1}
        r = record("MLB", values)
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")
        r["rules"] = {"hit_category_identity": {"value": True, "verified": True,
                      "scope_id": "synthetic-scope", "evidence": "synthetic walks excluded"}}
        self.assert_ready(r)
        r["metrics"]["hits"]["definition"] = "historical_hits_including_walks"
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_baseball_total_bases_without_singles(self):
        r = record("MLB", {"total_bases": None, "hits": 3, "doubles": 1, "triples": 0, "home_runs": 1},
                   {"total_bases_identity": {"value": True}})
        terms = self.assert_ready(r)["equations"][0]["terms"]
        self.assertEqual(terms, {"total_bases": 1, "hits": -1, "doubles": -1, "triples": -2, "home_runs": -3})

    def test_plate_appearances_include_interference_and_no_double_counted_ibb(self):
        values = {"plate_appearances": None, "at_bats": 3, "walks": 1, "hit_by_pitch": 0,
                  "sacrifice_hits": 0, "sacrifice_flies": 0, "interference": 1}
        r = record("MLB", values, {"plate_appearance_identity": {"value": True, "categoriesComplete": True}})
        p = self.assert_ready(r)
        terms = p["equations"][0]["terms"]
        self.assertIn("interference", terms)
        self.assertNotIn("intentional_walks", terms)
        del r["metrics"]["interference"]
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")

    def test_malformed_input_refused(self):
        for bad in (None, [], 1, {}, {"scope": []}):
            self.assertEqual(A.build_problem(bad)["status"], "insufficient_evidence")
        r = basketball()
        r["rules"] = []
        self.assertEqual(A.build_problem(r)["status"], "insufficient_evidence")


class ClosedScopeContracts(unittest.TestCase):
    def sample(self):
        scope = {"id": "synthetic-account", "phase": "regular", "definition": "synthetic.points",
                 "kind": "player_team", "lower": 0}
        def obs(key, value):
            return {"id": key, "value": value, "evidence": "synthetic evidence:" + key,
                    "definition": scope["definition"], "scope_id": scope["id"],
                    "identityVerified": True, "participation": "played", "classification": "verified"}
        closure = {"complete": True, "definitionsMatch": True, "competitionVerified": True,
                   "participationVerified": True, "scope_id": scope["id"],
                   "evidence": "synthetic complete member ledger", "member_ids": ["p1", "p2"]}
        return obs("team", 5), [obs("p1", 2), obs("p2", None)], scope, closure

    def test_closed_members_allow_unknown_count(self):
        p = A.closed_sum_problem(*self.sample())
        self.assertEqual(p["status"], "ready")
        self.assertIsNone(p["variables"]["p2"]["value"])

    def test_incomplete_membership_refused(self):
        a, b, c, d = self.sample()
        d["member_ids"].append("p3")
        self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_unconfirmed_participation_refused(self):
        a, b, c, d = self.sample()
        for state in ("unknown", "dressed", "did_not_play"):
            b[1]["participation"] = state
            self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_duplicate_identity_refused(self):
        a, b, c, d = self.sample()
        b[1]["id"] = "p1"
        self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_duplicate_manifest_refused(self):
        a, b, c, d = self.sample()
        d["member_ids"].append("p1")
        self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_mixed_competition_refused(self):
        a, b, c, d = self.sample()
        b[0]["phase"] = "postseason"
        self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_estimated_total_cannot_close_exact_scope(self):
        a, b, c, d = self.sample()
        a["classification"] = "ai_estimated"
        self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")

    def test_game_season_and_season_career_have_explicit_phase(self):
        for kind in ("game_season", "season_career"):
            a, b, c, d = self.sample()
            c["kind"] = kind
            self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "ready")
            d["competitionVerified"] = "true"
            self.assertEqual(A.closed_sum_problem(a, b, c, d)["status"], "insufficient_evidence")


class AdapterSolverIntegration(unittest.TestCase):
    """End-to-end synthetic checks; these are not historical accuracy claims."""
    def test_all_seven_ecosystems_recover_only_exact_targets(self):
        engine = load("hsre_solver_for_adapter_tests", "historical-reconstruction-engine.py")
        cases = [(ecosystem, basketball(ecosystem), "points", 14) for ecosystem in ("NBA", "WNBA", "NCAAB")]
        cases.append(("NHL", record("NHL", {"points": None, "goals": 2, "assists": 1}), "points", 3))
        for ecosystem in ("NFL", "NCAAF"):
            cases.append((ecosystem, record(ecosystem, {"total_offense": 8, "passing_yards": 10, "rushing_yards": None},
                          {"total_offense_identity": {"value": True}}), "rushing_yards", -2))
        cases.append(("MLB", record("MLB", {"hits": None, "singles": 1, "doubles": 1, "triples": 0, "home_runs": 1},
                      {"hit_category_identity": {"value": True}}), "hits", 3))
        for ecosystem, sample, target, expected in cases:
            with self.subTest(ecosystem=ecosystem):
                problem = A.build_problem(sample)
                result = engine.solve(problem["variables"], problem["equations"])
                self.assertEqual(result["status"], "exact", result)
                self.assertEqual(result["values"][target]["value"], expected)
                self.assertFalse(result["values"][target]["eligibleForOfficialRecords"])
                self.assertTrue(result["values"][target]["reviewRequired"])


if __name__ == "__main__":
    unittest.main()
