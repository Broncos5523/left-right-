#!/usr/bin/env python3
"""Audit complete exact identities and quarantine contradictions without corrections.

Inputs may be canonical HSRE fixture JSON/JSONL or NBA gamebook shards. Shards
are read one at a time; sparse contradiction records stream directly to JSONL.
No successful identity establishes primary-source verification or full coverage.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import importlib.util
import json
from pathlib import Path

_MODULE_PATH = Path(__file__).with_name("historical-reconstruction-adapters.py")
_SPEC = importlib.util.spec_from_file_location("hsre_consistency_adapters", _MODULE_PATH)
A = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(A)


def basketball_rebound_conflicts(stats):
    """Return a disputed group; arithmetic cannot identify which field is wrong.

    Short keys match existing NBA gamebooks. Null or absent values do not prove
    any contradiction and remain unavailable. Raw data are never modified.
    """
    keys = ("reb", "oreb", "dreb")
    values = [stats.get(k) for k in keys]
    if not all(type(v) is int for v in values):
        return []
    residual = values[0] - values[1] - values[2]
    if not residual and all(v >= 0 for v in values):
        return []
    return [{"identity": "basketball.player_rebounds", "metrics": list(keys),
             "classification": "conflicting", "observedValues": dict(zip(keys, values)),
             "residual": residual, "reason": "nonnegative_count_violation" if any(v < 0 for v in values) else "additive_identity_contradiction",
             "correctedValue": None, "reconstructionEligible": False,
             "recovery": "consult_independent_source_for_disputed_group"}]


def audit_record(record):
    """Check all fully observed adapter identities before any value is hidden."""
    if not isinstance(record, dict):
        return {"status": "pending_verification", "conflicts": [], "quarantinedMetrics": [],
                "reconstructionEligible": False, "checkedIdentities": 0,
                "reason": "invalid_record"}
    data = dict(record)
    scope = record.get("scope", {})
    observations = record.get("observations", {})
    if "metrics" not in data and isinstance(observations, dict):
        data["metrics"] = {}
        for metric, value in observations.items():
            try:
                definition = A.definition_for(record.get("ecosystem", ""), metric)
            except KeyError:
                continue
            data["metrics"][metric] = {"value": value, "definition": definition,
                "scope_id": scope.get("id"), "evidence": f'{record.get("source", "source")}:row:{record.get("id", scope.get("id"))}:{metric}',
                "classification": "verified" if value is not None else "unavailable"}
        # These flags apply only to the fixture's accounting scope; they do not
        # authenticate historical truth. Provenance remains source-observed.
        data["scopeVerified"] = record.get("scopeVerified", scope.get("identityVerified") is True)
        data["scopeEvidence"] = record.get("scopeEvidence") or f'{record.get("source", "source")}#accounting-scope:{scope.get("id")}'
        rules = record.get("rules", {})
        data["rules"] = {name: {**rule, "scope_id": rule.get("scope_id", scope.get("id")), "verified": rule.get("verified", True)}
                         for name, rule in rules.items() if isinstance(rule, dict) and A._evidence(rule.get("evidence"))}
    problem = A.build_problem(data)
    conflicts = []
    checked = 0
    for key, variable in problem["variables"].items():
        value = variable.get("value")
        if value is not None and ((variable.get("lower") is not None and value < variable["lower"])
                                  or (variable.get("upper") is not None and value > variable["upper"])):
            conflicts.append({"identity": "metric.documented_bounds", "metrics": [key],
                "classification": "conflicting", "observedValues": {key: value},
                "residual": None, "reason": "documented_count_bounds_violation",
                "evidence": variable["evidence"], "correctedValue": None,
                "reconstructionEligible": False, "recovery": "consult_independent_source_for_disputed_group"})
    for equation in problem["equations"]:
        terms = equation["terms"]
        if any(problem["variables"][key].get("value") is None for key in terms):
            continue
        checked += 1
        residual = sum(coef * problem["variables"][key]["value"] for key, coef in terms.items()) - equation["total"]
        if residual:
            conflicts.append({"identity": equation.get("id"), "metrics": sorted(terms),
                "classification": "conflicting", "observedValues": {key: problem["variables"][key]["value"] for key in terms},
                "residual": residual, "reason": "additive_identity_contradiction",
                "evidence": equation["evidence"], "correctedValue": None,
                "reconstructionEligible": False, "recovery": "consult_independent_source_for_disputed_group"})
    quarantined = sorted({key for issue in conflicts for key in issue["metrics"]})
    status = "conflicting" if conflicts else "consistent_observed_identities" if checked else "pending_verification"
    return {"id": record.get("id", scope.get("id")), "ecosystem": record.get("ecosystem"),
            "source": record.get("source"), "scope": scope, "status": status,
            "checkedIdentities": checked, "conflicts": conflicts, "quarantinedMetrics": quarantined,
            "reconstructionEligible": bool(checked and not conflicts), "correctedValue": None,
            "unavailableMetrics": sorted(key for key, obs in data.get("metrics", {}).items() if obs.get("value") is None),
            "untestableIdentities": problem["refused"],
            "verificationLimit": "Arithmetic consistency is not independent historical source verification."}


def nba_gamebook_records(data, source):
    """Bounded parser for individual rebound checks; no scoring-era inference."""
    columns = data.get("playerColumns", [])
    game_columns = data.get("gameColumns", [])
    required = {"playerId", "teamId", "reb", "oreb", "dreb"}
    if not required <= set(columns) or not {"id", "phase"} <= set(game_columns):
        raise ValueError("unsupported NBA gamebook columns")
    for item in data["games"]:
        game = dict(zip(game_columns, item["game"]))
        phase = {"REG": "regular", "POST": "postseason"}.get(game["phase"])
        if phase is None:
            raise ValueError("unclassified game phase")
        for row in item["players"]:
            if len(row) != len(columns):
                raise ValueError("wrong player row length")
            stats = dict(zip(columns, row))
            scope_id = f'NBA:{data["year"]}:{game["id"]}:{stats["teamId"]}:{stats["playerId"]}'
            yield {"id": scope_id, "ecosystem": "NBA", "source": source,
                   "scope": {"id": scope_id, "league": "NBA", "season": str(data["year"]),
                     "game": str(game["id"]), "team": str(stats["teamId"]), "entity": str(stats["playerId"]),
                     "entity_type": "player", "phase": phase, "segment": "game", "identityVerified": True},
                   "observations": {"rebounds": stats["reb"], "offensive_rebounds": stats["oreb"], "defensive_rebounds": stats["dreb"]},
                   "rules": {}}


def records_from_file(path, format_name, source):
    if format_name == "jsonl" or path.suffix == ".jsonl":
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                if line.strip():
                    yield json.loads(line)
        return
    data = json.loads(path.read_text())
    if format_name == "nba-gamebook" or (isinstance(data, dict) and "playerColumns" in data and "games" in data):
        yield from nba_gamebook_records(data, source)
    elif isinstance(data, dict) and isinstance(data.get("records"), list):
        yield from data["records"]
    elif isinstance(data, list):
        yield from data
    else:
        yield data


def file_sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def audit_files(paths, quarantine_path, *, format_name="auto", source_path=None, max_rows=None):
    counts = collections.Counter()
    by_ecosystem = collections.defaultdict(collections.Counter)
    sources = []
    quarantine_path.parent.mkdir(parents=True, exist_ok=True)
    truncated = False
    with quarantine_path.open("w", encoding="utf-8") as output:
        for path in paths:
            source = source_path or str(path)
            sources.append({"path": source, "sha256": file_sha256(path)})
            for record in records_from_file(path, format_name, source):
                if max_rows is not None and counts["recordsInspected"] >= max_rows:
                    truncated = True
                    break
                finding = audit_record(record)
                counts["recordsInspected"] += 1
                league = by_ecosystem[finding.get("ecosystem") or "unknown"]
                league["recordsInspected"] += 1
                counts["checkedIdentities"] += finding["checkedIdentities"]
                league["checkedIdentities"] += finding["checkedIdentities"]
                counts[finding["status"]] += 1
                league[finding["status"]] += 1
                counts["unavailableMetricSlots"] += len(finding["unavailableMetrics"])
                league["unavailableMetricSlots"] += len(finding["unavailableMetrics"])
                counts["quarantinedMetricSlots"] += len(finding["quarantinedMetrics"])
                league["quarantinedMetricSlots"] += len(finding["quarantinedMetrics"])
                if finding["conflicts"]:
                    quarantine = {"recordId": finding["id"], "ecosystem": finding["ecosystem"],
                        "source": finding["source"], "scopeId": finding["scope"]["id"],
                        "classification": "conflicting", "metrics": finding["quarantinedMetrics"],
                        "recoveryStatus": "pending_independent_verification", "gapCategory": "conflicting_statistical_fields",
                        "contradictions": [{key: issue[key] for key in ("identity", "observedValues", "residual", "reason")}
                                           for issue in finding["conflicts"]],
                        "reconstructionEligible": False, "correctedValue": None}
                    output.write(json.dumps(quarantine, sort_keys=True, separators=(",", ":")) + "\n")
            if truncated:
                break
    return {"schemaVersion": 1, "scope": "explicit_input_files_only", "completeArchiveAudit": False,
            "sources": sources, "counts": dict(counts), "byEcosystem": {k: dict(v) for k, v in sorted(by_ecosystem.items())},
            "truncated": truncated, "quarantinePath": str(quarantine_path),
            "rawValuesModified": False, "correctedValues": 0,
            "policy": "All original values retained. Contradictory groups are disputed, not individually corrected. Exclude affected metrics from verified aggregates and whole conflicted rows from blinded reconstruction. Consistency does not establish historical truth; missing and untested identities remain gaps."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, nargs="+")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--quarantine", type=Path, required=True)
    parser.add_argument("--format", choices=("auto", "jsonl", "nba-gamebook"), default="auto")
    parser.add_argument("--source-path")
    parser.add_argument("--max-rows", type=int)
    args = parser.parse_args()
    if args.max_rows is not None and args.max_rows < 1:
        parser.error("--max-rows must be positive")
    report = audit_files(args.inputs, args.quarantine, format_name=args.format,
                         source_path=args.source_path, max_rows=args.max_rows)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["counts"], sort_keys=True))


if __name__ == "__main__":
    main()
