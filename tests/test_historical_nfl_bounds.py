"""Safety regressions for the narrow, source-observed NFL zero-INT holdout."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("nfl_bounds_validation", ROOT / "scripts/validate-historical-nfl-bounds.py")
BOUNDS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BOUNDS)
FIXTURE = json.loads((ROOT / "tests/fixtures/historical-nfl-bounds-sample.json").read_text())


class NFLBoundsTests(unittest.TestCase):
    def setUp(self):
        self.fixture = copy.deepcopy(FIXTURE)
        self.record = next(r for r in self.fixture["records"] if BOUNDS.qualifies(r))
        self.rules = self.fixture["rules"]

    def test_prespecified_source_denominator_and_actual_qualifiers(self):
        report = BOUNDS.validate(self.fixture)
        self.assertEqual(report["inspection"]["sourceFiles"], 32)
        self.assertEqual(report["inspection"]["statisticalParticipantRows"], 2095)
        self.assertEqual(report["positiveAttemptRows"], 88)
        self.assertEqual(report["qualifyingRows"], 5)
        self.assertEqual(report["exactRecovery"]["matchingTargets"], 5)
        self.assertEqual(report["exactRecovery"]["mismatchingTargets"], 0)
        self.assertFalse(report["allSevenSportHistoricalValidationComplete"])
        self.assertIsNone(report["overallNFLRecoveryRate"])

    def test_zero_zero_nonpassers_never_qualify(self):
        self.record["observations"]["attempts"]["value"] = 0
        self.record["observations"]["completions"]["value"] = 0
        self.assertFalse(BOUNDS.qualifies(self.record))

    def test_imperfect_completion_does_not_become_exact_holdout(self):
        self.record["observations"]["attempts"]["value"] = 2
        self.record["observations"]["completions"]["value"] = 1
        self.assertFalse(BOUNDS.qualifies(self.record))
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_negative_float_and_boolean_attempts_refused(self):
        for value in (-1, 1.0, True):
            with self.subTest(value=value):
                self.record["observations"]["attempts"]["value"] = value
                self.record["observations"]["completions"]["value"] = value
                self.assertFalse(BOUNDS.qualifies(self.record))

    def test_hidden_interception_does_not_select_or_reach_solver(self):
        self.record["observations"]["passing_interceptions"]["value"] = 123
        self.assertTrue(BOUNDS.qualifies(self.record))
        captured = []
        def spy(variables, equations):
            captured.append((variables, equations))
            self.assertIsNone(variables["passing_interceptions"]["value"])
            self.assertIsNone(variables[BOUNDS.AUXILIARY]["value"])
            self.assertEqual(variables[BOUNDS.AUXILIARY]["role"], "mathematical_auxiliary")
            self.assertEqual(equations[0]["total"], 0)
            self.assertNotIn("expected", equations[0])
            return BOUNDS.ENGINE.solve(variables, equations)
        trial = BOUNDS.run_trial(self.record, self.rules, solver=spy)
        self.assertEqual(len(captured), 1)
        self.assertEqual(trial["value"], 0)
        self.assertFalse(trial["matchesSourceTarget"])

    def test_contradictory_hidden_target_remains_in_denominator(self):
        self.record["observations"]["passing_interceptions"]["value"] = 1
        report = BOUNDS.validate(self.fixture)
        self.assertEqual(report["qualifyingRows"], 5)
        self.assertEqual(report["exactRecovery"]["observedTargets"], 5)
        self.assertEqual(report["exactRecovery"]["mismatchingTargets"], 1)
        self.assertEqual(report["sourceIntegrity"]["conflictingRetainedPositiveAttemptRows"], 1)
        self.assertFalse(report["sourceIntegrity"]["filterByHiddenTargetApplied"])
        self.assertEqual(report["acceptanceStatus"], "source_integrity_blocked")

    def test_auxiliary_is_not_exported_as_historical_observation(self):
        problem = BOUNDS.build_problem(self.record, self.rules)
        self.assertFalse(problem["variables"][BOUNDS.AUXILIARY]["exportAsObservation"])
        trial = BOUNDS.run_trial(self.record, self.rules)
        self.assertEqual(trial["target"], "passing_interceptions")
        self.assertFalse(trial["auxiliaryExportedAsObservation"])
        self.assertNotIn("incompletions", trial)
        self.assertFalse(trial["eligibleForOfficialRecords"])

    def test_estimated_attempts_cannot_prove_exact_result(self):
        self.record["observations"]["attempts"]["classification"] = "ai_estimated"
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_wrong_metric_definition_is_not_an_interception_thrown(self):
        self.record["observations"]["passing_interceptions"]["definition"] = "nfl.player.defensive_interceptions"
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_cross_player_or_game_scope_refused(self):
        self.record["observations"]["completions"]["scope_id"] = "another-player-game"
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_unverified_identity_and_predecessor_league_refused(self):
        self.record["scope"]["identityVerified"] = False
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")
        self.record["scope"]["identityVerified"] = True
        self.record["scope"]["league"] = "AFL"
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_unverified_definition_rule_refused(self):
        self.rules["verified"] = False
        self.assertEqual(BOUNDS.build_problem(self.record, self.rules)["status"], "insufficient_evidence")

    def test_missing_target_truth_is_not_counted_as_historical_match(self):
        self.record["observations"]["passing_interceptions"]["value"] = None
        self.record["observations"]["passing_interceptions"]["classification"] = "unavailable"
        report = BOUNDS.validate(self.fixture)
        self.assertEqual(report["qualifyingRows"], 5)
        self.assertEqual(report["exactRecovery"]["observedTargets"], 4)
        self.assertEqual(report["acceptanceStatus"], "historical_target_verification_pending")

    def test_exceeding_file_bound_is_rejected(self):
        self.fixture["sources"].append(copy.deepcopy(self.fixture["sources"][-1]))
        with self.assertRaises(ValueError):
            BOUNDS.validate(self.fixture)

    def test_declared_source_conflict_outside_positive_passers_blocks_acceptance(self):
        self.fixture["sources"][0]["sourceConflicts"] = [{"ATT": 0, "COMP": 0, "INT": 1}]
        report = BOUNDS.validate(self.fixture)
        self.assertEqual(report["acceptanceStatus"], "source_integrity_blocked")
        self.assertTrue(report["sourceIntegrity"]["inspectionConflictsOutsidePositiveAttemptRows"])

    def test_no_qualifying_rows_is_never_passing_historical_validation(self):
        for r in self.fixture["records"]:
            if BOUNDS.qualifies(r): r["observations"]["attempts"]["value"] += 1
        report = BOUNDS.validate(self.fixture)
        self.assertEqual(report["acceptanceStatus"], "no_eligible_sample")
        self.assertEqual(report["qualifyingRows"], 0)
        self.assertIsNone(report["exactRecovery"]["sourceAgreementPrecisionWithinQualifyingSubset"])


if __name__ == "__main__":
    unittest.main()
