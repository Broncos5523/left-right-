#!/usr/bin/env python3
"""Negative and positive checks for fail-closed HSRE observation selection.

Fixtures are synthetic schema tests, never reported as historical recovery tests.
"""
import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
NOW = '2026-12-11T00:00:00Z'
HASH = 'a' * 64


def database():
    db = sqlite3.connect(':memory:')
    db.execute('PRAGMA foreign_keys=ON')
    db.executescript((ROOT / 'database/historical-boxscores.sql').read_text())
    db.executescript((ROOT / 'database/historical-reconstruction.sql').read_text())
    return db


def insert(db, table, values):
    db.execute('INSERT INTO ' + table + ' VALUES (' + ','.join('?' for _ in values) + ')', values)


def fixture(db):
    insert(db, 'leagues', ['NHL', 'NHL', 'Hockey'])
    insert(db, 'seasons', ['NHL:1920', 'NHL', 1920, 1920, '1920'])
    insert(db, 'sources', ['source', 'Document', 'https://example.org', 'test', 'test', None, 'approved'])
    insert(db, 'source_releases', ['release', 'source', 'test', NOW, HASH, 'https://example.org/doc'])
    insert(db, 'teams', ['team', 'NHL', 'Team', None])
    insert(db, 'players', ['player', 'Player', None])
    insert(db, 'games', ['game', 'NHL:1920', '1920-01-01', 'regular', 'final', None, None, True, 'verified'])
    insert(db, 'game_teams', ['game', 'team', 'home', 1])
    insert(db, 'player_participation', ['game', 'team', 'player', 'played'])
    insert(db, 'raw_boxscores', ['raw-player', 'release', 'game', 'game', 'player_box', 'doc#p1', HASH, NOW])
    insert(db, 'raw_boxscores', ['raw-team', 'release', 'game', 'game', 'team_box', 'doc#p1', HASH, NOW])
    for name in ['player', 'team']:
        insert(db, name + '_identity_decisions', [name, 'approved', 'exact source ID; no cross-provider merge', 'fixture', NOW])
    insert(db, 'metrics', ['metric', 'NHL', 'Plus minus', 'count', 'sum', None, None])
    insert(db, 'statistical_definitions', ['definition', 'metric', 'v1', 'Fixture signed counting stat', 1900, 2099, 'fixture'])
    insert(db, 'reconstruction_runs', ['run', 'test-v1', HASH, HASH, HASH, 'exact', True, 'proof.json', NOW])


def observation(db, kind='player', value=-3, classification='verified', status='approved', evidence=True):
    prefix = 'p' if kind == 'player' else 't'
    keys = ['game', 'team'] + (['player'] if kind == 'player' else [])
    insert(db, kind + '_game_stats', [prefix, 'raw-' + kind] + keys + ['metric', 'game', 'reported' if classification == 'verified' else 'derived', value, 'observed'])
    insert(db, kind + '_stat_selection', keys + ['metric', prefix, 'fixture decision'])
    insert(db, 'observation_confidence', ['assessment-' + prefix, prefix if kind == 'player' else None, prefix if kind == 'team' else None, 'definition', classification, 'run' if classification == 'mathematically_reconstructed' else None, status, 'fixture' if status == 'approved' else None, NOW if status == 'approved' else None, 'fixture review' if status == 'approved' else None])
    if evidence:
        insert(db, 'observation_evidence', ['evidence-' + prefix, 'assessment-' + prefix, 'raw-' + kind, 'direct_document' if classification == 'verified' else 'verified_input', 'doc#row1', HASH, 'Original fixture value'])


class ConfidenceSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = database()
        fixture(self.db)

    def count(self, kind='player'):
        return self.db.execute('SELECT COUNT(*) FROM selected_' + kind + '_stats').fetchone()[0]

    def test_signed_and_evidence_zero_preserved(self):
        for kind, value in [('player', -3), ('team', 0)]:
            observation(self.db, kind, value)
            self.assertEqual(self.count(kind), 1)
            self.assertEqual(self.db.execute('SELECT recorded_total FROM ' + kind + '_season_counting_totals').fetchone()[0], value)

    def test_each_nonfactual_classification_is_excluded_even_if_approved(self):
        for classification in ['ai_estimated', 'unavailable', 'conflicting', 'not_applicable', 'not_historically_tracked', 'pending_verification']:
            with self.subTest(classification=classification):
                db = database(); fixture(db); observation(db, classification=classification)
                self.assertEqual(db.execute('SELECT COUNT(*) FROM selected_player_stats').fetchone()[0], 0)

    def test_reconstructed_needs_review_and_exact_validated_proof(self):
        observation(self.db, classification='mathematically_reconstructed', status='pending')
        self.assertEqual(self.count(), 0)
        self.db.execute("UPDATE observation_confidence SET review_status='approved',reviewed_by='reviewer',reviewed_at=?,review_evidence='validated proof'", [NOW])
        self.assertEqual(self.count(), 1)
        self.db.execute("UPDATE reconstruction_runs SET result_status='underdetermined'")
        self.assertEqual(self.count(), 0)
        self.db.execute("UPDATE reconstruction_runs SET result_status='exact',strict_validation_passed=FALSE")
        self.assertEqual(self.count(), 0)

    def test_unassessed_derived_values_do_not_enter_legacy_view(self):
        insert(self.db, 'player_game_stats', ['p', 'raw-player', 'game', 'team', 'player', 'metric', 'game', 'derived', 42, 'observed'])
        insert(self.db, 'player_stat_selection', ['game', 'team', 'player', 'metric', 'p', 'must not promote'])
        self.assertEqual(self.count(), 0)

    def test_evidence_is_required_and_must_match_direct_observation(self):
        observation(self.db, evidence=False)
        self.assertEqual(self.count(), 0)
        insert(self.db, 'observation_evidence', ['e', 'assessment-p', 'raw-team', 'direct_document', 'doc#unrelated', HASH, 'Different observation'])
        self.assertEqual(self.count(), 0)
        self.db.execute("UPDATE observation_evidence SET raw_id='raw-player'")
        self.assertEqual(self.count(), 1)

    def test_source_identity_definition_and_participation_gates(self):
        observation(self.db)
        mutations = [
            ("UPDATE sources SET use_status='restricted'", "UPDATE sources SET use_status='approved'"),
            ("UPDATE player_identity_decisions SET decision='pending'", "UPDATE player_identity_decisions SET decision='approved'"),
            ("UPDATE team_identity_decisions SET decision='pending'", "UPDATE team_identity_decisions SET decision='approved'"),
            ("UPDATE games SET identity_status='source_only'", "UPDATE games SET identity_status='verified'"),
            ("UPDATE games SET phase='unknown'", "UPDATE games SET phase='regular'"),
            ("UPDATE statistical_definitions SET valid_from=1921", "UPDATE statistical_definitions SET valid_from=1900"),
            ("UPDATE player_participation SET participation='unknown'", "UPDATE player_participation SET participation='played'"),
            ("UPDATE player_game_stats SET value_kind='derived'", "UPDATE player_game_stats SET value_kind='reported'"),
            ("UPDATE player_game_stats SET segment_key='stint1'", "UPDATE player_game_stats SET segment_key='game'"),
        ]
        for mutation, restore in mutations:
            with self.subTest(mutation=mutation):
                self.db.execute(mutation); self.assertEqual(self.count(), 0)
                self.db.execute(restore); self.assertEqual(self.count(), 1)

    def test_missing_never_zero_and_estimate_store_never_selected(self):
        observation(self.db)
        self.db.execute("UPDATE player_game_stats SET value=NULL,availability='not_tracked'")
        insert(self.db, 'statistical_estimates', ['estimate', 'game', 'team', 'player', 'metric', 'definition', 0, -2, 2, 'model-v1', 'fixture evidence', HASH, NOW, 'ai_estimated'])
        self.assertEqual(self.count(), 0)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM player_season_counting_totals').fetchone()[0], 0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE player_game_stats SET value=0 WHERE observation_id='p'")

    def test_season_totals_exclude_unofficial_nonfinal_or_unclassified_games(self):
        observation(self.db)
        for statement in ["UPDATE games SET official_counting=FALSE", "UPDATE games SET status='scheduled'", "UPDATE games SET phase='exhibition'", "UPDATE games SET phase='preseason'", "UPDATE games SET phase='allstar'"]:
            with self.subTest(statement=statement):
                self.db.execute(statement)
                self.assertEqual(self.db.execute('SELECT COUNT(*) FROM player_season_counting_totals').fetchone()[0], 0)
                self.db.execute("UPDATE games SET official_counting=TRUE,status='final',phase='regular'")

    def test_approval_requires_recorded_reviewer_and_provenance(self):
        observation(self.db, status='pending')
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE observation_confidence SET review_status='approved'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE observation_confidence SET classification='mathematically_reconstructed'")

    def test_rates_are_not_counting_totals(self):
        observation(self.db)
        self.db.execute("UPDATE metrics SET aggregation='none'")
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM player_season_counting_totals').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
