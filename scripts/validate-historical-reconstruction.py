#!/usr/bin/env python3
"""Leakage-controlled source-observed HSRE holdouts; never publishes candidates.

This benchmark certifies arithmetic behavior on a bounded, pinned source sample.
It does not certify archival completeness, source independence, or all eras.
"""
from __future__ import annotations

import argparse
import collections
import copy
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEAGUES = ("NFL", "NBA", "NHL", "MLB", "WNBA", "NCAAF", "NCAAB")


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ENGINE = load_module("hsre_validation_engine", ROOT / "scripts/historical-reconstruction-engine.py")
ADAPTERS = load_module("hsre_validation_adapters", ROOT / "scripts/historical-reconstruction-adapters.py")


def masks_for(record):
    """Choose masks by available category, never by correctness or target value."""
    keys = set(record["observations"])
    family = ADAPTERS.ECOSYSTEM_FAMILY[record["ecosystem"]]
    masks = []
    if family == "basketball":
        if {"points", "field_goals_made", "free_throws_made"} <= keys:
            masks.extend([("single_scoring", ["field_goals_made"]),
                          ("simultaneous_ambiguous_scoring", ["field_goals_made", "free_throws_made"])])
        if {"rebounds", "offensive_rebounds", "defensive_rebounds"} <= keys:
            masks.append(("single_rebound", ["offensive_rebounds"]))
            if "field_goals_made" in keys:
                masks.append(("simultaneous_separate_identities", ["field_goals_made", "offensive_rebounds"]))
    elif family == "hockey" and {"points", "goals", "assists"} <= keys:
        masks.extend([("single_scoring", ["goals"]), ("simultaneous_ambiguous_scoring", ["goals", "assists"])])
    elif family == "football" and {"total_kicking_points", "field_goals_made", "extra_points_made"} <= keys:
        masks.extend([("single_kicking", ["field_goals_made"]),
                      ("simultaneous_ambiguous_kicking", ["field_goals_made", "extra_points_made"])])
    elif family == "baseball" and {"plate_appearances", "at_bats", "walks", "hit_by_pitch", "sacrifice_hits", "sacrifice_flies", "interference"} <= keys:
        masks.extend([("single_plate_appearance", ["at_bats"]),
                      ("simultaneous_ambiguous_plate_appearance", ["at_bats", "walks"])])
    return masks


def build_blinded_problem(record, targets, source):
    """The solver receives no original row, withheld value, or answer metadata."""
    scope = copy.deepcopy(record["scope"])
    scope_id = scope["id"]
    targets = set(targets)
    evidence = source["sourceUrl"] + "#game=" + scope["game"] + ";team=" + scope["team"] + ";player=" + scope["entity"]
    metrics = {}
    for key, value in record["observations"].items():
        metrics[key] = {"value": None if key in targets else value,
                        "classification": "unavailable" if key in targets else "verified",
                        "definition": ADAPTERS.definition_for(record["ecosystem"], key),
                        "scope_id": scope_id, "evidence": evidence + ";field=" + key}
    rules = {key: {**copy.deepcopy(value), "scope_id": scope_id, "verified": True}
             for key, value in record.get("rules", {}).items()}
    prepared = {"ecosystem": record["ecosystem"], "scope": scope,
                "scopeVerified": True, "scopeEvidence": evidence,
                "metrics": metrics, "rules": rules}
    problem = ADAPTERS.build_problem(prepared)
    for key in targets:
        if key in problem["variables"] and problem["variables"][key].get("value") is not None:
            raise AssertionError("Withheld value leaked into solver variables")
    return problem


def run_trial(record, scenario, targets, source, solver=None):
    # Originals live only in the evaluator; prepared solver input is rebuilt.
    originals = {key: record["observations"][key] for key in targets}
    problem = build_blinded_problem(record, targets, source)
    solver = solver or ENGINE.solve
    if problem["status"] != "ready" or not set(targets) <= set(problem["variables"]):
        result = {"status": "insufficient_evidence", "values": {}}
    else:
        result = solver(problem["variables"], problem["equations"])
    observed = result.get("values", {})
    comparisons = []
    for key in targets:
        row = observed.get(key)
        recovered = row is not None
        correct = recovered and row.get("value") == originals[key]
        if recovered and (row.get("eligibleForOfficialRecords") is not False or row.get("reviewRequired") is not True):
            raise AssertionError("Reconstruction bypassed review gate")
        comparisons.append({"metric": key, "expected": originals[key],
                            "recovered": recovered, "value": row.get("value") if row else None,
                            "correct": bool(correct)})
    return {"record": record["id"], "ecosystem": record["ecosystem"], "season": record["scope"]["season"],
            "game": record["scope"]["game"], "scenario": scenario, "targets": list(targets),
            "status": result["status"], "comparisons": comparisons,
            "solverInputSha256": hashlib.sha256(json.dumps({"variables": problem["variables"], "equations": problem["equations"]}, sort_keys=True).encode()).hexdigest()}


