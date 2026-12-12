"""Coverage claims must preserve unknowns, scopes and overlapping datasets."""
import copy
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

MODULE = Path(__file__).resolve().parents[1] / "scripts/audit-encyclopedia-coverage.py"
spec = importlib.util.spec_from_file_location("coverage_audit", MODULE)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def fixture():
    book = {"status": "published", "games": 10, "firstYear": 1900, "lastYear": 1901,
            "manifest": "historical-data/example/manifest.json", "coverage": [
                {"year": 1900, "games": 4, "gamesWithPlayerData": 2, "gamesWithTeamStats": None},
                {"year": 1901, "games": 6, "gamesWithPlayerData": 0, "gamesWithTeamStats": None}]}
    return {"totalPublishedGameResults": 70,
            "leagues": {league: {"gamebook": copy.deepcopy(book)} for league in audit.LEAGUES}}


def documentary_fixture(root):
    release_path = root / "historical-data/documentary-release/manifest.json"
    release_path.parent.mkdir(parents=True)
    sources = {
        "nationalAssociation": ("national-association", {"league": "NA", "coverage": [{"year": 1871,
            "games": 2, "rows": {"batting": 36, "pitching": 4, "fielding": 36}, "scoreConflicts": []}]}),
        "transactions": ("transactions", {"collection": "Retrosheet historical transactions",
            "sourceRows": 5, "distinctTransactionGroups": 3, "sourcePlayerIds": 4,
            "duplicateExactSourceRows": 1, "identityRows": {"unresolved_name": 1},
            "invalidDateRows": [], "coverage": [{"year": 1873, "rows": 5}]})}
    release = {"classification": "source_documentary_layer", "primaryResultGamesAdded": 0,
               "productionIntegrated": False, "officialRecordEligible": False, "members": {}}
    for key, (folder, payload) in sources.items():
        raw = (json.dumps(payload)+"\n").encode()
        compressed = gzip.compress(raw, mtime=0)
        member_name = f"{folder}/manifest.json.gz"
        member_path = release_path.parent / member_name
        member_path.parent.mkdir()
        member_path.write_bytes(compressed)
        source_hash = hashlib.sha256(raw).hexdigest()
        release[key] = {"sourceManifest": payload, "inputManifestSha256": source_hash}
        release["members"][member_name] = {"sha256": hashlib.sha256(compressed).hexdigest(),
            "sourceSha256": source_hash, "bytes": len(compressed), "uncompressedBytes": len(raw)}
    release_path.write_text(json.dumps(release))
    return release_path, release


