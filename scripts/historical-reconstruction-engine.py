#!/usr/bin/env python3
"""Evidence-gated exact integer reconstruction; outputs remain review candidates.

No statistical estimates are made here. Rational elimination, integer divisibility,
interval propagation and exhaustive bounded enumeration prove every emitted value.
"""
from fractions import Fraction
from functools import reduce
from itertools import product
from math import gcd, lcm
import hashlib
import json
from pathlib import Path


def _integer(value):
    return type(value) is int


def _evidence(value):
    if isinstance(value, str):
        return bool(value.strip())
    return isinstance(value, list) and bool(value) and all(_evidence(v) for v in value)


def _rref(rows, columns):
    rows = [list(map(Fraction, row)) for row in rows]
    pivots = []
    for col in range(columns):
        row = next((i for i in range(len(pivots), len(rows)) if rows[i][col]), None)
        if row is None:
            continue
        target = len(pivots)
        rows[target], rows[row] = rows[row], rows[target]
        scale = rows[target][col]
        rows[target] = [x / scale for x in rows[target]]
        for i in range(len(rows)):
            if i != target and rows[i][col]:
                scale = rows[i][col]
                rows[i] = [x - scale * y for x, y in zip(rows[i], rows[target])]
        pivots.append(col)
    return rows, pivots


def _integral_row(row):
    scale = reduce(lcm, (x.denominator for x in row), 1)
    return [int(x * scale) for x in row]


def _divisibility_conflict(row):
    divisor = reduce(gcd, (abs(x) for x in row[:-1]), 0)
    return (row[-1] != 0) if not divisor else (row[-1] % divisor != 0)


