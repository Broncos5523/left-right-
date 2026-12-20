-- HSRE confidence migration v1. Apply after historical-boxscores.sql.
-- Common SQLite / DuckDB / PostgreSQL SQL; application-generated stable IDs.
-- Legacy observations require assessments before they re-enter selected totals.
CREATE TABLE statistical_definitions (
  definition_id VARCHAR PRIMARY KEY,
  metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id),
  version_label VARCHAR NOT NULL, description VARCHAR NOT NULL,
  valid_from INTEGER NOT NULL, valid_through INTEGER NOT NULL,
  evidence VARCHAR NOT NULL CHECK(LENGTH(TRIM(evidence))>0),
  CHECK(valid_through>=valid_from), UNIQUE(metric_id,version_label)
);
CREATE TABLE player_identity_decisions (
  player_id VARCHAR PRIMARY KEY REFERENCES players(player_id),
  decision VARCHAR NOT NULL CHECK(decision IN ('approved','pending','rejected')),
  evidence VARCHAR NOT NULL CHECK(LENGTH(TRIM(evidence))>0),
  reviewed_by VARCHAR NOT NULL CHECK(LENGTH(TRIM(reviewed_by))>0),
  reviewed_at TIMESTAMP NOT NULL
);
CREATE TABLE team_identity_decisions (
  team_id VARCHAR PRIMARY KEY REFERENCES teams(team_id),
  decision VARCHAR NOT NULL CHECK(decision IN ('approved','pending','rejected')),
  evidence VARCHAR NOT NULL CHECK(LENGTH(TRIM(evidence))>0),
  reviewed_by VARCHAR NOT NULL CHECK(LENGTH(TRIM(reviewed_by))>0),
  reviewed_at TIMESTAMP NOT NULL
);
CREATE TABLE reconstruction_runs (
  run_id VARCHAR PRIMARY KEY, solver_version VARCHAR NOT NULL,
  input_sha256 VARCHAR NOT NULL CHECK(LENGTH(input_sha256)=64),
  output_sha256 VARCHAR NOT NULL CHECK(LENGTH(output_sha256)=64),
  validation_report_sha256 VARCHAR NOT NULL CHECK(LENGTH(validation_report_sha256)=64),
  result_status VARCHAR NOT NULL CHECK(result_status IN ('exact','underdetermined','conflict','insufficient_evidence','resource_limit')),
  strict_validation_passed BOOLEAN NOT NULL,
  proof_locator VARCHAR NOT NULL CHECK(LENGTH(TRIM(proof_locator))>0),
  created_at TIMESTAMP NOT NULL
);
CREATE TABLE observation_confidence (
  assessment_id VARCHAR PRIMARY KEY,
  player_observation_id VARCHAR UNIQUE REFERENCES player_game_stats(observation_id),
  team_observation_id VARCHAR UNIQUE REFERENCES team_game_stats(observation_id),
  definition_id VARCHAR NOT NULL REFERENCES statistical_definitions(definition_id),
  classification VARCHAR NOT NULL CHECK(classification IN (
    'verified','mathematically_reconstructed','ai_estimated','unavailable',
    'conflicting','not_applicable','not_historically_tracked','pending_verification')),
  reconstruction_run_id VARCHAR REFERENCES reconstruction_runs(run_id),
  review_status VARCHAR NOT NULL CHECK(review_status IN ('pending','approved','rejected')),
  reviewed_by VARCHAR, reviewed_at TIMESTAMP, review_evidence VARCHAR,
  CHECK((player_observation_id IS NOT NULL AND team_observation_id IS NULL)
     OR (player_observation_id IS NULL AND team_observation_id IS NOT NULL)),
  CHECK(classification<>'mathematically_reconstructed' OR reconstruction_run_id IS NOT NULL),
  CHECK(review_status<>'approved' OR
    (reviewed_by IS NOT NULL AND LENGTH(TRIM(reviewed_by))>0 AND reviewed_at IS NOT NULL
     AND review_evidence IS NOT NULL AND LENGTH(TRIM(review_evidence))>0))
);
-- Store each original normalized source row once, with its upstream locator/hash.
-- observation_evidence.locator can address source_stat_rows:<row_id>#<field>.
CREATE TABLE source_stat_rows (
  source_row_id VARCHAR PRIMARY KEY,
  raw_id VARCHAR NOT NULL REFERENCES raw_boxscores(raw_id),
  source_locator VARCHAR NOT NULL CHECK(LENGTH(TRIM(source_locator))>0),
  source_sha256 VARCHAR NOT NULL CHECK(LENGTH(source_sha256)=64),
  row_sha256 VARCHAR NOT NULL CHECK(LENGTH(row_sha256)=64),
  original_record VARCHAR NOT NULL CHECK(LENGTH(TRIM(original_record))>0)
);
CREATE TABLE observation_evidence (
  evidence_id VARCHAR PRIMARY KEY,
  assessment_id VARCHAR NOT NULL REFERENCES observation_confidence(assessment_id),
  raw_id VARCHAR NOT NULL REFERENCES raw_boxscores(raw_id),
  evidence_kind VARCHAR NOT NULL CHECK(evidence_kind IN ('direct_document','verified_input','constraint')),
  locator VARCHAR NOT NULL CHECK(LENGTH(TRIM(locator))>0),
  content_sha256 VARCHAR NOT NULL CHECK(LENGTH(content_sha256)=64),
  original_evidence VARCHAR NOT NULL CHECK(LENGTH(TRIM(original_evidence))>0)
);
CREATE INDEX observation_evidence_assessment_idx ON observation_evidence(assessment_id);
CREATE INDEX observation_evidence_raw_idx ON observation_evidence(raw_id);
-- Estimates have their own analytical store. No official-total view reads it.
CREATE TABLE statistical_estimates (
  estimate_id VARCHAR PRIMARY KEY,
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL,
  player_id VARCHAR REFERENCES players(player_id),
  metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id),
  definition_id VARCHAR NOT NULL REFERENCES statistical_definitions(definition_id),
  estimated_value DECIMAL(24,8), lower_bound DECIMAL(24,8), upper_bound DECIMAL(24,8),
  model_version VARCHAR NOT NULL, evidence VARCHAR NOT NULL CHECK(LENGTH(TRIM(evidence))>0),
  input_sha256 VARCHAR NOT NULL CHECK(LENGTH(input_sha256)=64),
  created_at TIMESTAMP NOT NULL,
  classification VARCHAR NOT NULL CHECK(classification='ai_estimated'),
  FOREIGN KEY(game_id,team_id) REFERENCES game_teams(game_id,team_id),
  CHECK(estimated_value IS NOT NULL OR lower_bound IS NOT NULL OR upper_bound IS NOT NULL),
  CHECK(lower_bound IS NULL OR upper_bound IS NULL OR lower_bound<=upper_bound),
  CHECK(estimated_value IS NULL OR lower_bound IS NULL OR estimated_value>=lower_bound),
  CHECK(estimated_value IS NULL OR upper_bound IS NULL OR estimated_value<=upper_bound)
);