def summarize(trials):
    comparisons = [comparison for trial in trials for comparison in trial["comparisons"]]
    recovered = sum(row["recovered"] for row in comparisons)
    correct = sum(row["correct"] for row in comparisons)
    cases = collections.Counter(trial["status"] for trial in trials)
    return {"sourceRecords": len({trial["record"] for trial in trials}),
            "sourceGames": len({trial["game"] for trial in trials}), "trials": len(trials),
            "hiddenObservations": len(comparisons), "recoveredObservations": recovered,
            "correctlyRecovered": correct, "incorrectlyRecovered": recovered - correct,
            "exactRecoveryPrecision": correct / recovered if recovered else None,
            "observationRecoveryRate": recovered / len(comparisons) if comparisons else None,
            "fullyRecoveredTrials": sum(all(c["recovered"] for c in t["comparisons"]) for t in trials),
            "statuses": dict(sorted(cases.items())),
            "seasonLabels": sorted({trial["season"] for trial in trials})}


def validate(fixture):
    sources = {source["id"]: source for source in fixture["sources"]}
    trials = []
    source_integrity = []
    for record in fixture["records"]:
        complete_problem = build_blinded_problem(record, [], sources[record["source"]])
        baseline = ENGINE.solve(complete_problem["variables"], complete_problem["equations"])
        if baseline["status"] == "conflict":
            source_integrity.append({"record": record["id"], "ecosystem": record["ecosystem"], "source": record["source"], "status": "conflicting_source_observations", "observations": copy.deepcopy(record["observations"]), "action": "quarantine; no original value is silently repaired"})
        if record["ecosystem"] not in LEAGUES:
            raise ValueError("Unexpected ecosystem in validation fixture")
        for scenario, targets in masks_for(record):
            trials.append(run_trial(record, scenario, targets, sources[record["source"]]))
    summaries = {}
    for league in LEAGUES:
        group = [trial for trial in trials if trial["ecosystem"] == league]
        summaries[league] = {"status": "source_sample_tested" if group else "not_validated_with_historical_sample",
                             **summarize(group),
                             "remainingLimitations": [challenge for challenge in fixture.get("coverageChallenges", []) if challenge["ecosystem"] == league]}
    report = {"schema": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
              "benchmarkType": fixture["fixtureClass"], "acceptanceStatus": "bounded_sample_validated",
              "policy": fixture["policy"], "selection": fixture["selection"],
              "exactRecovery": summarize(trials), "leagues": summaries,
              "sourceIntegrity": {"selectedSourceRecords": len(fixture["records"]), "conflictingSourceRecords": len(source_integrity), "conflicts": source_integrity, "filterAppliedToBlindedTrials": False, "policy": "Raw blinded results include every selected row; source contradictions are diagnosed separately and never filtered to inflate accuracy."},
              "statisticalEstimation": {"status": "not_evaluated_by_exact_solver_benchmark", "accuracy": None},
              "historicalCompleteness": {"status": "not_established", "percentage": None},
              "productionIntegration": {"status": "not_performed_by_validation", "officialObservationsAdded": 0, "promotionBlocked": True},
              "limitations": [
                  "The fixture is a bounded, identifier-selected sample, not a random sample of all surviving historical games.",
                  "Matches demonstrate exact arithmetic recovery against source-observed archive values, not independent authentication of original documents.",
                  "No ground-truth target or target-derived total is passed to the solver. Identity constants and separately recorded component totals remain available.",
                  "Selection requires source-observed integer fields; source rows are not filtered by whether their arithmetic will pass.",
                  "Ambiguous simultaneous masks intentionally reduce recovery. An unresolved target is not an incorrect estimate.",
                  "NFL historical blinded recovery and WNBA inaugural-season recovery remain unvalidated. All-seven-sport historical validation is incomplete.",
                  "Rule metadata is explicit per fixture scope; broad automatic historical-era defaults are not enabled.",
                  "Estimated values and exact reconstruction errors require separate evaluations; this report measures no statistical-estimate accuracy.",
                  "No reconstructed candidate enters official totals, franchise records or leaderboards through this benchmark."],
              "sources": fixture["sources"], "trials": trials}
    if report["exactRecovery"]["incorrectlyRecovered"]:
        affected_records = {row["record"] for row in source_integrity}
        mismatch_records = {trial["record"] for trial in trials if any(c["recovered"] and not c["correct"] for c in trial["comparisons"])}
        report["acceptanceStatus"] = "source_integrity_blocked" if mismatch_records <= affected_records else "failed_incorrect_recovery"
        report["limitations"].insert(0, "Raw blinded agreement is below 100%; the source sample contains contradictory observed fields. Source quality must be reviewed before production promotion; no passing historical-validation claim is made.")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", type=Path, default=ROOT / "tests/fixtures/historical-reconstruction-source-sample.json")
    parser.add_argument("--output", type=Path, default=ROOT / "historical-data/reconstruction/validation-report.json")
    args = parser.parse_args()
    fixture_bytes = args.fixtures.read_bytes()
    fixture = json.loads(fixture_bytes)
    if fixture.get("fixtureClass") != "historical_source_observed":
        raise ValueError("Synthetic data must not be labeled historical validation")
    report = validate(fixture)
    report["fixtureSha256"] = hashlib.sha256(fixture_bytes).hexdigest()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n")
    print(json.dumps({"acceptanceStatus": report["acceptanceStatus"], "exactRecovery": report["exactRecovery"],
                      "leagues": {league: {k: value[k] for k in ("status", "sourceRecords", "trials", "recoveredObservations", "incorrectlyRecovered")} for league, value in report["leagues"].items()}}, indent=2))
    if report["acceptanceStatus"] in {"failed_incorrect_recovery", "source_integrity_blocked"}:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
