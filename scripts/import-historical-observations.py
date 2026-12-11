#!/usr/bin/env python3
"""Import normalized Retrosheet NA observations into a confidence-gated SQLite DB.

No network access. Only source-reported values are imported; reconstructions and
estimates are never inferred by this importer. Existing databases are replaced
only when --replace is supplied. Missing values remain NULL. Identities stay in
Retrosheet's namespace; no cross-provider/franchise merge is attempted.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import sqlite3
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
METADATA = {'b_lp', 'b_seq', 'p_seq', 'd_seq', 'd_pos'}
NONADDITIVE = {'p_noout'}
CATEGORIES = ('batting', 'pitching', 'fielding')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False)


def insert(db, table, values):
    db.execute('INSERT INTO ' + table + ' VALUES (' + ','.join('?' for _ in values) + ')', values)


def import_archive(source, output, reviewer=None, review_evidence=None, official_counting=False, replace=False):
    source = pathlib.Path(source); output = pathlib.Path(output)
    if output.exists() and not replace:
        raise FileExistsError('Output exists; use --replace to rebuild deliberately')
    if bool(reviewer) != bool(review_evidence):
        raise ValueError('Both reviewer and source review evidence are required for promotion')
    manifest = json.loads((source / 'manifest.json').read_text())
    if manifest.get('league') != 'NA' or 'retrosheet' not in str(manifest.get('source', '')).lower():
        raise ValueError('This adapter accepts attributed Retrosheet National Association data only')
    if not str(manifest.get('attribution', '')).strip():
        raise ValueError('Retrosheet attribution is required')
    promoted = reviewer is not None
    now = datetime.now(timezone.utc).isoformat()
    output.parent.mkdir(parents=True, exist_ok=True)
    # Build a sibling staging DB and atomically replace only after all checks pass.
    temporary = output.with_name(output.name + '.building')
    if temporary.exists():
        temporary.unlink()
    db = sqlite3.connect(temporary)
    db.execute('PRAGMA foreign_keys=ON')
    counts = collections.Counter(); identities = set(); teams = set(); metrics = set(); gids = set()
    try:
        db.executescript((ROOT / 'database/historical-boxscores.sql').read_text())
        db.executescript((ROOT / 'database/historical-reconstruction.sql').read_text())
        insert(db, 'leagues', ['NA', 'MLB', 'National Association (separate historical competition)'])
        insert(db, 'sources', ['retrosheet', 'Retrosheet via pinned Chadwick mirror', manifest['source'], 'Retrosheet attribution required', manifest['attribution'], review_evidence or 'https://www.retrosheet.org/notice.txt', 'approved' if promoted else 'unreviewed'])
        for season in manifest['coverage']:
            year = season['year']; sid = 'NA:' + str(year)
            insert(db, 'seasons', [sid, 'NA', year, year, str(year)])
            for path in sorted((source / 'seasons' / str(year)).glob('*.json')):
                if path.name == 'index.json':
                    continue
                raw_bytes = path.read_bytes(); payload = json.loads(raw_bytes)
                file_sha = digest(raw_bytes)
                release = 'retrosheet-na:' + str(year) + ':' + path.stem
                source_sha = season.get('sourceSha256')
                if source_sha is not None and (not isinstance(source_sha, str) or len(source_sha) != 64):
                    raise ValueError('Invalid upstream source hash')
                insert(db, 'source_releases', [release, 'retrosheet', 'EBN normalized; original SHA256=' + str(source_sha), now, file_sha, manifest['source']])
                for game in payload['games']:
                    gid = 'retrosheet-na:' + game['id']
                    if gid in gids:
                        raise ValueError('Duplicate source game ID ' + gid)
                    gids.add(gid); counts['games'] += 1
                    if game.get('phase') != 'regular' or game.get('league') != 'NA':
                        raise ValueError('Unexpected competition scope')
                    scores = [game['awayScore'], game['homeScore']]
                    if any(type(x) is not int or x < 0 for x in scores):
                        raise ValueError('Invalid final score')
                    # Exact IDs are source-specific; review must accept identity evidence.
                    insert(db, 'games', [gid, sid, game['date'], 'regular', 'final', None, None, official_counting, 'verified' if promoted else 'source_only'])
                    insert(db, 'game_aliases', ['retrosheet', game['id'], gid, 'exact_source_id', str(path) + '#' + game['id']])
                    for side, team, score in [('away', game['away'], scores[0]), ('home', game['home'], scores[1])]:
                        tid = 'retrosheet-na:' + team
                        if tid not in teams:
                            teams.add(tid)
                            insert(db, 'teams', [tid, 'NA', team, None])
                            insert(db, 'team_identity_decisions', [tid, 'approved' if promoted else 'pending', 'Exact source team ID, franchise continuity not inferred', reviewer or 'import-staging', now])
                        insert(db, 'game_teams', [gid, tid, side, score])
                    raw_id = gid + ':player-box'
                    locator = str(path) + '#game=' + game['id']
                    insert(db, 'raw_boxscores', [raw_id, release, gid, game['id'], 'player_box', locator, digest(encoded(game).encode()), now])
                    insert(db, 'game_coverage', [gid, release, 'result', 'complete', locator + ':documented-score'])
                    insert(db, 'game_coverage', [gid, release, 'player_box', 'partial', 'Source rows retained; not all historical fields/participants certified'])
                    insert(db, 'game_coverage', [gid, release, 'team_box', 'partial' if game.get('teamStats') else 'unknown', 'Only explicit source team rows; no inferred player totals'])
                    insert(db, 'game_coverage', [gid, release, 'lineup', 'partial' if game.get('startingLineups') else 'unknown', 'Only documented starting lineups; no inferred substitutions'])
                    insert(db, 'game_coverage', [gid, release, 'play_by_play', 'missing', 'No play-by-play observations imported by EBN adapter'])
                    participants = set()
                    for category in CATEGORIES:
                        row_frequency = collections.Counter((r['playerId'], r['teamId']) for r in game[category])
                        for row_index, row in enumerate(game[category]):
                            pid = 'retrosheet:' + row['playerId']; tid = 'retrosheet-na:' + row['teamId']
                            if row['teamId'] not in (game['away'], game['home']):
                                raise ValueError('Player row belongs to unknown team')
                            if pid not in identities:
                                identities.add(pid)
                                insert(db, 'players', [pid, row.get('name') or row['playerId'], None])
                                insert(db, 'player_aliases', ['retrosheet', row['playerId'], pid, 'exact_source_id', locator])
                                insert(db, 'player_identity_decisions', [pid, 'approved' if promoted else 'pending', 'Source-stable ID; no fuzzy name merge', reviewer or 'import-staging', now])
                            if (tid, pid) not in participants:
                                participants.add((tid, pid)); counts['participations'] += 1
                                insert(db, 'player_participation', [gid, tid, pid, 'played'])
                            row_evidence = row.get('evidence', {})
                            if promoted and (row_evidence.get('sourceSha256') != source_sha or row_evidence.get('sourceGameId') != game['id'] or not row_evidence.get('sourceUrl')):
                                raise ValueError('Cannot promote a row without matching original source evidence')
                            row_id = game['id'] + ':' + category[0] + ':' + str(row_index)
                            row_record = encoded(row)
                            insert(db, 'source_stat_rows', [row_id, raw_id, row_evidence.get('sourceUrl', locator), row_evidence.get('sourceSha256', file_sha), digest(row_record.encode()), row_record])
                            counts['sourceRows'] += 1
                            whole_game = row_frequency[(row['playerId'], row['teamId'])] == 1
                            segment = 'game' if whole_game else category + ':source-row:' + str(row_index)
                            for field, value in row['stats'].items():
                                if field in METADATA:
                                    counts['metadataFields'] += 1
                                    continue
                                if value is not None and (type(value) is not int or value < 0):
                                    raise ValueError('Invalid source counting value')
                                metric = 'MLB:EBN:' + field; definition = metric + ':v1'
                                if metric not in metrics:
                                    metrics.add(metric)
                                    insert(db, 'metrics', [metric, 'MLB', 'Retrosheet EBN ' + field, 'count', 'none' if field in NONADDITIVE else 'sum', None, None])
                                    insert(db, 'statistical_definitions', [definition, metric, 'EBN-v1', 'Original Retrosheet EBN field ' + field + '; source definitions preserved', 1871, 1875, 'https://github.com/chadwickbureau/chadwick/blob/master/src/cwlib/box.c'])
                                oid = 'rsna:' + row_id + ':' + field
                                insert(db, 'player_game_stats', [oid, raw_id, gid, tid, pid, metric, segment, 'reported', value, 'observed' if value is not None else 'missing'])
                                classification = 'unavailable' if value is None else ('verified' if game.get('scoreReconciled') is True else 'pending_verification')
                                approval = promoted and value is not None and classification == 'verified'
                                assessment = oid
                                insert(db, 'observation_confidence', [assessment, oid, None, definition, classification, None, 'approved' if approval else 'pending', reviewer if approval else None, now if approval else None, 'retrosheet-source-review-v1' if approval else None])
                                insert(db, 'observation_evidence', [oid, assessment, raw_id, 'direct_document', 'source_stat_rows:' + row_id + '#' + field, row_evidence.get('sourceSha256', file_sha), field + '=' + encoded(value)])
                                counts['observations'] += 1
                                counts['nonNullObservations' if value is not None else 'unavailableObservations'] += 1
                                if approval and whole_game:
                                    insert(db, 'player_stat_selection', [gid, tid, pid, metric, oid, 'retrosheet-source-review-v1'])
                                    counts['selectedObservations'] += 1
                    if game.get('teamStats'):
                        team_raw = gid + ':team-box'
                        insert(db, 'raw_boxscores', [team_raw, release, gid, game['id'], 'team_box', locator + ':teamStats', digest(encoded(game['teamStats']).encode()), now])
                        team_frequency = collections.Counter(row['teamId'] for row in game['teamStats'])
                        for row_index, row in enumerate(game['teamStats']):
                            if row['teamId'] not in (game['away'], game['home']):
                                raise ValueError('Unknown source team')
                            tid = 'retrosheet-na:' + row['teamId']
                            ev = row.get('evidence', {})
                            if promoted and (ev.get('sourceSha256') != source_sha or ev.get('sourceGameId') != game['id'] or not ev.get('sourceUrl')):
                                raise ValueError('Cannot promote team row without original source evidence')
                            row_id = game['id'] + ':t:' + str(row_index)
                            row_record = encoded(row)
                            insert(db, 'source_stat_rows', [row_id, team_raw, ev.get('sourceUrl', locator), ev.get('sourceSha256', file_sha), digest(row_record.encode()), row_record])
                            counts['teamSourceRows'] += 1
                            for field, value in row['stats'].items():
                                if value is not None and (type(value) is not int or value < 0):
                                    raise ValueError('Invalid source team counting value')
                                metric = 'MLB:EBN:' + field; definition = metric + ':v1'
                                if metric not in metrics:
                                    metrics.add(metric)
                                    insert(db, 'metrics', [metric, 'MLB', 'Retrosheet EBN ' + field, 'count', 'sum', None, None])
                                    insert(db, 'statistical_definitions', [definition, metric, 'EBN-v1', 'Original source team field ' + field, 1871, 1875, 'https://github.com/chadwickbureau/chadwick/blob/master/src/cwlib/box.c'])
                                oid = 'rsna:' + row_id + ':' + field
                                segment = 'game' if team_frequency[row['teamId']] == 1 else 'team:source-row:' + str(row_index)
                                insert(db, 'team_game_stats', [oid, team_raw, gid, tid, metric, segment, 'reported', value, 'observed' if value is not None else 'missing'])
                                classification = 'unavailable' if value is None else ('verified' if game.get('scoreReconciled') is True else 'pending_verification')
                                approval = promoted and value is not None and classification == 'verified'
                                assessment = oid
                                insert(db, 'observation_confidence', [assessment, None, oid, definition, classification, None, 'approved' if approval else 'pending', reviewer if approval else None, now if approval else None, 'retrosheet-source-review-v1' if approval else None])
                                insert(db, 'observation_evidence', [oid, assessment, team_raw, 'direct_document', 'source_stat_rows:' + row_id + '#' + field, ev.get('sourceSha256', file_sha), field + '=' + encoded(value)])
                                counts['teamObservations'] += 1
                                counts['nonNullTeamObservations' if value is not None else 'unavailableTeamObservations'] += 1
                                if approval and segment == 'game':
                                    insert(db, 'team_stat_selection', [gid, tid, metric, oid, 'retrosheet-source-review-v1'])
            expected = season.get('games')
            actual = db.execute('SELECT COUNT(*) FROM games WHERE season_id=?', [sid]).fetchone()[0]
            if expected is not None and actual != expected:
                raise ValueError('Manifest/game count mismatch for ' + str(year))
        violations = db.execute('PRAGMA foreign_key_check').fetchall()
        if violations:
            raise ValueError('Foreign key violations: ' + str(violations[:5]))
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('SQLite integrity check failed')
        counts['players'] = len(identities); counts['teams'] = len(teams); counts['metrics'] = len(metrics)
        counts['selectedObservations'] = db.execute('SELECT COUNT(*) FROM selected_player_stats').fetchone()[0]
        counts['selectedTeamObservations'] = db.execute('SELECT COUNT(*) FROM selected_team_stats').fetchone()[0]
        counts['sourceRowsStoredOnce'] = db.execute('SELECT COUNT(*) FROM source_stat_rows').fetchone()[0]
        counts['recordedPlayerSeasonMetricTotals'] = db.execute('SELECT COUNT(*) FROM player_season_recorded_totals').fetchone()[0]
        counts['recordedPlayerCareerMetricTotals'] = db.execute('SELECT COUNT(*) FROM player_career_recorded_totals').fetchone()[0]
        counts['aiEstimatedObservations'] = db.execute('SELECT COUNT(*) FROM statistical_estimates').fetchone()[0]
        classifications = dict(db.execute('SELECT classification,COUNT(*) FROM observation_confidence GROUP BY classification').fetchall())
        db.commit(); db.close(); temporary.replace(output)
        return {'schema': 1, 'league': 'NA', 'counts': dict(counts), 'classificationCounts': classifications, 'databaseIntegrity': 'passed', 'foreignKeyCheck': 'passed', 'source': manifest['source'], 'attribution': manifest['attribution'], 'sourceReviewEvidence': review_evidence, 'reviewer': reviewer, 'officialCountingEnabled': official_counting, 'productionIntegrated': False, 'databaseSha256': digest(output.read_bytes()), 'limitations': ['Namespaced source identities; no cross-provider or franchise continuity merges', 'Partial source box scores; imported observations are not a complete historical denominator', 'Team box statistics use only explicit source team rows', 'Repeated category rows remain separate source stints; no unproved aggregation', 'NA records remain separate from MLB official major-league records']}
    except Exception:
        db.close()
        temporary.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, type=pathlib.Path)
    parser.add_argument('--output', required=True, type=pathlib.Path)
    parser.add_argument('--report', type=pathlib.Path)
    parser.add_argument('--reviewer')
    parser.add_argument('--source-review-evidence')
    parser.add_argument('--official-competition', action='store_true', help='Enable NA-only official-competition totals after competition classification review')
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    report = import_archive(args.input, args.output, args.reviewer, args.source_review_evidence, args.official_competition, args.replace)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
