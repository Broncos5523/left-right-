#!/usr/bin/env python3
"""Narrow NFL source-observed interception bound benchmark; no production writes.

Only ATT=COMP>0 qualifies. This proves a zero interception upper bound, not
nonzero interception recovery, a complete NFL box score, or all-era validation.
"""
from __future__ import annotations

import argparse
import copy
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("hsre_nfl_bounds", ROOT / "scripts/historical-reconstruction-engine.py")
ENGINE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ENGINE)
AUXILIARY = "__aux_noncompleted_nonintercepted_attempts"
DEFINITIONS = {
    "attempts": "nfl.player.official_pass_attempts",
    "completions": "nfl.player.official_completed_passes",
    "passing_interceptions": "nfl.player.official_interceptions_thrown",
}


def evidence_valid(value):
    return (isinstance(value, str) and bool(value.strip())) or (
        isinstance(value, list) and bool(value) and all(isinstance(s, str) and s.strip() for s in value))


def qualifies(record):
    """Eligibility deliberately does not inspect the withheld target value."""
    observations = record.get("observations", {})
    attempts = observations.get("attempts", {}).get("value")
    completions = observations.get("completions", {}).get("value")
    return type(attempts) is int and type(completions) is int and attempts > 0 and attempts == completions


def scope_valid(record, rules):
    scope = record.get("scope", {})
    if (record.get("scopeVerified") is not True or scope.get("identityVerified") is not True
            or scope.get("league") != "NFL" or scope.get("season") != "1999"
            or scope.get("phase") not in {"regular", "postseason"}
            or any(not isinstance(scope.get(k), str) or not scope[k] for k in ("id", "game", "team", "player"))
            or record.get("id") != scope.get("id") or not evidence_valid(record.get("scopeEvidence"))):
        return False
    return (rules.get("verified") is True and rules.get("definitionsMatch") is True
            and rules.get("league") == "NFL" and rules.get("id") == "nfl.official_attempt_outcomes_bound"
            and evidence_valid(rules.get("evidence")))


def build_problem(record, rules):
    """Ignore the target value. The residual is a mathematical slack, not data."""
    refused = {"status": "insufficient_evidence", "variables": {}, "equations": []}
    if not qualifies(record) or not scope_valid(record, rules):
        return refused
    scope = record["scope"]
    observations = record.get("observations", {})
    for key, definition in DEFINITIONS.items():
        obs = observations.get(key, {})
        if (obs.get("definition") != definition or obs.get("scope_id") != scope["id"]
                or not evidence_valid(obs.get("evidence"))):
            return refused
        # Only ATT and COMP are source inputs. Target truth stays in evaluator.
        if key != "passing_interceptions" and (obs.get("classification") != "verified" or type(obs.get("value")) is not int):
            return refused
    variables = {key: {"value": observations[key]["value"], "lower": 0,
                       "eligible": True, "evidence": observations[key]["evidence"],
                       "classification": "verified"} for key in ("attempts", "completions")}
    variables["passing_interceptions"] = {"value": None, "lower": 0, "eligible": True,
                                           "classification": "unavailable", "evidence": observations["passing_interceptions"]["evidence"]}
    variables[AUXILIARY] = {"value": None, "lower": 0, "eligible": True,
                            "classification": "unavailable", "role": "mathematical_auxiliary",
                            "exportAsObservation": False, "evidence": rules["evidence"]}
    rule_evidence = rules["evidence"] if isinstance(rules["evidence"], list) else [rules["evidence"]]
    equation = {"terms": {"attempts": 1, "completions": -1, "passing_interceptions": -1, AUXILIARY: -1},
                "total": 0, "scopeVerified": True, "classification": "verified",
                "evidence": [record["scopeEvidence"], *rule_evidence]}
    return {"status": "ready", "variables": variables, "equations": [equation]}


def observed_conflicts(record):
    values = {key: record.get("observations", {}).get(key, {}).get("value") for key in DEFINITIONS}
    if not all(type(v) is int for v in values.values()):
        return []
    a, c, i = (values[k] for k in ("attempts", "completions", "passing_interceptions"))
    if 0 <= c <= a and 0 <= i <= a - c:
        return []
    return [{"record": record["id"], "source": record.get("source"),
             "status": "conflicting_source_observations", "observedValues": values,
             "action": "quarantine; no guessed repair"}]


