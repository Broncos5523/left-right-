#!/usr/bin/env python3
"""Evidence-gated, league-specific equation adapters for HSRE.

No era or participation assumptions are inferred from an ecosystem name or year.
This is a bootstrap registry of exact integer identities, not a full stat catalog.
The adapter never runs review or promotes reconstructed candidates to records.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ECOSYSTEM_FAMILY = {
    "NFL": "football", "NCAAF": "football", "NBA": "basketball",
    "WNBA": "basketball", "NCAAB": "basketball", "NHL": "hockey", "MLB": "baseball",
}
# Predecessor leagues retain their own league IDs within a parent ecosystem.
ALLOWED_LEAGUES = {
    "NFL": {"NFL", "AFL", "AAFC", "APFA"}, "NCAAF": {"NCAAF"},
    "NBA": {"NBA", "ABA", "BAA"}, "WNBA": {"WNBA"}, "NCAAB": {"NCAAB"},
    "NHL": {"NHL", "WHA"},
    "MLB": {"MLB", "NA", "AA", "UA", "PL", "FL", "NNL", "ECL", "ANL", "NSL", "NAL", "EWL"},
}
PHASES = {"regular", "postseason", "preseason", "exhibition", "allstar"}
SCOPE_FIELDS = ("id", "league", "season", "phase", "game", "team", "entity", "entity_type", "segment")


def _spec(definition, label, unit="count", lower=0, entities=("player", "team")):
    return {"definition": definition, "label": label, "unit": unit, "lower": lower,
            "aggregation": "sum", "entities": list(entities), "tracking_era": "source_attestation_required"}


METRIC_DEFINITIONS = {
    "basketball": {
        "points": _spec("basketball.scoring_points", "Points", "points"),
        "field_goals_made": _spec("basketball.field_goals_made_including_threes", "Field goals made"),
        "three_pointers_made": _spec("basketball.three_point_field_goals_made", "Three-point field goals made"),
        "free_throws_made": _spec("basketball.one_point_free_throws_made", "Free throws made"),
        "offensive_rebounds": _spec("basketball.player_offensive_rebounds", "Player offensive rebounds", entities=("player",)),
        "defensive_rebounds": _spec("basketball.player_defensive_rebounds", "Player defensive rebounds", entities=("player",)),
        "rebounds": _spec("basketball.player_total_rebounds", "Player total rebounds", entities=("player",)),
    },
    "hockey": {
        "goals": _spec("hockey.player_goals_excluding_shootout", "Player goals", entities=("player",)),
        "assists": _spec("hockey.player_assists_excluding_shootout", "Player assists", entities=("player",)),
        "points": _spec("hockey.player_scoring_points", "Player scoring points", "points", entities=("player",)),
        "shots_against": _spec("hockey.goalie_shots_against_excluding_shootout_and_empty_net", "Goalie shots against", entities=("goalie",)),
        "saves": _spec("hockey.goalie_saves_excluding_shootout", "Goalie saves", entities=("goalie",)),
        "goals_against": _spec("hockey.goalie_goals_against_excluding_shootout_and_empty_net", "Goalie goals against", entities=("goalie",)),
        "plus_minus": _spec("hockey.player_plus_minus", "Plus-minus", "goals", lower=None, entities=("player",)),
    },
    "football": {
        "passing_yards": _spec("football.scope_defined_passing_yards", "Passing yards", "yards", lower=None),
        "rushing_yards": _spec("football.scope_defined_rushing_yards", "Rushing yards", "yards", lower=None),
        "total_offense": _spec("football.scope_defined_total_offense_yards", "Total offense", "yards", lower=None),
        "points": _spec("football.team_scoring_points", "Team points", "points", entities=("team",)),
        "touchdowns": _spec("football.team_total_touchdowns", "Total team touchdowns", entities=("team",)),
        "field_goals_made": _spec("football.field_goals_made", "Field goals made"),
        "extra_points_made": _spec("football.extra_point_kicks_made", "Extra point kicks made"),
        "two_point_conversions": _spec("football.team_two_point_conversions", "Two-point conversions", entities=("team",)),
        "safeties": _spec("football.team_safeties_scored", "Safeties scored", entities=("team",)),
        "one_point_safeties": _spec("football.team_one_point_safeties_scored", "One-point safeties", entities=("team",)),
        "defensive_conversions": _spec("football.team_defensive_conversion_returns_scored", "Defensive conversion returns", entities=("team",)),
        "total_kicking_points": _spec("football.player_field_goal_and_pat_points", "Kicking points", "points", entities=("player",)),
    },
    "baseball": {
        "plate_appearances": _spec("baseball.completed_plate_appearances", "Plate appearances"),
        "at_bats": _spec("baseball.at_bats", "At bats"),
        "walks": _spec("baseball.walks_including_intentional", "Walks including intentional"),
        "hit_by_pitch": _spec("baseball.batter_hit_by_pitch", "Hit by pitch"),
        "sacrifice_hits": _spec("baseball.sacrifice_hits_excluding_sacrifice_flies", "Sacrifice hits excluding sacrifice flies"),
        "sacrifice_flies": _spec("baseball.sacrifice_flies_excluding_sacrifice_hits", "Sacrifice flies"),
        "interference": _spec("baseball.interference_reaches_without_at_bat", "Interference reaches without at bat"),
        "hits": _spec("baseball.hits_excluding_walks_and_errors", "Hits"),
        "singles": _spec("baseball.one_base_hits_excluding_walks", "Singles"),
        "doubles": _spec("baseball.two_base_hits", "Doubles"),
        "triples": _spec("baseball.three_base_hits", "Triples"),
        "home_runs": _spec("baseball.home_runs", "Home runs"),
        "total_bases": _spec("baseball.total_bases_on_hits_excluding_walks", "Total bases", "bases"),
    },
}


def definition_for(ecosystem, metric):
    return METRIC_DEFINITIONS[ECOSYSTEM_FAMILY[ecosystem.upper()]][metric]["definition"]


def _evidence(value):
    return isinstance(value, str) and bool(value.strip()) or (
        isinstance(value, list) and bool(value) and all(isinstance(v, str) and v.strip() for v in value))


def _scope_valid(record):
    scope = record.get("scope", {})
    return (isinstance(scope, dict) and record.get("scopeVerified") is True
            and scope.get("identityVerified") is True and _evidence(record.get("scopeEvidence"))
            and all(isinstance(scope.get(k), str) and scope[k].strip() for k in SCOPE_FIELDS)
            and scope["phase"] in PHASES and record.get("ecosystem") in ECOSYSTEM_FAMILY
            and scope["league"] in ALLOWED_LEAGUES[record["ecosystem"]])


def _rule(record, name):
    rules = record.get("rules", {})
    r = rules.get(name) if isinstance(rules, dict) else None
    if (not isinstance(r, dict) or not _evidence(r.get("evidence"))
            or r.get("scope_id") != record["scope"]["id"] or r.get("verified") is not True):
        return None
    return r


def build_problem(record):
    """Build a solve(variables, equations) input; refuses uncertified scopes.

    Input: {ecosystem, scopeVerified: true, scopeEvidence, scope: {id, league,
    season, phase, game, team, entity, entity_type, segment, identityVerified:true},
    metrics: {metric: {value: int|null, definition, evidence, scope_id}},
    rules: {name: {value, evidence, scope_id, verified:true}}}.

    A supplied null value is an unknown, never an observed zero. A rule is a
    documented assertion for this exact scope, not a default derived from a year.
    Known values marked estimated/reconstructed are rejected as source evidence.
    """
    out = {"status": "insufficient_evidence", "variables": {}, "equations": [], "refused": []}
    if not isinstance(record, dict) or not _scope_valid(record):
        out["refused"].append({"reason": "unverified_or_unclassified_scope"})
        return out
    family = ECOSYSTEM_FAMILY[record["ecosystem"]]
    specs = METRIC_DEFINITIONS[family]
    metrics = record.get("metrics", {})
    if not isinstance(metrics, dict):
        out["refused"].append({"reason": "invalid_metric_mapping"})
        return out
    accepted = {}
    for key, obs in metrics.items():
        spec = specs.get(key)
        reason = None
        if not isinstance(obs, dict) or spec is None:
            reason = "unsupported_metric"
        elif obs.get("definition") != spec["definition"]:
            reason = "definition_mismatch"
        elif obs.get("scope_id") != record["scope"]["id"]:
            reason = "scope_mismatch"
        elif not _evidence(obs.get("evidence")):
            reason = "missing_observation_or_identity_evidence"
        elif "value" not in obs:
            reason = "missing_value_state"
        elif obs.get("value") is not None and type(obs["value"]) is not int:
            reason = "noninteger_value"
        elif obs.get("value") is not None and obs.get("classification") != "verified":
            reason = "unverified_input_value"
        elif record["scope"]["entity_type"] not in spec["entities"]:
            reason = "incompatible_entity_type"
        if reason:
            out["refused"].append({"metric": key, "reason": reason})
            continue
        accepted[key] = obs

    def equation(name, terms, rule_name=None):
        missing = sorted(set(terms) - set(accepted))
        if missing:
            out["refused"].append({"identity": name, "reason": "missing_or_ineligible_metrics", "metrics": missing})
            return
        rule = _rule(record, rule_name) if rule_name else None
        if rule_name and rule is None:
            out["refused"].append({"identity": name, "reason": "missing_documented_rule", "rule": rule_name})
            return
        evidence = [record["scopeEvidence"]]
        if rule:
            evidence.append(rule["evidence"])
        evidence += [accepted[key]["evidence"] for key in terms]
        out["equations"].append({"id": name, "terms": terms, "total": 0,
                                 "evidence": evidence, "scopeVerified": True,
                                 "scope_id": record["scope"]["id"]})
        for key in terms:
            spec, obs = specs[key], accepted[key]
            out["variables"][key] = {"value": obs.get("value"), "lower": spec["lower"],
                                      "eligible": True, "evidence": obs["evidence"],
                                      "definition": spec["definition"], "scope_id": obs["scope_id"],
                                      "classification": "verified" if obs.get("value") is not None else "unavailable"}

    if family == "basketball":
        rule = _rule(record, "three_point_scoring")
        if (rule is not None and type(rule.get("value")) is bool
                and type(rule.get("fieldGoalPoints")) is int and rule["fieldGoalPoints"] > 0
                and type(rule.get("freeThrowPoints")) is int and rule["freeThrowPoints"] > 0
                and (rule["value"] is False or (type(rule.get("threePointPoints")) is int
                     and rule["threePointPoints"] > rule["fieldGoalPoints"]))):
            terms = {"points": 1, "field_goals_made": -rule["fieldGoalPoints"],
                     "free_throws_made": -rule["freeThrowPoints"]}
            if rule["value"]:
                terms["three_pointers_made"] = -(rule["threePointPoints"] - rule["fieldGoalPoints"])
            equation("basketball.scoring", terms, "three_point_scoring")
        else:
            out["refused"].append({"identity": "basketball.scoring", "reason": "missing_documented_three_point_rule"})
        if record["scope"]["entity_type"] == "player":
            equation("basketball.player_rebounds", {"rebounds": 1, "offensive_rebounds": -1, "defensive_rebounds": -1})
    elif family == "hockey":
        if record["scope"]["entity_type"] == "player":
            equation("hockey.player_points", {"points": 1, "goals": -1, "assists": -1})
        if record["scope"]["entity_type"] == "goalie":
            rule = _rule(record, "goalie_shots_identity")
            if rule is not None and rule.get("value") is True:
                equation("hockey.goalie_shots", {"shots_against": 1, "saves": -1, "goals_against": -1}, "goalie_shots_identity")
            else:
                out["refused"].append({"identity": "hockey.goalie_shots", "reason": "missing_empty_net_and_shootout_exclusion_evidence"})
    elif family == "baseball":
        rule = _rule(record, "plate_appearance_identity")
        if rule is not None and rule.get("value") is True and rule.get("categoriesComplete") is True:
            equation("baseball.plate_appearances", {"plate_appearances": 1, "at_bats": -1,
                     "walks": -1, "hit_by_pitch": -1, "sacrifice_hits": -1,
                     "sacrifice_flies": -1, "interference": -1}, "plate_appearance_identity")
        elif rule is not None:
            out["refused"].append({"identity": "baseball.plate_appearances", "reason": "incomplete_plate_appearance_categories"})
        rule = _rule(record, "hit_category_identity")
        if rule is not None and rule.get("value") is True:
            equation("baseball.hit_categories", {"hits": 1, "singles": -1, "doubles": -1, "triples": -1, "home_runs": -1}, "hit_category_identity")
        else:
            out["refused"].append({"identity": "baseball.hit_categories", "reason": "missing_documented_hit_definition"})
        rule = _rule(record, "total_bases_identity")
        if rule is not None and rule.get("value") is True:
            if "singles" in accepted:
                terms = {"total_bases": 1, "singles": -1, "doubles": -2, "triples": -3, "home_runs": -4}
            else:
                terms = {"total_bases": 1, "hits": -1, "doubles": -1, "triples": -2, "home_runs": -3}
            equation("baseball.total_bases", terms, "total_bases_identity")
        else:
            out["refused"].append({"identity": "baseball.total_bases", "reason": "missing_documented_total_bases_definition"})
    elif family == "football":
        rule = _rule(record, "total_offense_identity")
        if rule is not None and rule.get("value") is True:
            equation("football.total_offense", {"total_offense": 1, "passing_yards": -1, "rushing_yards": -1}, "total_offense_identity")
        for name, total, allowed in (
            ("team_scoring_values", "points", {"touchdowns", "field_goals_made", "extra_points_made", "two_point_conversions", "safeties", "one_point_safeties", "defensive_conversions"}),
            ("kicking_scoring_values", "total_kicking_points", {"field_goals_made", "extra_points_made"}),
        ):
            rule = _rule(record, name)
            if rule is None:
                continue
            coeffs = rule.get("value")
            if (not isinstance(coeffs, dict) or not coeffs or not set(coeffs) <= allowed
                    or any(type(v) is not int or v <= 0 for v in coeffs.values())
                    or rule.get("categoriesComplete") is not True
                    or (name == "kicking_scoring_values" and set(coeffs) != allowed)):
                out["refused"].append({"identity": name, "reason": "invalid_or_incomplete_scoring_rule"})
                continue
            equation("football." + name, {total: 1, **{k: -v for k, v in coeffs.items()}}, name)
    if out["equations"]:
        out["status"] = "ready"
    return out


def closed_sum_problem(total, members, scope, closure):
    """Build a closed accounting sum only from explicit certified membership.

    total/members: {id,value,evidence,definition,scope_id,identityVerified:true}.
    scope: {id,phase,definition,kind:'player_team'|'game_season'|'season_career'}.
    closure: {complete:true, definitionsMatch:true, competitionVerified:true,
    scope_id, evidence, member_ids:[...], participationVerified:true}.
    player_team members additionally require participation:'played'. No DNP zero.
    """
    refused = {"status": "insufficient_evidence", "variables": {}, "equations": [], "refused": [{"reason": "unverified_closed_scope"}]}
    if (not isinstance(scope, dict) or not isinstance(closure, dict) or not isinstance(total, dict)
            or not isinstance(members, list) or not members
            or not isinstance(scope.get("id"), str) or not scope["id"]
            or scope.get("phase") not in PHASES or not isinstance(scope.get("definition"), str)
            or scope.get("kind") not in {"player_team", "game_season", "season_career"}
            or closure.get("scope_id") != scope["id"] or not _evidence(closure.get("evidence"))
            or any(closure.get(k) is not True for k in ("complete", "definitionsMatch", "competitionVerified"))):
        return refused
    ids = [m.get("id") if isinstance(m, dict) else None for m in members]
    manifest_ids = closure.get("member_ids")
    if (not isinstance(manifest_ids, list) or any(not isinstance(x, str) or not x for x in manifest_ids)
            or len(manifest_ids) != len(set(manifest_ids))
            or any(not isinstance(x, str) or not x for x in ids) or len(set(ids)) != len(ids)
            or set(ids) != set(manifest_ids) or total.get("id") in ids):
        return refused
    if scope["kind"] == "player_team" and (closure.get("participationVerified") is not True
            or any(m.get("participation") != "played" for m in members)):
        return refused
    observations = [total] + members
    if any(o.get("scope_id") != scope["id"] or o.get("definition") != scope["definition"]
           or o.get("identityVerified") is not True or not _evidence(o.get("evidence"))
           or not isinstance(o.get("id"), str) or not o["id"]
           or o.get("phase", scope["phase"]) != scope["phase"]
           or "value" not in o
           or (o.get("value") is not None and (type(o["value"]) is not int or o.get("classification") != "verified"))
           for o in observations):
        return refused
    variables = {o["id"]: {"value": o.get("value"), "lower": scope.get("lower"),
                            "eligible": True, "evidence": o["evidence"],
                            "definition": o["definition"], "scope_id": scope["id"]} for o in observations}
    return {"status": "ready", "variables": variables,
            "equations": [{"terms": {total["id"]: 1, **{k: -1 for k in ids}}, "total": 0,
                           "scopeVerified": True, "scope_id": scope["id"],
                           "evidence": [closure["evidence"]] + [o["evidence"] for o in observations]}], "refused": []}


def registry():
    return {"schemaVersion": 1, "coverage": "bootstrap_exact_integer_identities_only",
            "completeMetricCatalog": False, "ecosystems": ECOSYSTEM_FAMILY,
            "metrics": METRIC_DEFINITIONS,
            "trackingNote": "No introduction/discontinuation years inferred. Each historical input must attest matching definitions and applicable rules; absent fields remain unavailable."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, nargs="?")
    parser.add_argument("output", type=Path)
    parser.add_argument("--registry", action="store_true")
    args = parser.parse_args()
    if args.registry:
        result = registry()
    else:
        if args.input is None:
            parser.error("input required without --registry")
        result = build_problem(json.loads(args.input.read_text()))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
