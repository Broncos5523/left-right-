#!/usr/bin/env python3
"""Conservative, separate empirical historical estimates; never official facts.

This descriptive baseline deliberately makes no claim that an empirical range
is a calibrated prediction interval. It does not create HSRE solver inputs or
write to verified statistical observations.
"""
import argparse
from collections import Counter
from datetime import date
import hashlib
import json
import math
from pathlib import Path
from statistics import median


MODEL_VERSION = "same-entity-prior-game-empirical-v1"
COMPARABILITY_FIELDS = (
    "ecosystem", "league", "entity_type", "entity_id", "team_id", "metric_id",
    "definition_id", "phase", "era_id", "segment",
)
TEXT_FIELDS = ("observation_id", "game_id", "game_date") + COMPARABILITY_FIELDS
MINIMUM_SAMPLES = 20


def _has_evidence(value):
    return (isinstance(value, list) and bool(value) and
            all(isinstance(v, str) and bool(v.strip()) for v in value))


def _valid_context(record):
    if not isinstance(record, dict):
        return False
    if any(not isinstance(record.get(k), str) or not record[k].strip() for k in TEXT_FIELDS):
        return False
    if (record["entity_type"] not in ("player", "team") or record["segment"] != "game" or
            record["phase"] in ("unknown", "mixed") or record["era_id"] in ("unknown", "all") or
            record.get("participation_verified") is not True or not _has_evidence(record.get("evidence"))):
        return False
    try:
        parsed = date.fromisoformat(record["game_date"])
    except ValueError:
        return False
    return parsed.isoformat() == record["game_date"]


def _valid_source(record):
    value = record.get("value") if isinstance(record, dict) else None
    return (_valid_context(record) and record.get("classification") == "verified" and
            record.get("review_status") == "approved" and type(value) in (int, float) and
            math.isfinite(value))


def _hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     allow_nan=False).encode()).hexdigest()


def _quantile(values, fraction):
    """Linear interpolation over sorted observations, including signed values."""
    location = (len(values) - 1) * fraction
    lower = math.floor(location)
    upper = math.ceil(location)
    return values[lower] + (values[upper] - values[lower]) * (location - lower)


def estimate(target, samples, *, min_samples=MINIMUM_SAMPLES):
    """Describe comparable *prior* observations for one explicitly scoped target.

    Target uses the context fields in TEXT_FIELDS, explicit evidence and verified
    participation. It must omit value. Samples additionally require value,
    classification='verified' and review_status='approved'. Context matching is
    exact: no silent pooling of eras, players, franchises, phases or definitions.
    At least 20 distinct prior games are required; this minimum cannot be lowered.
    """
    if type(min_samples) is not int or min_samples < MINIMUM_SAMPLES:
        raise ValueError(f"min_samples must be an integer >= {MINIMUM_SAMPLES}")
    if not isinstance(samples, list):
        raise ValueError("samples must be a list")
    base = {"modelVersion": MODEL_VERSION, "eligibleForOfficialRecords": False,
            "eligibleForExactReconstruction": False, "reviewRequired": True}

    def unavailable(reason, **extra):
        return {**base, "status": "unavailable", "classification": "unavailable",
                "reason": reason, **extra}

    if not _valid_context(target):
        return unavailable("unverified_or_incomplete_target_context")
    if "value" in target:
        return unavailable("target_value_present_data_leakage")
    excluded = Counter()
    by_observation = {}
    by_game = {}
    accepted = []
    for sample in samples:
        if not _valid_source(sample):
            excluded["unverified_or_invalid_source"] += 1
            continue
        if (sample["observation_id"] == target["observation_id"] or
                sample["game_id"] == target["game_id"]):
            excluded["target_game_or_observation"] += 1
            continue
        if any(sample[k] != target[k] for k in COMPARABILITY_FIELDS):
            excluded["incomparable_context"] += 1
            continue
        if sample["game_date"] >= target["game_date"]:
            excluded["not_strictly_prior_date"] += 1
            continue
        oid, gid = sample["observation_id"], sample["game_id"]
        if oid in by_observation:
            if by_observation[oid] != sample:
                return unavailable("conflicting_duplicate_observation_id", observationId=oid)
            excluded["duplicate_observation"] += 1
            continue
        if gid in by_game:
            # Multiple source aliases for one game cannot inflate the sample.
            if by_game[gid]["value"] != sample["value"]:
                return unavailable("conflicting_values_for_same_game", gameId=gid)
            excluded["duplicate_game"] += 1
            by_observation[oid] = sample
            continue
        by_observation[oid] = sample
        by_game[gid] = sample
        accepted.append({k: sample[k] for k in TEXT_FIELDS + ("value", "evidence", "classification", "review_status")})
    if len(accepted) < min_samples:
        return unavailable("insufficient_comparable_prior_games", sampleGames=len(accepted),
                           requiredGames=min_samples, excluded=dict(sorted(excluded.items())))
    accepted.sort(key=lambda row: (row["game_date"], row["game_id"], row["observation_id"]))
    values = sorted(row["value"] for row in accepted)
    context = {k: target[k] for k in TEXT_FIELDS + ("evidence", "participation_verified")}
    evidence = list(dict.fromkeys(ref for row in accepted for ref in row["evidence"]))
    return {**base, "status": "estimated", "classification": "ai_estimated",
            "target": context, "estimatedValue": median(values),
            "lowerBound": _quantile(values, 0.1), "upperBound": _quantile(values, 0.9),
            "rangeInterpretation": "Descriptive 10th–90th percentiles of comparable prior games; not a calibrated prediction interval or mathematical bound.",
            "sampleGames": len(accepted), "sampleFirstDate": accepted[0]["game_date"],
            "sampleLastDate": accepted[-1]["game_date"], "excluded": dict(sorted(excluded.items())),
            "trainingObservationIds": [row["observation_id"] for row in accepted],
            "evidence": evidence, "inputSha256": _hash({"target": context, "samples": accepted}),
            "limitations": ["Same entity, team, era and statistical definition only.",
                            "No adjustment for opponent, opportunity, injuries, lineup or schedule.",
                            "Estimated values and descriptive ranges are analytical outputs, never recovered historical facts."]}


