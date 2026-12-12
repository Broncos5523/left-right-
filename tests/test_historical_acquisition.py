"""Source extraction tests: ambiguous dates, identities and partial lineups stay visible."""
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


TX = load("historical_transactions", "acquire-retrosheet-transactions.py")
NA = load("na_documentary", "normalize-national-association-boxscores.py")


class TransactionExtractionTests(unittest.TestCase):
    def archive(self, rows):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w") as archive:
            archive.writestr("tran.txt", rows)
            archive.writestr("readme.txt", "Original source field documentation.")
        return stream.getvalue()

    def test_date_precision_and_source_error(self):
        self.assertEqual(TX.date_metadata("18730000")["precision"], "before_season")
        self.assertEqual(TX.date_metadata("18730600")["precision"], "month")
        self.assertTrue(TX.date_metadata("18730615", "@")["approximate"])
        self.assertEqual(TX.date_metadata("19270010")["precision"], "invalid_source_date")
        self.assertEqual(TX.date_metadata("19000229")["precision"], "invalid_source_date")
        self.assertEqual(TX.date_metadata("")["precision"], "unknown")

    def test_similar_names_are_not_player_ids(self):
        self.assertEqual(TX.player_identity("ruthb101")["status"], "source_id")
        self.assertEqual(TX.player_identity("Babe Ruth")["status"], "unresolved_name")
        self.assertIsNone(TX.player_identity("Babe Ruth")["sourcePlayerId"])
        self.assertEqual(TX.player_identity("")["status"], "no_player")

    def test_multi_player_trade_and_duplicate_evidence_preserved(self):
        one = '"18730000",,,,,42,"ruthb101","T","BOS","AL","NYA","AL",,,,\n'
        two = '"18730000",,,,,42,"Babe Ruth","T","NYA","AL","BOS","AL",,,,\n'
        raw = self.archive(one + two + one)
        with tempfile.TemporaryDirectory() as tmp:
            report = TX.acquire(raw, Path(tmp))
            self.assertEqual(report["sourceRows"], 3)
            self.assertEqual(report["distinctTransactionGroups"], 1)
            self.assertEqual(report["duplicateExactSourceRows"], 1)
            self.assertEqual(report["sourcePlayerIds"], 1)
            shard = json.loads((Path(tmp) / "seasons" / "1873.json").read_text())
            self.assertEqual([row[0] for row in shard["records"]], [1, 2, 3])
            self.assertEqual(shard["records"][0][1], "18730000")

    def test_no_type_no_player_money_record_is_retained(self):
        raw = self.archive('"20181010",,,,,80348,"","","WAS","NL","MIA","NL",,,,"international bonus slot money"\n')
        rows, _ = TX.parse_archive(raw)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][7], "")

    def test_wrong_width_is_rejected(self):
        with self.assertRaises(ValueError):
            TX.parse_archive(self.archive('18730101,broken\n'))


class NationalAssociationDocumentaryTests(unittest.TestCase):
    def game(self, rows):
        return {"id": "BS1187105160", "member": "1871.EBN", "rows": rows,
                "sourceLines": list(range(10, 10 + len(rows))),
                "spine": {"away": "TRO", "home": "BS1", "awayScore": 1, "homeScore": 0}}

    def season(self):
        return {"sourceUrl": "https://example.test/1871.EBN", "sha256": "a" * 64}

    def test_partial_lineup_never_certifies_participation(self):
        result = NA.documentary_fields(self.game([["start", "p1", "Player", "0", "1", "9"]]), self.season())
        self.assertEqual(result["coverage"]["lineup"], "partial")
        self.assertEqual(result["coverage"]["playByPlay"], "missing")
        self.assertEqual(result["startingLineups"][0]["evidence"]["sourceUrl"], "https://example.test/1871.EBN#L10")

    def test_inning_conflict_retained_without_adjusting_runs(self):
        result = NA.documentary_fields(self.game([["line", "0", "2"]]), self.season())
        self.assertEqual(result["inningScoring"][0]["runs"], [2])
        self.assertFalse(result["inningScoring"][0]["finalScoreReconciled"])
        self.assertEqual(len(result["documentaryConflicts"]), 1)

    def test_unknown_official_not_invented_and_team_null_not_zero(self):
        result = NA.documentary_fields(self.game([["info", "umphome", "(none)"],
                                                  ["info", "ump1b", "known901"],
                                                  ["stat", "tline", "0", "2", "-1", "0", "0"]]), self.season())
        self.assertEqual(len(result["officials"]), 1)
        self.assertIsNone(result["teamStats"][0]["stats"]["t_er"])
        self.assertEqual(result["teamStats"][0]["stats"]["t_dp"], 0)

    def test_double_play_event_is_not_play_by_play(self):
        result = NA.documentary_fields(self.game([["event", "dpline", "0", "p1", "p2"]]), self.season())
        self.assertEqual(result["coverage"]["playByPlay"], "missing")


if __name__ == "__main__":
    unittest.main()