CREATE VIEW approved_observation_assessments AS
SELECT a.* FROM observation_confidence a
WHERE a.review_status='approved'
AND (a.classification='verified' OR
  (a.classification='mathematically_reconstructed' AND EXISTS (
    SELECT 1 FROM reconstruction_runs rr WHERE rr.run_id=a.reconstruction_run_id
      AND rr.result_status='exact' AND rr.strict_validation_passed)))
AND EXISTS (
  SELECT 1 FROM observation_evidence e
  JOIN raw_boxscores r ON r.raw_id=e.raw_id
  JOIN source_releases sr ON sr.release_id=r.release_id
  JOIN sources so ON so.source_id=sr.source_id
  WHERE e.assessment_id=a.assessment_id AND so.use_status='approved'
    AND (a.classification<>'verified' OR
      (e.evidence_kind='direct_document' AND
       (e.raw_id=(SELECT p.raw_id FROM player_game_stats p WHERE p.observation_id=a.player_observation_id)
        OR e.raw_id=(SELECT p.raw_id FROM team_game_stats p WHERE p.observation_id=a.team_observation_id))))
)
AND NOT EXISTS (
  SELECT 1 FROM observation_evidence e
  JOIN raw_boxscores r ON r.raw_id=e.raw_id
  JOIN source_releases sr ON sr.release_id=r.release_id
  JOIN sources so ON so.source_id=sr.source_id
  WHERE e.assessment_id=a.assessment_id AND so.use_status<>'approved'
);

