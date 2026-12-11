"""Synthetic contract tests; these fixtures are not historical observations."""
import importlib.util
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("analytical_inference", ROOT / "scripts/historical-analytical-inference.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def source(index, value=None):
    return {"observation_id": f"synthetic:o{index}", "game_id": f"synthetic:g{index}",
            "game_date": (date(2000, 1, 1) + timedelta(days=index)).isoformat(),
            "ecosystem": "NBA", "league": "NBA", "entity_type": "player",
            "entity_id": "synthetic:player", "team_id": "synthetic:team",
            "metric_id": "PTS", "definition_id": "synthetic:points:v1",
            "phase": "regular", "era_id": "synthetic:2000", "segment": "game",
            "participation_verified": True, "classification": "verified",
            "review_status": "approved", "value": index if value is None else value,
            "evidence": [f"synthetic:fixture#{index}"]}


def target(index=100):
    result = source(index)
    del result["value"]
    return result


class AnalyticalInferenceTests(unittest.TestCase):
    def setUp(self):
        self.rows = [source(i) for i in range(30)]

    def test_separate_estimate_and_descriptive_range(self):
        result = MODULE.estimate(target(), self.rows)
        self.assertEqual(result["classification"], "ai_estimated")
        self.assertEqual(result["estimatedValue"], 14.5)
        self.assertAlmostEqual(result["lowerBound"], 2.9)
        self.assertAlmostEqual(result["upperBound"], 26.1)
        self.assertFalse(result["eligibleForOfficialRecords"])
        self.assertFalse(result["eligibleForExactReconstruction"])
        self.assertTrue(result["reviewRequired"])
        self.assertEqual(len(result["inputSha256"]), 64)

    def test_minimum_cannot_be_lowered(self):
        with self.assertRaises(ValueError):
            MODULE.estimate(target(), self.rows, min_samples=2)

    def test_insufficient_samples_do_not_produce_guess(self):
        result = MODULE.estimate(target(), self.rows[:19])
        self.assertEqual(result["status"], "unavailable")
        self.assertNotIn("estimatedValue", result)

    def test_target_value_rejected_even_if_null(self):
        record = target()
        record["value"] = None
        self.assertEqual(MODULE.estimate(record, self.rows)["reason"], "target_value_present_data_leakage")

    def test_same_game_and_future_rows_are_excluded(self):
        result = MODULE.estimate(target(25), self.rows)
        self.assertEqual(result["sampleGames"], 25)
        self.assertEqual(result["excluded"]["target_game_or_observation"], 1)
        self.assertEqual(result["excluded"]["not_strictly_prior_date"], 4)

    def test_target_context_must_be_verified(self):
        for key, value in [("participation_verified", 1), ("era_id", "unknown"),
                           ("phase", "mixed"), ("segment", "quarter"), ("evidence", [])]:
            record = target()
            record[key] = value
            self.assertEqual(MODULE.estimate(record, self.rows)["status"], "unavailable")

    def test_incomparable_sources_do_not_mix(self):
        for key in MODULE.COMPARABILITY_FIELDS:
            rows = deepcopy(self.rows)
            for record in rows:
                record[key] = "different"
            self.assertEqual(MODULE.estimate(target(), rows)["status"], "unavailable", key)

    def test_estimated_and_pending_inputs_are_excluded(self):
        for key, value in [("classification", "ai_estimated"), ("classification", "mathematically_reconstructed"),
                           ("review_status", "pending"), ("value", float("nan")), ("value", float("inf")),
                           ("value", True)]:
            rows = deepcopy(self.rows)
            for record in rows:
                record[key] = value
            self.assertEqual(MODULE.estimate(target(), rows)["status"], "unavailable")

    def test_duplicate_rows_cannot_inflate_sample(self):
        rows = self.rows[:15] * 3
        result = MODULE.estimate(target(), rows)
        self.assertEqual(result["sampleGames"], 15)
        self.assertEqual(result["status"], "unavailable")

    def test_source_aliases_cannot_inflate_game_count(self):
        aliases = deepcopy(self.rows[:15])
        for record in aliases:
            record["observation_id"] += ":alias"
        result = MODULE.estimate(target(), self.rows[:15] + aliases)
        self.assertEqual(result["sampleGames"], 15)
        self.assertEqual(result["status"], "unavailable")

    def test_conflicting_observation_identity_fails_closed(self):
        conflict = deepcopy(self.rows[0])
        conflict["value"] = 999
        result = MODULE.estimate(target(), self.rows + [conflict])
        self.assertEqual(result["reason"], "conflicting_duplicate_observation_id")

    def test_conflicting_alias_value_fails_closed(self):
        conflict = deepcopy(self.rows[0])
        conflict["observation_id"] += ":alias"
        conflict["value"] = 999
        result = MODULE.estimate(target(), self.rows + [conflict])
        self.assertEqual(result["reason"], "conflicting_values_for_same_game")

    def test_negative_metrics_are_preserved(self):
        rows = [source(i, value=-i) for i in range(30)]
        result = MODULE.estimate(target(), rows)
        self.assertEqual(result["estimatedValue"], -14.5)

    def test_hash_is_order_invariant(self):
        first = MODULE.estimate(target(), self.rows)
        second = MODULE.estimate(target(), self.rows[::-1])
        self.assertEqual(first["inputSha256"], second["inputSha256"])

    def test_blinded_validation_distinguishes_estimate_error(self):
        report = MODULE.validate_holdouts(self.rows)
        self.assertEqual(report["estimatedHoldouts"], 10)
        self.assertEqual(report["unavailableHoldouts"]["insufficient_comparable_prior_games"], 20)
        self.assertIsNone(report["exactRecoveryAccuracy"])
        self.assertGreater(report["meanAbsoluteError"], 0)
        self.assertEqual(report["validationType"], "chronological_statistical_estimates")
        self.assertEqual(report["cases"][0]["trainingGames"], 20)

    def test_no_mutation_of_input(self):
        original = deepcopy(self.rows)
        MODULE.validate_holdouts(self.rows)
        self.assertEqual(original, self.rows)

    def test_validation_deduplicates_targets(self):
        report = MODULE.validate_holdouts(self.rows + self.rows)
        self.assertEqual(report["estimatedHoldouts"], 10)
        self.assertEqual(report["verifiedContextRecords"], 30)
        self.assertEqual(report["duplicateSourceRowsExcluded"], 30)

    def test_validation_refuses_conflicting_truth(self):
        conflict = deepcopy(self.rows[0])
        conflict["value"] = 999
        with self.assertRaises(ValueError):
            MODULE.validate_holdouts(self.rows + [conflict])

    def test_empty_validation_still_checks_minimum(self):
        with self.assertRaises(ValueError):
            MODULE.validate_holdouts([], min_samples=1)


if __name__ == "__main__":
    unittest.main()
