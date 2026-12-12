#!/usr/bin/env python3
"""Synthetic adapter safety tests; actual historical import reported separately."""
import copy
import importlib.util
import json
import pathlib
import sqlite3
import tempfile
import unittest

PATH = pathlib.Path(__file__).with_name('import-historical-observations.py')
SPEC = importlib.util.spec_from_file_location('historical_import', PATH)
MODULE = importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(MODULE)
HASH = 'a' * 64


def archive(path, mutate=None):
    evidence = {'sourceUrl': 'https://example.org/1871.EBN#L1', 'sourceSha256': HASH, 'sourceGameId': 'TEST187101010'}
    player = {'playerId': 'player1', 'teamId': 'AWY', 'name': 'Fixture Player', 'stats': {'b_lp': 1, 'b_seq': 1, 'b_h': 0, 'b_r': None}, 'evidence': evidence}
    game = {'id': 'TEST187101010', 'date': '1871-01-01', 'away': 'AWY', 'home': 'HOM', 'awayScore': 0, 'homeScore': 0, 'league': 'NA', 'phase': 'regular', 'scoreReconciled': True, 'batting': [player], 'pitching': [], 'fielding': [], 'teamStats': [{'teamId': 'AWY', 'stats': {'t_lob': 0}, 'evidence': evidence}]}
    if mutate:
        mutate(game)
    month = path / 'seasons/1871/1871-01.json'; month.parent.mkdir(parents=True)
    month.write_text(json.dumps({'games': [game]}))
    (path / 'manifest.json').write_text(json.dumps({'league': 'NA', 'source': 'https://github.com/chadwickbureau/retrosheet/tree/pin', 'attribution': 'Fixture attribution', 'coverage': [{'year': 1871, 'games': 1, 'sourceSha256': HASH}]}))


class ImportSafetyTests(unittest.TestCase):
    def run_import(self, mutate=None, promoted=False):
        directory = tempfile.TemporaryDirectory(); self.addCleanup(directory.cleanup)
        base = pathlib.Path(directory.name); source = base / 'source'; source.mkdir()
        archive(source, mutate)
        output = base / 'historical.sqlite'
        report = MODULE.import_archive(source, output, 'fixture-reviewer' if promoted else None, 'fixture-document-review' if promoted else None)
        db = sqlite3.connect(output); self.addCleanup(db.close)
        return report, db

    def test_staging_preserves_values_but_never_promotes_unreviewed_sources(self):
        report, db = self.run_import()
        self.assertEqual(report['counts']['observations'], 2)
        self.assertEqual(report['counts']['selectedObservations'], 0)
        self.assertEqual(db.execute("SELECT value FROM player_game_stats WHERE metric_id='MLB:EBN:b_h'").fetchone()[0], 0)
        self.assertIsNone(db.execute("SELECT value FROM player_game_stats WHERE metric_id='MLB:EBN:b_r'").fetchone()[0])
        self.assertEqual(db.execute('SELECT COUNT(*) FROM statistical_estimates').fetchone()[0], 0)

    def test_source_review_selects_only_direct_supported_player_and_team_values(self):
        report, db = self.run_import(promoted=True)
        self.assertEqual(report['counts']['selectedObservations'], 1)
        self.assertEqual(report['counts']['selectedTeamObservations'], 1)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_season_counting_totals').fetchone()[0], 0)
        self.assertFalse(report['officialCountingEnabled'])
        self.assertFalse(report['productionIntegrated'])
        self.assertEqual(db.execute('SELECT content_sha256 FROM observation_evidence LIMIT 1').fetchone()[0], HASH)

    def test_missing_original_evidence_cannot_be_promoted(self):
        with self.assertRaisesRegex(ValueError, 'matching original source evidence'):
            self.run_import(lambda g: g['batting'][0].pop('evidence'), True)

    def test_repeated_category_rows_remain_unselected_source_stints(self):
        def mutate(game):
            second = copy.deepcopy(game['batting'][0]); second['stats']['b_seq'] = 2
            game['batting'].append(second)
        report, db = self.run_import(mutate, True)
        self.assertEqual(report['counts']['selectedObservations'], 0)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_game_stats').fetchone()[0], 4)
        self.assertEqual(db.execute('SELECT COUNT(DISTINCT segment_key) FROM player_game_stats').fetchone()[0], 2)

    def test_conflicted_score_scope_keeps_observations_pending(self):
        report, db = self.run_import(lambda g: g.update(scoreReconciled=False), True)
        self.assertEqual(report['counts']['selectedObservations'], 0)
        self.assertEqual(report['counts']['selectedTeamObservations'], 0)

    def test_unknown_team_row_and_unsupported_negative_count_rejected(self):
        for field, value in [('teamId', 'UNKNOWN'), ('stats', {'b_h': -1})]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.run_import(lambda g: g['batting'][0].update({field: value}), True)


if __name__ == '__main__':
    unittest.main()