DROP VIEW player_season_counting_totals;
DROP VIEW selected_player_stats;
DROP VIEW selected_team_stats;
CREATE VIEW selected_player_stats AS
SELECT p.game_id,p.team_id,p.player_id,p.metric_id,p.value,p.raw_id,
  a.classification,a.definition_id,a.assessment_id
FROM player_game_stats p JOIN player_stat_selection s
ON p.observation_id=s.observation_id AND p.game_id=s.game_id AND p.team_id=s.team_id
  AND p.player_id=s.player_id AND p.metric_id=s.metric_id
JOIN raw_boxscores r ON r.raw_id=p.raw_id AND r.game_id=p.game_id AND r.kind='player_box'
JOIN source_releases sr ON sr.release_id=r.release_id
JOIN sources so ON so.source_id=sr.source_id
JOIN approved_observation_assessments a ON a.player_observation_id=p.observation_id
JOIN statistical_definitions d ON d.definition_id=a.definition_id AND d.metric_id=p.metric_id
JOIN games g ON g.game_id=p.game_id
JOIN seasons se ON se.season_id=g.season_id
JOIN teams t ON t.team_id=p.team_id AND t.league_id=se.league_id
JOIN player_identity_decisions pi ON pi.player_id=p.player_id AND pi.decision='approved'
JOIN team_identity_decisions ti ON ti.team_id=p.team_id AND ti.decision='approved'
JOIN player_participation pp ON pp.game_id=p.game_id AND pp.team_id=p.team_id
  AND pp.player_id=p.player_id AND pp.participation='played'
WHERE p.availability='observed' AND p.segment_key='game'
  AND p.value_kind IN ('reported','official','derived') AND so.use_status='approved'
  AND (a.classification<>'verified' OR p.value_kind IN ('reported','official'))
  AND g.identity_status='verified' AND g.phase<>'unknown'
  AND se.start_year>=d.valid_from AND se.end_year<=d.valid_through;
CREATE VIEW selected_team_stats AS
SELECT p.game_id,p.team_id,p.metric_id,p.value,p.raw_id,
  a.classification,a.definition_id,a.assessment_id
FROM team_game_stats p JOIN team_stat_selection s
ON p.observation_id=s.observation_id AND p.game_id=s.game_id AND p.team_id=s.team_id
  AND p.metric_id=s.metric_id
JOIN raw_boxscores r ON r.raw_id=p.raw_id AND r.game_id=p.game_id AND r.kind='team_box'
JOIN source_releases sr ON sr.release_id=r.release_id
JOIN sources so ON so.source_id=sr.source_id
JOIN approved_observation_assessments a ON a.team_observation_id=p.observation_id
JOIN statistical_definitions d ON d.definition_id=a.definition_id AND d.metric_id=p.metric_id
JOIN games g ON g.game_id=p.game_id
JOIN seasons se ON se.season_id=g.season_id
JOIN teams t ON t.team_id=p.team_id AND t.league_id=se.league_id
JOIN team_identity_decisions ti ON ti.team_id=p.team_id AND ti.decision='approved'
WHERE p.availability='observed' AND p.segment_key='game'
  AND p.value_kind IN ('reported','official','derived') AND so.use_status='approved'
  AND (a.classification<>'verified' OR p.value_kind IN ('reported','official'))
  AND g.identity_status='verified' AND g.phase<>'unknown'
  AND se.start_year>=d.valid_from AND se.end_year<=d.valid_through;
