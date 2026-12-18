"""Contradiction quarantine tests, including pinned historical source rows."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]

def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

C = module("historical_consistency_test_module", "audit-historical-stat-consistency.py")
D = module("nba_derived_consistency_test_module", "build-nba-derived-leaderboards.py")
FIXTURE = ROOT / "tests" / "fixtures" / "historical-reconstruction-source-sample.json"


class ReboundQuarantineTests(unittest.TestCase):
    def test_upstream_zero_components_cannot_establish_zero_rebounds(self):
        stats = {"reb": 2, "oreb": 0, "dreb": 0, "pts": 9}
        before = dict(stats)
        issues = C.basketball_rebound_conflicts(stats)
        self.assertEqual(stats, before)
        self.assertEqual(issues[0]["residual"], 2)
        self.assertEqual(set(issues[0]["metrics"]), {"reb", "oreb", "dreb"})
        self.assertIsNone(issues[0]["correctedValue"])
        self.assertFalse(issues[0]["reconstructionEligible"])

    def test_documented_zero_and_consistent_positive_counts_retained(self):
        self.assertEqual(C.basketball_rebound_conflicts({"reb": 0, "oreb": 0, "dreb": 0}), [])
        self.assertEqual(C.basketball_rebound_conflicts({"reb": 5, "oreb": 2, "dreb": 3}), [])

    def test_incomplete_counts_remain_missing_without_zero_substitution(self):
        for stats in ({"reb": 5, "oreb": None, "dreb": 0}, {"reb": 5, "dreb": 0}):
            before = dict(stats)
            self.assertEqual(C.basketball_rebound_conflicts(stats), [])
            self.assertEqual(stats, before)

    def test_negative_counts_are_not_verified(self):
        issue = C.basketball_rebound_conflicts({"reb": 1, "oreb": -1, "dreb": 2})[0]
        self.assertEqual(issue["reason"], "nonnegative_count_violation")

    def test_actual_1980_fixture_conflicts_quarantined_without_correction(self):
        fixture = json.loads(FIXTURE.read_text())
        originals = copy.deepcopy(fixture)
        rows = [r for r in fixture["records"] if r["ecosystem"] == "NBA" and r["scope"]["season"] == "1980"]
        self.assertEqual(len(rows), 20)
        issues = [C.audit_record(r) for r in rows]
        rejected = [r for r in issues if r["status"] == "conflicting"]
        self.assertEqual(len(rejected), 8)
        self.assertEqual(sum(len(r["quarantinedMetrics"]) for r in rejected), 24)
        for r in rejected:
            self.assertFalse(r["reconstructionEligible"])
            self.assertEqual(set(r["quarantinedMetrics"]), {"rebounds", "offensive_rebounds", "defensive_rebounds"})
            self.assertIsNone(r["correctedValue"])
        self.assertEqual(fixture, originals)

    def test_derived_totals_keep_unrelated_points_and_exclude_disputed_metrics(self):
        book = D.Book()
        raw = {"pts": 9, "reb": 2, "oreb": 0, "dreb": 0}
        book.add("source-player", 1980, raw)
        book.add("source-player", 1980, {"pts": 7, "reb": 5, "oreb": 2, "dreb": 3})
        self.assertEqual(book.totals["pts"]["source-player"], [16, 2])
        self.assertEqual(book.totals["reb"]["source-player"], [5, 1])
        self.assertEqual(book.totals["oreb"]["source-player"], [2, 1])
        self.assertEqual(book.totals["dreb"]["source-player"], [3, 1])
        self.assertEqual(book.games["source-player"], 2)
        self.assertEqual(dict(book.quarantinedMetricSlots), {"reb": 1, "oreb": 1, "dreb": 1})
        self.assertEqual(raw, {"pts": 9, "reb": 2, "oreb": 0, "dreb": 0})

    def test_nba_shard_parser_retains_game_identity(self):
        shard = {"year": 1980, "gameColumns": ["id", "phase"],
                 "playerColumns": ["playerId", "teamId", "reb", "oreb", "dreb"],
                 "games": [{"game": ["27900228", "REG"], "players": [["76771", "team", 2, 0, 0]]}]}
        records = list(C.nba_gamebook_records(shard, "source-shard"))
        result = C.audit_record(records[0])
        self.assertEqual(result["id"], "NBA:1980:27900228:team:76771")
        self.assertEqual(result["status"], "conflicting")
        self.assertEqual(result["source"], "source-shard")

    def test_jsonl_stream_and_limit_report_explicitly(self):
        fixture = json.loads(FIXTURE.read_text())
        rows = [r for r in fixture["records"] if r["ecosystem"] == "NBA" and r["scope"]["season"] == "1980"]
        rejected = next(r for r in rows if C.audit_record(r)["status"] == "conflicting")
        with tempfile.TemporaryDirectory() as d:
            source = Path(d) / "rows.jsonl"
            out = Path(d) / "quarantine.jsonl"
            source.write_text(json.dumps(rejected) + "\n" + json.dumps(rows[0]) + "\n")
            report = C.audit_files([source], out, max_rows=1)
            self.assertEqual(report["counts"]["recordsInspected"], 1)
            self.assertEqual(report["counts"]["conflicting"], 1)
            self.assertTrue(report["truncated"])
            self.assertFalse(report["completeArchiveAudit"])
            self.assertFalse(report["rawValuesModified"])
            line = json.loads(out.read_text())
            self.assertEqual(line["recordId"], rejected["id"])
            self.assertEqual(line["classification"], "conflicting")
            self.assertEqual(line["contradictions"][0]["observedValues"]["rebounds"], rejected["observations"]["rebounds"])
            self.assertIsNone(line["correctedValue"])

    def test_bounds_violation_is_conflict_even_when_equation_balances(self):
        shard = {"year": 1980, "gameColumns": ["id", "phase"],
                 "playerColumns": ["playerId", "teamId", "reb", "oreb", "dreb"],
                 "games": [{"game": ["game", "REG"], "players": [["player", "team", 1, -1, 2]]}]}
        r = next(C.nba_gamebook_records(shard, "source"))
        finding = C.audit_record(r)
        self.assertEqual(finding["status"], "conflicting")
        self.assertEqual(finding["quarantinedMetrics"], ["offensive_rebounds"])
        self.assertFalse(finding["reconstructionEligible"])

    def test_false_rule_attestation_never_promoted_by_audit(self):
        fixture = json.loads(FIXTURE.read_text())
        r = next(r for r in fixture["records"] if r["ecosystem"] == "MLB")
        r = copy.deepcopy(r)
        r["rules"]["plate_appearance_identity"]["verified"] = False
        self.assertEqual(C.audit_record(r)["checkedIdentities"], 0)


if __name__ == "__main__":
    unittest.main()