def _ceil(value):
    return -(-value.numerator // value.denominator)


def _tighten_bounds(rows, bounds):
    """Sound integer interval propagation; a limit only reduces recovery."""
    for _ in range(2 * len(bounds) + 4):
        changed = False
        for row in rows:
            for i, coefficient in enumerate(row[:-1]):
                if not coefficient:
                    continue
                low_sum, high_sum = 0, 0
                for j, other in enumerate(row[:-1]):
                    if j == i or not other:
                        continue
                    low, high = bounds[j] if other > 0 else bounds[j][::-1]
                    low_sum = None if low_sum is None or low is None else low_sum + other * low
                    high_sum = None if high_sum is None or high is None else high_sum + other * high
                numerator_low = None if high_sum is None else row[-1] - high_sum
                numerator_high = None if low_sum is None else row[-1] - low_sum
                if coefficient < 0:
                    numerator_low, numerator_high = numerator_high, numerator_low
                low = None if numerator_low is None else _ceil(Fraction(numerator_low, coefficient))
                high = None if numerator_high is None else Fraction(numerator_high, coefficient).__floor__()
                old_low, old_high = bounds[i]
                new_low = old_low if low is None else low if old_low is None else max(old_low, low)
                new_high = old_high if high is None else high if old_high is None else min(old_high, high)
                if new_low is not None and new_high is not None and new_low > new_high:
                    return False
                if (new_low, new_high) != (old_low, old_high):
                    bounds[i] = (new_low, new_high)
                    changed = True
        if not changed:
            break
    return True


def solve(variables, equations, *, max_enumerations=100000):
    """Solve integer observations with verified, closed accounting scopes.

    Variables: id -> {value: int/null, lower/upper: int/null, evidence,
                      eligible: True}. Bounds are optional, so signed counts
    require no accidental nonnegative default. Optional classifications on known
    inputs must be verified, or reviewed mathematical reconstructions.
    Equations: {terms: {id: int}, total: int, evidence, scopeVerified: True}.
    Scope/identity/era correctness is the adapter's responsibility, never inferred.
    """
    empty = lambda status, **extra: {"status": status, "values": {}, **extra}
    if not _integer(max_enumerations) or max_enumerations < 1:
        raise ValueError("max_enumerations must be a positive integer")
    if not isinstance(variables, dict) or not isinstance(equations, list):
        raise ValueError("variables must be an object and equations a list")
    if not variables or not equations:
        return empty("insufficient_evidence")
    if any(not isinstance(k, str) or not k or not isinstance(v, dict) for k, v in variables.items()):
        raise ValueError("invalid variable")
    if any(v.get("eligible") is not True or not _evidence(v.get("evidence")) for v in variables.values()):
        return empty("insufficient_evidence")
    for variable in variables.values():
        classification = variable.get("classification", "verified")
        allowed = ("verified", "mathematically_reconstructed") if variable.get("value") is not None else (
            "verified", "mathematically_reconstructed", "unavailable", "pending_verification")
        if (classification not in allowed or
                (classification == "mathematically_reconstructed" and variable.get("reviewAccepted") is not True)):
            return empty("insufficient_evidence", reason="unapproved_input_classification")
        for field in ("value", "lower", "upper"):
            if variable.get(field) is not None and not _integer(variable[field]):
                raise ValueError(f"{field} must be an integer or null")
        if (variable.get("lower") is not None and variable.get("upper") is not None and
                variable["lower"] > variable["upper"]):
            return empty("conflict", reason="inverted_bounds")
    for equation in equations:
        if not isinstance(equation, dict):
            raise ValueError("invalid equation")
        if (equation.get("scopeVerified") is not True or not _evidence(equation.get("evidence")) or
                equation.get("classification", "verified") != "verified"):
            return empty("insufficient_evidence")
        terms = equation.get("terms")
        if (not isinstance(terms, dict) or not terms or not set(terms) <= set(variables) or
                not _integer(equation.get("total")) or not all(_integer(v) for v in terms.values())):
            raise ValueError("invalid equation")
    known = {k: v["value"] for k, v in variables.items() if v.get("value") is not None}
    unknown = [k for k in variables if k not in known]
    bounds = [(variables[k].get("lower"), variables[k].get("upper")) for k in unknown]

    def in_bounds(value, bound):
        low, high = bound
        return (low is None or value >= low) and (high is None or value <= high)

    if any(not in_bounds(v, (variables[k].get("lower"), variables[k].get("upper"))) for k, v in known.items()):
        return empty("conflict", reason="observed_value_outside_bounds")
    rows = [[e["terms"].get(k, 0) for k in unknown] +
            [e["total"] - sum(e["terms"].get(k, 0) * v for k, v in known.items())] for e in equations]
    if any(_divisibility_conflict(row) for row in rows):
        return empty("conflict", reason="integer_or_equation_inconsistency")
    reduced, pivots = _rref(rows, len(unknown))
    integral_reduced = [_integral_row(row) for row in reduced]
    if any(_divisibility_conflict(row) for row in integral_reduced):
        return empty("conflict", reason="integer_or_equation_inconsistency")
    if not unknown:
        return empty("already_observed", method="exact_rational_elimination")
    if not _tighten_bounds(rows + integral_reduced, bounds):
        return empty("conflict", reason="bounds_inconsistent_with_equations")
    free = [i for i in range(len(unknown)) if i not in pivots]

    def candidate(free_values):
        values = [Fraction(0) for _ in unknown]
        for i, value in zip(free, free_values):
            values[i] = Fraction(value)
        for row, pivot in zip(reduced, pivots):
            values[pivot] = row[-1] - sum(row[i] * values[i] for i in free)
        if any(value.denominator != 1 or not in_bounds(value, bounds[i]) for i, value in enumerate(values)):
            return None
        return [int(v) for v in values]

    method = "exact_rational_elimination"
    feasible_count = None
    enumerated = 0
    if not free:
        solution = candidate(())
        if solution is None:
            return empty("conflict", reason="noninteger_or_out_of_bounds_solution")
        fixed = dict(enumerate(solution))
        feasible_count = 1
    elif all(bounds[i][0] is not None and bounds[i][1] is not None for i in free):
        combinations = 1
        for i in free:
            combinations *= bounds[i][1] - bounds[i][0] + 1
            if combinations > max_enumerations:
                return empty("underdetermined", reason="enumeration_budget_exceeded", unresolved=unknown,
                             candidateAssignmentsLowerBound=combinations, enumerationComplete=False)
        fixed = None
        feasible_count = 0
        for assignment in product(*(range(bounds[i][0], bounds[i][1] + 1) for i in free)):
            enumerated += 1
            solution = candidate(assignment)
            if solution is None:
                continue
            feasible_count += 1
            if fixed is None:
                fixed = dict(enumerate(solution))
            else:
                fixed = {i: value for i, value in fixed.items() if solution[i] == value}
        if not feasible_count:
            return empty("conflict", reason="no_feasible_integer_solution", enumeratedAssignments=enumerated)
        method = "exhaustive_bounded_integer_proof"
    else:
        # One exact feasible witness permits only algebraically invariant coordinates.
        # Failure to find a witness is not proof of inconsistency.
        trial = [min(max(0, bounds[i][0] if bounds[i][0] is not None else 0),
                     bounds[i][1] if bounds[i][1] is not None else max(0, bounds[i][0] or 0)) for i in free]
        solution = candidate(trial)
        fixed = {} if solution is None else {
            pivot: solution[pivot] for row, pivot in zip(reduced, pivots) if all(not row[i] for i in free)}
        method = "rational_invariant_with_integer_witness" if fixed else "unbounded_integer_scope_unresolved"
    evidence = []
    for observation in list(variables.values()) + equations:
        item = observation["evidence"]
        for ref in item if isinstance(item, list) else [item]:
            if ref not in evidence:
                evidence.append(ref)
    digest = hashlib.sha256(json.dumps({"variables": variables, "equations": equations},
                                      sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    result = {unknown[i]: {"value": value, "classification": "mathematically_reconstructed",
                           "evidence": evidence, "derivationSha256": digest, "method": method,
                           "eligibleForOfficialRecords": False, "reviewRequired": True}
              for i, value in (fixed or {}).items()}
    unresolved = [k for k in unknown if k not in result]
    return {"status": "exact" if not unresolved else "partial" if result else "underdetermined",
            "values": result, "unresolved": unresolved, "method": method,
            "feasibleAssignments": feasible_count, "enumeratedAssignments": enumerated,
            "enumerationComplete": feasible_count is not None}


def team_points_holdout(game_id, team_id, points, total, source, *, participation_complete=False,
                        scope_verified=False, total_independent=False, expected_players=None):
    """Hide one value only after explicit complete-roster and independent-total checks."""
    target = sorted(points)[0] if points else None
    if (not points or participation_complete is not True or scope_verified is not True or
            total_independent is not True or expected_players is None or
            len(expected_players) != len(set(expected_players)) or set(expected_players) != set(points)):
        return {"status": "insufficient_evidence", "values": {}}, target
    variables = {k: {"value": None if k == target else v, "lower": 0, "eligible": True,
                     "evidence": f"{source}#{game_id}:{team_id}:{k}"} for k, v in points.items()}
    result = solve(variables, [{"terms": dict.fromkeys(points, 1), "total": total,
                               "scopeVerified": True, "evidence": f"{source}#{game_id}:{team_id}:final-score"}])
    return result, target


def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--max-enumerations", type=int, default=100000)
    args = parser.parse_args()
    data = json.loads(args.input.read_text())
    result = solve(data["variables"], data["equations"], max_enumerations=args.max_enumerations)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