def validate_holdouts(records, *, min_samples=MINIMUM_SAMPLES):
    """Chronological blinded estimate evaluation, distinct from exact recovery.

    Every held-out target value is removed before estimate() receives it. Training
    uses only distinct earlier dates. Caller-provided evidence is retained, so the
    report does not assert an external audit or comprehensive historical coverage.
    """
    if not isinstance(records, list):
        raise ValueError("records must be a list")
    if type(min_samples) is not int or min_samples < MINIMUM_SAMPLES:
        raise ValueError(f"min_samples must be an integer >= {MINIMUM_SAMPLES}")
    # Validation denominators count distinct game/context targets, not source
    # observations. Conflicting truths cannot form a legitimate holdout set.
    source_rows = [r for r in records if _valid_source(r)]
    by_observation, by_target = {}, {}
    for record in source_rows:
        oid = record["observation_id"]
        if oid in by_observation and by_observation[oid] != record:
            raise ValueError("conflicting duplicate observation in validation corpus")
        by_observation[oid] = record
        key = tuple(record[k] for k in COMPARABILITY_FIELDS + ("game_id",))
        if key in by_target:
            if (by_target[key]["value"] != record["value"] or
                    by_target[key]["game_date"] != record["game_date"]):
                raise ValueError("conflicting duplicate game target in validation corpus")
            continue
        by_target[key] = record
    valid = list(by_target.values())
    cases = []
    unavailable = Counter()
    for original in sorted(valid, key=lambda r: (r["game_date"], r["observation_id"])):
        target = {k: original[k] for k in TEXT_FIELDS + ("evidence", "participation_verified")}
        training = [r for r in valid if r["observation_id"] != original["observation_id"] and
                    r["game_id"] != original["game_id"] and r["game_date"] < original["game_date"]]
        result = estimate(target, training, min_samples=min_samples)
        if result["status"] != "estimated":
            unavailable[result["reason"]] += 1
            continue
        truth = original["value"]
        error = result["estimatedValue"] - truth
        cases.append({"observationId": original["observation_id"], "actual": truth,
                      "estimated": result["estimatedValue"], "absoluteError": abs(error),
                      "squaredError": error * error, "signedError": error,
                      "inDescriptiveRange": result["lowerBound"] <= truth <= result["upperBound"],
                      "trainingGames": result["sampleGames"], "inputSha256": result["inputSha256"]})
    n = len(cases)
    return {"schema": 1, "validationType": "chronological_statistical_estimates",
            "modelVersion": MODEL_VERSION, "suppliedRecords": len(records),
            "verifiedContextRecords": len(valid), "estimatedHoldouts": n,
            "duplicateSourceRowsExcluded": len(source_rows) - len(valid),
            "unavailableHoldouts": dict(sorted(unavailable.items())),
            "meanAbsoluteError": sum(c["absoluteError"] for c in cases) / n if n else None,
            "rootMeanSquaredError": math.sqrt(sum(c["squaredError"] for c in cases) / n) if n else None,
            "meanSignedError": sum(c["signedError"] for c in cases) / n if n else None,
            "descriptiveRangeCoverage": sum(c["inDescriptiveRange"] for c in cases) / n if n else None,
            "exactRecoveryAccuracy": None,
            "limitations": "Estimate errors only; no exact-recovery or calibrated-interval claim. Source context and review labels are caller-provided and require an external evidence audit.",
            "cases": cases}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--validate-holdouts", action="store_true")
    parser.add_argument("--min-samples", type=int, default=MINIMUM_SAMPLES)
    args = parser.parse_args()
    payload = json.loads(args.input.read_text())
    result = (validate_holdouts(payload["records"], min_samples=args.min_samples) if args.validate_holdouts
              else estimate(payload["target"], payload["samples"], min_samples=args.min_samples))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