def run_trial(record, rules, solver=None):
    expected = copy.deepcopy(record.get("observations", {}).get("passing_interceptions", {}))
    problem = build_problem(record, rules)
    solver = solver or ENGINE.solve
    result = solver(problem["variables"], problem["equations"]) if problem["status"] == "ready" else {"status": "insufficient_evidence", "values": {}}
    candidate = result.get("values", {}).get("passing_interceptions")
    reviewed_source_target = expected.get("classification") == "verified" and type(expected.get("value")) is int
    if candidate is not None and (candidate.get("eligibleForOfficialRecords") is not False or candidate.get("reviewRequired") is not True):
        raise AssertionError("Candidate bypassed review gate")
    return {"record": record["id"], "name": record.get("name"), "source": record.get("source"),
            "attempts": record["observations"]["attempts"]["value"], "completions": record["observations"]["completions"]["value"],
            "target": "passing_interceptions", "status": result["status"],
            "sourceTargetObserved": reviewed_source_target,
            "expected": expected.get("value") if reviewed_source_target else None,
            "recovered": candidate is not None, "value": candidate.get("value") if candidate else None,
            "matchesSourceTarget": bool(reviewed_source_target and candidate is not None and candidate["value"] == expected["value"]),
            "auxiliaryExportedAsObservation": False, "eligibleForOfficialRecords": False,
            "solverInputSha256": hashlib.sha256(json.dumps({"variables": problem["variables"], "equations": problem["equations"]}, sort_keys=True).encode()).hexdigest()}


def validate(fixture):
    if fixture.get("fixtureClass") != "historical_source_observed_narrow_bounds":
        raise ValueError("Wrong fixture class; synthetic cases are not historical coverage")
    sources = fixture["sources"]
    paths = [s["path"] for s in sources]
    if not sources or len(sources) > 32 or paths != sorted(paths) or len(set(paths)) != len(paths):
        raise ValueError("Experiment must preserve a maximum32-file sorted source selection")
    source_ids = {s["id"] for s in sources}
    if len(source_ids) != len(sources) or any(r.get("source") not in source_ids for r in fixture["records"]):
        raise ValueError("Invalid source references")
    if len({r["id"] for r in fixture["records"]}) != len(fixture["records"]):
        raise ValueError("Duplicate player-game identity")
    if len(fixture["records"]) != sum(s["passers"] for s in sources):
        raise ValueError("Positive-attempt source denominator changed")
    qualifiers = [record for record in fixture["records"] if qualifies(record)]
    conflicts = [c for record in fixture["records"] for c in observed_conflicts(record)]
    outside_conflicts = [c for source in sources for c in source.get("sourceConflicts", []) if c.get("ATT", 0) <= 0]
    trials = [run_trial(record, fixture["rules"]) for record in qualifiers]
    observed = [trial for trial in trials if trial["sourceTargetObserved"]]
    recovered = sum(trial["recovered"] for trial in observed)
    correct = sum(trial["matchesSourceTarget"] for trial in observed)
    status = "narrow_bounds_sample_validated"
    if not qualifiers:
        status = "no_eligible_sample"
    elif conflicts or outside_conflicts or recovered != correct:
        status = "source_integrity_blocked" if conflicts or outside_conflicts else "failed_incorrect_recovery"
    elif len(observed) != len(trials) or recovered != len(trials):
        status = "historical_target_verification_pending"
    return {"schema": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
            "experiment": fixture["experiment"], "acceptanceStatus": status,
            "scope": "NFL1999 recorded positive-attempt perfect-completion interception-zero bound only",
            "sourceSelection": fixture["selection"], "inspection": fixture["inspection"],
            "positiveAttemptRows": len(fixture["records"]), "qualifyingRows": len(qualifiers),
            "qualifyingFractionAmongPositiveAttemptRows": len(qualifiers) / len(fixture["records"]) if fixture["records"] else None,
            "exactRecovery": {"observedTargets": len(observed), "recoveredTargets": recovered,
                               "matchingTargets": correct, "mismatchingTargets": recovered - correct,
                               "sourceAgreementPrecisionWithinQualifyingSubset": correct / recovered if recovered else None,
                               "qualifyingSubsetRecoveryRate": recovered / len(observed) if observed else None},
            "sourceIntegrity": {"conflictingRetainedPositiveAttemptRows": len(conflicts), "conflicts": conflicts,
                                "filterByHiddenTargetApplied": False, "inspectionConflictsOutsidePositiveAttemptRows": outside_conflicts},
            "auxiliaryPolicy": "Residual is mathematical auxiliary only; it is never imported or counted as an observed incompletion statistic.",
            "productionIntegration": {"officialObservationsAdded": 0, "productionPromotionAuthorized": False},
            "overallNFLRecoveryRate": None, "allSevenSportHistoricalValidationComplete": False,
            "mainHistoricalBenchmarkChanged": False, "nbaSourceIntegrityBlockResolved": False,
            "limitations": fixture["limitations"], "rules": fixture["rules"], "sources": sources, "trials": trials}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", type=Path, default=ROOT / "tests/fixtures/historical-nfl-bounds-sample.json")
    parser.add_argument("--output", type=Path, default=ROOT / "historical-data/reconstruction/nfl-bounds-validation-report.json")
    args = parser.parse_args()
    raw = args.fixtures.read_bytes()
    report = validate(json.loads(raw))
    report["fixtureSha256"] = hashlib.sha256(raw).hexdigest()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(json.dumps({k: report[k] for k in ("acceptanceStatus", "positiveAttemptRows", "qualifyingRows", "exactRecovery", "allSevenSportHistoricalValidationComplete")}, indent=2))
    if report["acceptanceStatus"] != "narrow_bounds_sample_validated":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
