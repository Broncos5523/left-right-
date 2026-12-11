"""Exact solver regression tests; synthetic systems are never historical coverage."""
import importlib.util
import itertools
from pathlib import Path
import random
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("hsre", ROOT / "scripts/historical-reconstruction-engine.py")
HSRE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HSRE)


def variable(value=None, lower=0, upper=None, evidence="fixture:participation"):
    return dict(value=value, lower=lower, upper=upper, eligible=True, evidence=evidence)


def equation(terms, total, **overrides):
    return dict(terms=terms, total=total, scopeVerified=True, evidence="fixture:independent-total", **overrides)


class ExactSolverTests(unittest.TestCase):
    def test_one_missing_value(self):
        result = HSRE.solve({"a": variable(3), "b": variable()}, [equation({"a": 1, "b": 1}, 10)])
        self.assertEqual(result["status"], "exact")
        self.assertEqual(result["values"]["b"]["value"], 7)

    def test_multivariable_simultaneous_equations(self):
        result = HSRE.solve({"two": variable(), "three": variable()}, [
            equation({"two": 1, "three": 1}, 10), equation({"two": 2, "three": 3}, 24)])
        self.assertEqual({k: v["value"] for k, v in result["values"].items()}, {"two": 6, "three": 4})

    def test_exact_rationals_do_not_round(self):
        result = HSRE.solve({"x": variable()}, [equation({"x": 3}, 10)])
        self.assertEqual(result["status"], "conflict")
        self.assertFalse(result["values"])

    def test_large_integers_preserve_precision(self):
        n = 2 ** 60 + 3
        result = HSRE.solve({"x": variable(), "y": variable(7)}, [equation({"x": 3, "y": 1}, n * 3 + 7)])
        self.assertEqual(result["values"]["x"]["value"], n)

    def test_conflicting_independent_totals(self):
        result = HSRE.solve({"x": variable()}, [equation({"x": 1}, 3), equation({"x": 1}, 4)])
        self.assertEqual(result["status"], "conflict")
        self.assertFalse(result["values"])

    def test_conflicting_known_value(self):
        result = HSRE.solve({"x": variable(3)}, [equation({"x": 1}, 4)])
        self.assertEqual(result["status"], "conflict")

    def test_fully_observed_is_not_reconstructed(self):
        result = HSRE.solve({"x": variable(3)}, [equation({"x": 1}, 3)])
        self.assertEqual(result["status"], "already_observed")
        self.assertFalse(result["values"])

    def test_missing_is_not_zero(self):
        result = HSRE.solve({"x": variable(), "y": variable()}, [equation({"x": 1, "y": 1}, 5)])
        self.assertEqual(result["status"], "underdetermined")
        self.assertFalse(result["values"])

    def test_nonnegative_zero_sum_establishes_zeros(self):
        result = HSRE.solve({"x": variable(), "y": variable()}, [equation({"x": 1, "y": 1}, 0)])
        self.assertEqual(result["status"], "exact")
        self.assertEqual({k: v["value"] for k, v in result["values"].items()}, {"x": 0, "y": 0})

    def test_signed_values_are_permitted_with_signed_bounds(self):
        result = HSRE.solve({"x": variable(lower=-10, upper=10)}, [equation({"x": 1}, -4)])
        self.assertEqual(result["values"]["x"]["value"], -4)

    def test_nonnegative_constraint_rejects_negative_solution(self):
        result = HSRE.solve({"x": variable()}, [equation({"x": 1}, -4)])
        self.assertEqual(result["status"], "conflict")

    def test_upper_bound_rejects_solution(self):
        result = HSRE.solve({"x": variable(upper=3)}, [equation({"x": 1}, 4)])
        self.assertEqual(result["status"], "conflict")

    def test_known_value_must_obey_bounds(self):
        result = HSRE.solve({"x": variable(4, upper=3)}, [equation({"x": 1}, 4)])
        self.assertEqual(result["status"], "conflict")

    def test_integer_infeasible_underdetermined_system(self):
        result = HSRE.solve({"x": variable(lower=None), "y": variable(lower=None)}, [equation({"x": 2, "y": 2}, 3)])
        self.assertEqual(result["status"], "conflict")
        self.assertFalse(result["values"])

    def test_partial_coordinate_requires_full_feasibility(self):
        result = HSRE.solve({"x": variable(upper=4), "y": variable(upper=3), "z": variable(upper=3)}, [
            equation({"x": 1}, 2), equation({"y": 1, "z": 1}, 3)])
        self.assertEqual(result["status"], "partial")
        self.assertEqual(set(result["values"]), {"x"})
        self.assertEqual(result["values"]["x"]["value"], 2)

    def test_free_variables_with_unknown_feasibility_are_not_certified(self):
        result = HSRE.solve({"x": variable(), "y": variable(lower=None), "z": variable(lower=None)}, [
            equation({"x": 1}, 2), equation({"y": 2, "z": 2}, 3)])
        self.assertEqual(result["status"], "conflict")
        self.assertFalse(result["values"])

    def test_enumeration_budget_exhaustion_never_certifies_a_prefix(self):
        result = HSRE.solve({"x": variable(upper=1000), "y": variable(upper=1000)}, [equation({"x": 1, "y": 1}, 1000)], max_enumerations=1)
        self.assertEqual(result["status"], "underdetermined")
        self.assertFalse(result["values"])

    def test_empty_inputs_refuse(self):
        self.assertEqual(HSRE.solve({}, [equation({"x": 1}, 2)])["status"], "insufficient_evidence")
        self.assertEqual(HSRE.solve({"x": variable()}, [])["status"], "insufficient_evidence")

    def test_unverified_participation_refuses(self):
        variables = {"x": variable(), "unidentified": {**variable(3), "eligible": False}}
        result = HSRE.solve(variables, [equation({"x": 1, "unidentified": 1}, 5)])
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertFalse(result["values"])

    def test_missing_variable_evidence_refuses(self):
        result = HSRE.solve({"x": variable(evidence="")}, [equation({"x": 1}, 5)])
        self.assertEqual(result["status"], "insufficient_evidence")

    def test_open_accounting_scope_refuses(self):
        e = equation({"x": 1}, 5)
        e["scopeVerified"] = False
        result = HSRE.solve({"x": variable()}, [e])
        self.assertEqual(result["status"], "insufficient_evidence")

    def test_equation_without_evidence_refuses(self):
        e = equation({"x": 1}, 5)
        e["evidence"] = None
        self.assertEqual(HSRE.solve({"x": variable()}, [e])["status"], "insufficient_evidence")

    def test_boolean_and_float_values_are_not_counting_integers(self):
        for bad in (True, 2.0, "2"):
            with self.subTest(value=bad):
                try:
                    result = HSRE.solve({"x": variable(bad)}, [equation({"x": 1}, 2)])
                except (ValueError, TypeError):
                    continue
                self.assertEqual(result["status"], "conflict")

    def test_undeclared_equation_variable_rejected(self):
        with self.assertRaises((ValueError, TypeError)):
            HSRE.solve({"x": variable()}, [equation({"x": 1, "stranger": 1}, 2)])

    def test_noninteger_coefficient_rejected(self):
        with self.assertRaises((ValueError, TypeError)):
            HSRE.solve({"x": variable()}, [equation({"x": 0.5}, 2)])

    def test_candidates_are_review_required_and_not_official(self):
        result = HSRE.solve({"x": variable()}, [equation({"x": 1}, 7)])
        row = result["values"]["x"]
        self.assertEqual(row["classification"], "mathematically_reconstructed")
        self.assertFalse(row["eligibleForOfficialRecords"])
        self.assertTrue(row["reviewRequired"])
        self.assertIn("fixture:independent-total", row["evidence"])
        self.assertTrue(set(row["evidence"]) <= {"fixture:independent-total", "fixture:participation"})

    def test_estimated_bounds_cannot_enter_exact_system(self):
        v = {**variable(upper=7), "classification": "ai_estimated"}
        result = HSRE.solve({"x": v}, [equation({"x": 1}, 7)])
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertFalse(result["values"])

    def test_unreviewed_reconstruction_is_not_verified_input(self):
        v = {**variable(3), "classification": "mathematically_reconstructed", "reviewRequired": True, "eligibleForOfficialRecords": False}
        result = HSRE.solve({"x": v}, [equation({"x": 1}, 3)])
        self.assertEqual(result["status"], "insufficient_evidence")

    def test_estimated_equation_total_cannot_leak_into_exact_system(self):
        e = equation({"x": 1}, 7)
        e["classification"] = "ai_estimated"
        result = HSRE.solve({"x": variable()}, [e])
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertFalse(result["values"])

    def test_team_holdout_refuses_incomplete_participation(self):
        result, target = HSRE.team_points_holdout("g", "t", {"p1": 4, "p2": 3}, 7, "fixture:box")
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertFalse(result["values"])

    def test_team_holdout_requires_independent_total_and_complete_roster(self):
        kwargs = dict(participation_complete=True, scope_verified=True, total_independent=True, expected_players=["p1", "p2"])
        result, target = HSRE.team_points_holdout("g", "t", {"p1": 4, "p2": 3}, 7, "fixture:box", **kwargs)
        self.assertEqual(result["values"][target]["value"], 4)
        for override in ({"total_independent": False}, {"scope_verified": False}, {"expected_players": ["p1"]}, {"expected_players": ["p1", "p1", "p2"]}):
            bad, _ = HSRE.team_points_holdout("g", "t", {"p1": 4, "p2": 3}, 7, "fixture:box", **{**kwargs, **override})
            self.assertEqual(bad["status"], "insufficient_evidence")

    def test_empty_holdout_has_no_target(self):
        result, target = HSRE.team_points_holdout("g", "t", {}, 0, "fixture:box")
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertIsNone(target)

    def test_bounded_systems_against_exhaustive_integer_oracle(self):
        rng = random.Random(20261210)
        for case in range(100):
            keys = ["a", "b", "c"][:rng.randint(2, 3)]
            bounds = {k: (rng.randint(-2, 0), rng.randint(1, 3)) for k in keys}
            originals = {k: rng.randint(*bounds[k]) for k in keys}
            variables = {k: variable(lower=lo, upper=hi) for k, (lo, hi) in bounds.items()}
            equations = []
            for _ in range(rng.randint(1, 3)):
                terms = {k: rng.randint(-2, 2) for k in keys}
                if not any(terms.values()): terms[keys[0]] = 1
                total = sum(terms[k] * originals[k] for k in keys)
                if case % 5 == 0: total += 1
                equations.append(equation(terms, total))
            feasible = []
            for values in itertools.product(*(range(bounds[k][0], bounds[k][1] + 1) for k in keys)):
                sol = dict(zip(keys, values))
                if all(sum(e["terms"].get(k, 0) * sol[k] for k in keys) == e["total"] for e in equations):
                    feasible.append(sol)
            result = HSRE.solve(variables, equations)
            with self.subTest(case=case, feasible=len(feasible)):
                if not feasible:
                    self.assertEqual(result["status"], "conflict")
                    self.assertFalse(result["values"])
                    continue
                fixed = {k: feasible[0][k] for k in keys if len({s[k] for s in feasible}) == 1}
                self.assertEqual({k: v["value"] for k, v in result["values"].items()}, fixed)
                self.assertEqual(result["status"], "exact" if len(fixed) == len(keys) else "partial" if fixed else "underdetermined")

class BlindedValidationHarnessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import json
        spec = importlib.util.spec_from_file_location("hsre_harness", ROOT / "scripts/validate-historical-reconstruction.py")
        cls.harness = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.harness)
        cls.fixture = json.loads((ROOT / "tests/fixtures/historical-reconstruction-source-sample.json").read_text())
        cls.sources = {s["id"]: s for s in cls.fixture["sources"]}

    def test_solver_never_receives_original_row_or_withheld_value(self):
        record = next(r for r in self.fixture["records"] if r["ecosystem"] == "NBA" and r["scope"]["season"] == "1947")
        captured = []
        def spy(variables, equations):
            captured.append((variables, equations))
            self.assertIsNone(variables["field_goals_made"]["value"])
            self.assertNotIn("observations", variables)
            self.assertTrue(all("expected" not in e for e in equations))
            return {"status": "underdetermined", "values": {}}
        result = self.harness.run_trial(record, "blind_test", ["field_goals_made"], self.sources[record["source"]], solver=spy)
        self.assertEqual(len(captured), 1)
        self.assertFalse(result["comparisons"][0]["recovered"])
        self.assertEqual(result["comparisons"][0]["expected"], record["observations"]["field_goals_made"])

    def test_adapter_null_unknown_roundtrip_keeps_review_gate(self):
        record = next(r for r in self.fixture["records"] if r["ecosystem"] == "NHL")
        problem = self.harness.build_blinded_problem(record, ["goals"], self.sources[record["source"]])
        self.assertEqual(problem["status"], "ready")
        self.assertIsNone(problem["variables"]["goals"]["value"])
        result = HSRE.solve(problem["variables"], problem["equations"])
        self.assertEqual(result["values"]["goals"]["value"], record["observations"]["goals"])
        self.assertFalse(result["values"]["goals"]["eligibleForOfficialRecords"])

    def test_source_contradictions_remain_in_raw_blinded_denominator(self):
        import copy
        fixture = copy.deepcopy(self.fixture)
        record = next(r for r in fixture["records"] if r["id"] == "NBA:1980:27900228:1610612759:76771")
        fixture["records"] = [record]
        report = self.harness.validate(fixture)
        self.assertEqual(report["acceptanceStatus"], "source_integrity_blocked")
        self.assertEqual(report["sourceIntegrity"]["conflictingSourceRecords"], 1)
        self.assertFalse(report["sourceIntegrity"]["filterAppliedToBlindedTrials"])
        self.assertEqual(report["exactRecovery"]["trials"], 4)
        self.assertGreater(report["exactRecovery"]["incorrectlyRecovered"], 0)
        self.assertTrue(report["productionIntegration"]["promotionBlocked"])

    def test_unvalidated_league_never_becomes_zero_error_success(self):
        import copy
        fixture = copy.deepcopy(self.fixture)
        fixture["records"] = [next(r for r in fixture["records"] if r["ecosystem"] == "NHL")]
        report = self.harness.validate(fixture)
        self.assertEqual(report["leagues"]["NFL"]["status"], "not_validated_with_historical_sample")
        self.assertIsNone(report["leagues"]["NFL"]["exactRecoveryPrecision"])
        self.assertIsNone(report["statisticalEstimation"]["accuracy"])
        self.assertIsNone(report["historicalCompleteness"]["percentage"])


if __name__ == "__main__":
    unittest.main()