class CoverageAuditTests(unittest.TestCase):
    def build(self, data=None, previous=None):
        with tempfile.TemporaryDirectory() as directory:
            return audit.build_audit(data or fixture(), Path(directory), previous)

    def test_unknown_historical_denominator_never_becomes_imported_count(self):
        result = self.build()
        self.assertEqual(result["reportedPrimaryGameRecords"], 70)
        self.assertIsNone(result["knownHistoricalUniverse"])
        self.assertIsNone(result["overallHistoricalCompleteness"])
        self.assertTrue(all(r["missingGames"] is None for r in result["gaps"]))

    def test_any_rows_never_imply_complete_box(self):
        dataset = self.build()["datasets"]["nfl-gamebook"]
        self.assertEqual(dataset["coverage"]["player_box"]["rowPresence"]["reportedArchiveTotal"], 2)
        self.assertIsNone(dataset["coverage"]["player_box"]["completeBoxScores"])
        self.assertIsNone(dataset["coverage"]["team_box"]["rowPresence"]["reportedKnownSum"])
        self.assertEqual(dataset["knownAbsenceWithinListedSeasons"]["playerRows"], 8)
        self.assertIsNone(dataset["knownAbsenceWithinListedSeasons"]["teamRows"])

    def test_recovery_queue_identifies_known_row_gaps_without_inventing_game_ids(self):
        result = self.build()
        self.assertEqual(len(result["recoveryQueue"]), 14)
        self.assertEqual(result["recoveryQueue"][0]["reportedGamesWithoutRows"], 6)
        self.assertTrue(all("gameId" not in gap for gap in result["recoveryQueue"]))

    def test_zero_observed_is_distinct_from_unknown(self):
        result = audit.aggregate([{"v": 0}], "v")
        self.assertEqual(result["reportedKnownSum"], 0)
        self.assertTrue(result["allListedSeasonsReported"])
        self.assertIsNone(audit.aggregate([{}], "v")["reportedKnownSum"])

    def test_partial_season_listing_cannot_certify_archive_total(self):
        data = fixture()
        data["leagues"]["NFL"]["gamebook"]["coverage"] = data["leagues"]["NFL"]["gamebook"]["coverage"][:1]
        summary = self.build(data)["datasets"]["nfl-gamebook"]["coverage"]["player_box"]["rowPresence"]
        self.assertEqual(summary["reportedKnownSum"], 2)
        self.assertIsNone(summary["reportedArchiveTotal"])
        self.assertFalse(summary["allArchiveSeasonsEnumerated"])

    def test_supplemental_and_individual_archives_do_not_inflate_primary(self):
        data = fixture()
        book = copy.deepcopy(data["leagues"]["MLB"]["gamebook"])
        data["leagues"]["MLB"]["individualGamebook"] = book
        data["supplementalGamebooks"] = {"negroLeagues": copy.deepcopy(book)}
        result = self.build(data)
        self.assertEqual(result["reportedPrimaryGameRecords"], 70)
        self.assertEqual(len(result["datasets"]), 9)
        self.assertIsNone(result["deduplicatedUnionOfAllDatasets"])
        self.assertTrue(all(not d["addedToPrimaryGameTotal"] for d in result["datasets"].values()))

    def test_duplicate_season_rejected(self):
        book = fixture()["leagues"]["NFL"]["gamebook"]
        book["coverage"].append(copy.deepcopy(book["coverage"][0]))
        with self.assertRaisesRegex(ValueError, "duplicate season"):
            audit.dataset_audit("fixture", book)

    def test_counts_cannot_exceed_game_scope(self):
        book = fixture()["leagues"]["NFL"]["gamebook"]
        book["coverage"][0]["gamesWithPlayerData"] = 5
        with self.assertRaisesRegex(ValueError, "exceeds listed games"):
            audit.dataset_audit("fixture", book)

    def test_invalid_counts_rejected(self):
        for value in (-1, True, 1.5, "2"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.count(value)

    def test_catalog_total_disagreement_rejected(self):
        data = fixture()
        data["totalPublishedGameResults"] = 71
        with self.assertRaisesRegex(ValueError, "differs from primary sum"):
            self.build(data)

    def test_local_manifest_disagreement_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "historical-data/example/manifest.json"
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps({"games": 11}))
            with self.assertRaisesRegex(ValueError, "catalog/manifest"):
                audit.build_audit(fixture(), root)

    def test_source_flags_not_promoted_to_complete_or_pbp(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "historical-data/example/manifest.json"
            path.parent.mkdir(parents=True)
            path.write_text(json.dumps({"games": 10, "sourceBoxScoreGames": 10,
                                        "sourcePlayByPlayGames": 4, "gamesWithBothTeamRows": 9}))
            d = audit.build_audit(fixture(), root)["datasets"]["nfl-gamebook"]
            self.assertEqual(d["sourceManifestCounters"]["sourceBoxScoreGames"], 10)
            self.assertEqual(d["coverage"]["team_box"]["sourceReportedGamesWithBothTeamRows"], 9)
            self.assertIsNone(d["coverage"]["player_box"]["completeBoxScores"])
            self.assertIsNone(d["coverage"]["play_by_play"]["games"])

    def test_missing_catalog_entry_not_silently_treated_as_zero(self):
        data = fixture()
        del data["leagues"]["NFL"]
        data["totalPublishedGameResults"] = 60
        result = self.build(data)
        self.assertEqual(result["leagues"]["NFL"]["status"], "missing_catalog_entry")

    def test_incremental_change_counts_keep_unknowns(self):
        first = self.build()
        second = self.build(previous=first)
        self.assertFalse(second["changesSincePrevious"]["inputsChanged"])
        self.assertEqual(second["changesSincePrevious"]["reportedPrimaryGameRecordsDelta"], 0)

    def test_incremental_fingerprint_includes_supplied_catalog_content(self):
        first = self.build()
        changed = fixture()
        changed["leagues"]["NFL"]["gamebook"]["coverage"][0]["gamesWithPlayerData"] = 3
        second = self.build(changed, previous=first)
        self.assertTrue(second["changesSincePrevious"]["inputsChanged"])
        self.assertEqual(second["changesSincePrevious"]["reportedPrimaryGameRecordsDelta"], 0)

    def test_staged_na_counts_preserve_stage_and_do_not_inflate_primary(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "national-association-normalized/manifest.json"
            path.parent.mkdir()
            path.write_text(json.dumps({"league": "NA", "coverage": [{"year": 1871, "games": 2,
                "rows": {"batting": 36, "pitching": 4, "fielding": 36}, "scoreConflicts": [],
                "documentaryRows": {"startingLineups": 35, "gamesWithCompleteStartingLineups": 1}}]}))
            result = audit.build_audit(fixture(), root, staged_manifests=[path])
            staged = result["stagedAcquisitions"][0]
            self.assertEqual(staged["playerSourceRecords"], 76)
            self.assertEqual(staged["gamesWithoutCompleteStartingLineups"], 1)
            self.assertEqual(result["reportedPrimaryGameRecords"], 70)
            self.assertFalse(staged["addedToPrimaryGameTotal"])
            self.assertIsNone(staged["completePlayerBoxScores"])

    def test_absent_staged_counters_remain_unknown(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "manifest.json"
            path.write_text(json.dumps({"league": "NA", "coverage": [{"year": 1871, "games": 2}]}))
            result = audit.staged_manifest_audit(path)
            self.assertIsNone(result["playerSourceRecords"])
            self.assertIsNone(result["scoreConflictRecords"])

    def test_staged_transactions_have_no_game_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "manifest.json"
            path.write_text(json.dumps({"collection": "Retrosheet historical transactions", "sourceRows": 5,
                "distinctTransactionGroups": 3, "sourcePlayerIds": 4, "duplicateExactSourceRows": 1,
                "identityRows": {"unresolved_name": 1}, "invalidDateRows": [{"sourceLine": 9}],
                "coverage": [{"year": 1873, "rows": 5}]}))
            result = audit.build_audit(fixture(), root, staged_manifests=[path])
            staged = result["stagedAcquisitions"][0]
            self.assertEqual(staged["gameCoverageContribution"], 0)
            self.assertEqual(staged["unresolvedNameRows"], 1)
            self.assertEqual(result["reportedPrimaryGameRecords"], 70)

    def test_duplicate_staged_acquisitions_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "manifest.json"
            path.write_text(json.dumps({"league": "NA", "coverage": [{"year": 1871, "games": 2}]}))
            with self.assertRaisesRegex(ValueError, "duplicate staged"):
                audit.build_audit(fixture(), root, staged_manifests=[path, path])

    def test_persisted_release_autodetected_without_scratch_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            documentary_fixture(root)
            result = audit.build_audit(fixture(), root)
            release = result["committedDocumentaryRelease"]
            self.assertEqual(release["repositoryIntegration"], "compressed_source_archives_and_readonly_adapter")
            self.assertEqual(len(release["compressedManifestEvidence"]), 2)
            self.assertTrue(all(x["embeddedSourceManifestMatches"] for x in release["compressedManifestEvidence"]))
            self.assertEqual(result["artifactOnlyAcquisitions"], [])
            self.assertEqual(result["reportedPrimaryGameRecords"], 70)
            self.assertEqual(len(result["stagedAcquisitions"]), 2)
            self.assertTrue(all(not x["manifest"].startswith("/") for x in result["stagedAcquisitions"]))

    def test_compressed_manifest_tampering_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path, _ = documentary_fixture(root)
            member = path.parent / "transactions/manifest.json.gz"
            member.write_bytes(b"invalid")
            with self.assertRaisesRegex(ValueError, "compressed manifest hash mismatch"):
                audit.build_audit(fixture(), root)

    def test_source_manifest_hash_mismatch_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path, release = documentary_fixture(root)
            release["transactions"]["inputManifestSha256"] = "wrong"
            path.write_text(json.dumps(release))
            with self.assertRaisesRegex(ValueError, "source manifest hash mismatch"):
                audit.build_audit(fixture(), root)

    def test_documentary_release_cannot_enable_official_statistics(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path, release = documentary_fixture(root)
            release["officialRecordEligible"] = True
            path.write_text(json.dumps(release))
            with self.assertRaisesRegex(ValueError, "gates must remain disabled"):
                audit.build_audit(fixture(), root)

    def test_database_build_report_keeps_scoped_classification_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "historical-data/observation-import-report.json"
            path.parent.mkdir()
            path.write_text(json.dumps({"league": "NA", "counts": {"observations": 20, "teamObservations": 5},
                "classificationCounts": {"verified": 22, "unavailable": 3},
                "productionIntegrated": False, "officialCountingEnabled": False}))
            result = audit.build_audit(fixture(), root)
            imported = result["inspectedObservationImport"]
            self.assertEqual(imported["classificationCounts"]["verified"], 22)
            self.assertFalse(imported["officialCountingEnabled"])
            self.assertIsNone(result["overallHistoricalCompleteness"])
            self.assertIsNone(result["datasets"]["nfl-gamebook"]["confidenceObservationCounts"]["verified"])

    def test_database_build_report_rejects_confidence_reconciliation_errors(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "historical-data/observation-import-report.json"
            path.parent.mkdir()
            path.write_text(json.dumps({"counts": {"observations": 20, "teamObservations": 5},
                                        "classificationCounts": {"verified": 20}}))
            with self.assertRaisesRegex(ValueError, "classification counts do not reconcile"):
                audit.build_audit(fixture(), root)


if __name__ == "__main__":
    unittest.main()