CREATE VIEW player_season_counting_totals AS
SELECT g.season_id,g.phase,p.player_id,p.metric_id,p.definition_id,
  SUM(p.value) AS recorded_total,COUNT(DISTINCT p.game_id) AS observed_games,
  SUM(CASE WHEN p.classification='mathematically_reconstructed' THEN 1 ELSE 0 END) AS reconstructed_games
FROM selected_player_stats p JOIN games g ON g.game_id=p.game_id
JOIN metrics m ON m.metric_id=p.metric_id
WHERE g.status='final' AND g.official_counting AND g.phase IN ('regular','postseason') AND m.aggregation='sum'
GROUP BY g.season_id,g.phase,p.player_id,p.metric_id,p.definition_id;
CREATE VIEW team_season_counting_totals AS
SELECT g.season_id,g.phase,p.team_id,p.metric_id,p.definition_id,
  SUM(p.value) AS recorded_total,COUNT(DISTINCT p.game_id) AS observed_games,
  SUM(CASE WHEN p.classification='mathematically_reconstructed' THEN 1 ELSE 0 END) AS reconstructed_games
FROM selected_team_stats p JOIN games g ON g.game_id=p.game_id
JOIN metrics m ON m.metric_id=p.metric_id
WHERE g.status='final' AND g.official_counting AND g.phase IN ('regular','postseason') AND m.aggregation='sum'
GROUP BY g.season_id,g.phase,p.team_id,p.metric_id,p.definition_id;
-- Recorded-sample totals remain useful even when official counting is unapproved.
-- Keep competition classification visible and never relabel these as complete.
CREATE VIEW player_season_recorded_totals AS
SELECT se.league_id,g.season_id,g.phase,g.official_counting,p.player_id,p.metric_id,p.definition_id,
  SUM(p.value) AS recorded_total,COUNT(DISTINCT p.game_id) AS observed_games,
  SUM(CASE WHEN p.classification='mathematically_reconstructed' THEN 1 ELSE 0 END) AS reconstructed_games
FROM selected_player_stats p JOIN games g ON g.game_id=p.game_id
JOIN seasons se ON se.season_id=g.season_id JOIN metrics m ON m.metric_id=p.metric_id
WHERE g.status='final' AND m.aggregation='sum'
GROUP BY se.league_id,g.season_id,g.phase,g.official_counting,p.player_id,p.metric_id,p.definition_id;
CREATE VIEW team_season_recorded_totals AS
SELECT se.league_id,g.season_id,g.phase,g.official_counting,p.team_id,p.metric_id,p.definition_id,
  SUM(p.value) AS recorded_total,COUNT(DISTINCT p.game_id) AS observed_games,
  SUM(CASE WHEN p.classification='mathematically_reconstructed' THEN 1 ELSE 0 END) AS reconstructed_games
FROM selected_team_stats p JOIN games g ON g.game_id=p.game_id
JOIN seasons se ON se.season_id=g.season_id JOIN metrics m ON m.metric_id=p.metric_id
WHERE g.status='final' AND m.aggregation='sum'
GROUP BY se.league_id,g.season_id,g.phase,g.official_counting,p.team_id,p.metric_id,p.definition_id;
CREATE VIEW player_career_recorded_totals AS
SELECT league_id,phase,official_counting,player_id,metric_id,definition_id,
  SUM(recorded_total) AS recorded_total,SUM(observed_games) AS observed_games,
  SUM(reconstructed_games) AS reconstructed_games
FROM player_season_recorded_totals
GROUP BY league_id,phase,official_counting,player_id,metric_id,definition_id;
CREATE VIEW team_career_recorded_totals AS
SELECT league_id,phase,official_counting,team_id,metric_id,definition_id,
  SUM(recorded_total) AS recorded_total,SUM(observed_games) AS observed_games,
  SUM(reconstructed_games) AS reconstructed_games
FROM team_season_recorded_totals
GROUP BY league_id,phase,official_counting,team_id,metric_id,definition_id;
-- Coverage-bounded totals: observed_games is NOT a complete-season denominator.
-- Rates need paired numerator/denominator coverage and compatible definitions.
