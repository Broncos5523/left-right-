-- Man Cave Sports Book canonical historical box-score schema v1.
-- Common PostgreSQL / DuckDB SQL subset. Application-generated stable TEXT IDs.
-- Sources remain separate until an identity mapping is explicitly accepted.
CREATE TABLE leagues (
  league_id VARCHAR PRIMARY KEY, ecosystem VARCHAR NOT NULL, name VARCHAR NOT NULL
);
CREATE TABLE seasons (
  season_id VARCHAR PRIMARY KEY, league_id VARCHAR NOT NULL REFERENCES leagues(league_id),
  start_year INTEGER NOT NULL, end_year INTEGER NOT NULL, label VARCHAR NOT NULL,
  UNIQUE(league_id,start_year,end_year), CHECK(end_year>=start_year)
);
CREATE TABLE sources (
  source_id VARCHAR PRIMARY KEY, name VARCHAR NOT NULL, url VARCHAR NOT NULL,
  license_name VARCHAR, attribution VARCHAR, upstream_terms VARCHAR,
  use_status VARCHAR NOT NULL CHECK(use_status IN ('approved','restricted','unreviewed'))
);
CREATE TABLE source_releases (
  release_id VARCHAR PRIMARY KEY, source_id VARCHAR NOT NULL REFERENCES sources(source_id),
  version_label VARCHAR, retrieved_at TIMESTAMP, content_sha256 VARCHAR, url VARCHAR NOT NULL
);
CREATE TABLE teams (
  team_id VARCHAR PRIMARY KEY, league_id VARCHAR NOT NULL REFERENCES leagues(league_id),
  name VARCHAR NOT NULL, franchise_id VARCHAR
);
CREATE TABLE team_aliases (
  alias_id VARCHAR PRIMARY KEY, team_id VARCHAR NOT NULL REFERENCES teams(team_id),
  source_id VARCHAR NOT NULL REFERENCES sources(source_id), source_team_id VARCHAR NOT NULL,
  valid_from INTEGER NOT NULL, valid_through INTEGER NOT NULL, source_label VARCHAR,
  CHECK(valid_through>=valid_from), UNIQUE(source_id,source_team_id,valid_from)
);
CREATE TABLE players (
  player_id VARCHAR PRIMARY KEY, display_name VARCHAR NOT NULL, birth_date DATE
);
CREATE TABLE player_aliases (
  source_id VARCHAR NOT NULL REFERENCES sources(source_id), source_player_id VARCHAR NOT NULL,
  player_id VARCHAR NOT NULL REFERENCES players(player_id),
  match_method VARCHAR NOT NULL, evidence VARCHAR NOT NULL,
  PRIMARY KEY(source_id,source_player_id)
);
CREATE TABLE games (
  game_id VARCHAR PRIMARY KEY, season_id VARCHAR NOT NULL REFERENCES seasons(season_id),
  game_date DATE, phase VARCHAR NOT NULL CHECK(phase IN ('regular','postseason','preseason','exhibition','allstar','unknown')),
  status VARCHAR NOT NULL CHECK(status IN ('scheduled','final','cancelled','unknown')),
  venue VARCHAR, attendance INTEGER CHECK(attendance>=0), official_counting BOOLEAN NOT NULL,
  identity_status VARCHAR NOT NULL CHECK(identity_status IN ('source_only','verified'))
);
CREATE TABLE game_teams (
  game_id VARCHAR NOT NULL REFERENCES games(game_id), team_id VARCHAR NOT NULL REFERENCES teams(team_id),
  side VARCHAR NOT NULL CHECK(side IN ('home','away','unknown')),
  score INTEGER CHECK(score>=0), PRIMARY KEY(game_id,team_id)
);
CREATE TABLE game_aliases (
  source_id VARCHAR NOT NULL REFERENCES sources(source_id), source_game_id VARCHAR NOT NULL,
  game_id VARCHAR NOT NULL REFERENCES games(game_id), match_method VARCHAR NOT NULL,
  evidence VARCHAR NOT NULL, PRIMARY KEY(source_id,source_game_id)
);
CREATE TABLE raw_boxscores (
  raw_id VARCHAR PRIMARY KEY, release_id VARCHAR NOT NULL REFERENCES source_releases(release_id),
  game_id VARCHAR NOT NULL REFERENCES games(game_id), source_game_id VARCHAR NOT NULL,
  kind VARCHAR NOT NULL CHECK(kind IN ('result','team_box','player_box','play_by_play','lineup','scoring','other')),
  locator VARCHAR NOT NULL, payload_sha256 VARCHAR, retrieved_at TIMESTAMP,
  UNIQUE(release_id,source_game_id,kind,locator)
);
CREATE TABLE metrics (
  metric_id VARCHAR PRIMARY KEY, ecosystem VARCHAR NOT NULL, label VARCHAR NOT NULL,
  unit VARCHAR NOT NULL, aggregation VARCHAR NOT NULL CHECK(aggregation IN ('sum','max','min','ratio','none')),
  numerator_metric_id VARCHAR, denominator_metric_id VARCHAR,
  CHECK(aggregation<>'ratio' OR (numerator_metric_id IS NOT NULL AND denominator_metric_id IS NOT NULL))
);
CREATE TABLE era_stat_coverage (
  league_id VARCHAR NOT NULL REFERENCES leagues(league_id), metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id),
  scope VARCHAR NOT NULL CHECK(scope IN ('player','team')), start_year INTEGER NOT NULL, end_year INTEGER NOT NULL,
  tracking_status VARCHAR NOT NULL CHECK(tracking_status IN ('tracked','not_tracked','partial','unknown')),
  evidence VARCHAR NOT NULL, CHECK(end_year>=start_year), PRIMARY KEY(league_id,metric_id,scope,start_year)
);
CREATE TABLE player_participation (
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL, player_id VARCHAR NOT NULL REFERENCES players(player_id),
  participation VARCHAR NOT NULL CHECK(participation IN ('played','did_not_play','dressed','unknown')),
  PRIMARY KEY(game_id,team_id,player_id), FOREIGN KEY(game_id,team_id) REFERENCES game_teams(game_id,team_id)
);
CREATE TABLE game_coverage (
  game_id VARCHAR NOT NULL REFERENCES games(game_id), release_id VARCHAR NOT NULL REFERENCES source_releases(release_id),
  kind VARCHAR NOT NULL CHECK(kind IN ('result','team_box','player_box','play_by_play','lineup','scoring')),
  coverage_status VARCHAR NOT NULL CHECK(coverage_status IN ('complete','partial','missing','not_recorded','unknown')),
  evidence VARCHAR NOT NULL, PRIMARY KEY(game_id,release_id,kind)
);
-- Observations are never silently merged. A NULL missing value is not a zero.
-- segment_key permits source-defined stints; whole-game rows use 'game'.
CREATE TABLE player_game_stats (
  observation_id VARCHAR PRIMARY KEY, raw_id VARCHAR NOT NULL REFERENCES raw_boxscores(raw_id),
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL, player_id VARCHAR NOT NULL,
  metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id), segment_key VARCHAR NOT NULL,
  value_kind VARCHAR NOT NULL CHECK(value_kind IN ('reported','official','lower','upper','derived','unknown')),
  value DECIMAL(24,8), availability VARCHAR NOT NULL CHECK(availability IN ('observed','missing','not_tracked','conflicting','not_applicable')),
  CHECK((availability='observed' AND value IS NOT NULL) OR (availability<>'observed' AND value IS NULL)),
  FOREIGN KEY(game_id,team_id,player_id) REFERENCES player_participation(game_id,team_id,player_id),
  UNIQUE(raw_id,game_id,team_id,player_id,metric_id,segment_key,value_kind)
);
CREATE TABLE team_game_stats (
  observation_id VARCHAR PRIMARY KEY, raw_id VARCHAR NOT NULL REFERENCES raw_boxscores(raw_id),
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL, metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id),
  segment_key VARCHAR NOT NULL, value_kind VARCHAR NOT NULL CHECK(value_kind IN ('reported','official','lower','upper','derived','unknown')),
  value DECIMAL(24,8), availability VARCHAR NOT NULL CHECK(availability IN ('observed','missing','not_tracked','conflicting','not_applicable')),
  CHECK((availability='observed' AND value IS NOT NULL) OR (availability<>'observed' AND value IS NULL)),
  FOREIGN KEY(game_id,team_id) REFERENCES game_teams(game_id,team_id),
  UNIQUE(raw_id,game_id,team_id,metric_id,segment_key,value_kind)
);
-- Explicit selected observation per game/player/team/metric; no implicit priority.
-- Application validates selected observation matches key, is whole-game and observed,
-- and comes from a source approved for the intended display/use.
CREATE TABLE player_stat_selection (
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL, player_id VARCHAR NOT NULL,
  metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id), observation_id VARCHAR NOT NULL UNIQUE REFERENCES player_game_stats(observation_id),
  decision VARCHAR NOT NULL, PRIMARY KEY(game_id,team_id,player_id,metric_id),
  FOREIGN KEY(game_id,team_id,player_id) REFERENCES player_participation(game_id,team_id,player_id)
);
CREATE TABLE team_stat_selection (
  game_id VARCHAR NOT NULL, team_id VARCHAR NOT NULL, metric_id VARCHAR NOT NULL REFERENCES metrics(metric_id),
  observation_id VARCHAR NOT NULL UNIQUE REFERENCES team_game_stats(observation_id),
  decision VARCHAR NOT NULL, PRIMARY KEY(game_id,team_id,metric_id),
  FOREIGN KEY(game_id,team_id) REFERENCES game_teams(game_id,team_id)
);
CREATE VIEW selected_player_stats AS
SELECT p.game_id,p.team_id,p.player_id,p.metric_id,p.value,p.raw_id
FROM player_game_stats p JOIN player_stat_selection s
ON p.observation_id=s.observation_id AND p.game_id=s.game_id AND p.team_id=s.team_id AND p.player_id=s.player_id AND p.metric_id=s.metric_id
JOIN raw_boxscores r ON r.raw_id=p.raw_id AND r.game_id=p.game_id AND r.kind='player_box'
JOIN source_releases sr ON sr.release_id=r.release_id
JOIN sources so ON so.source_id=sr.source_id
WHERE p.availability='observed' AND p.segment_key='game' AND p.value_kind IN ('reported','official','derived') AND so.use_status='approved';
CREATE VIEW selected_team_stats AS
SELECT p.game_id,p.team_id,p.metric_id,p.value,p.raw_id
FROM team_game_stats p JOIN team_stat_selection s
ON p.observation_id=s.observation_id AND p.game_id=s.game_id AND p.team_id=s.team_id AND p.metric_id=s.metric_id
JOIN raw_boxscores r ON r.raw_id=p.raw_id AND r.game_id=p.game_id AND r.kind='team_box'
JOIN source_releases sr ON sr.release_id=r.release_id
JOIN sources so ON so.source_id=sr.source_id
WHERE p.availability='observed' AND p.segment_key='game' AND p.value_kind IN ('reported','official','derived') AND so.use_status='approved';
CREATE VIEW player_season_counting_totals AS
SELECT g.season_id,g.phase,p.player_id,p.metric_id,SUM(p.value) AS recorded_total,
COUNT(DISTINCT p.game_id) AS observed_games
FROM selected_player_stats p JOIN games g ON g.game_id=p.game_id
JOIN metrics m ON m.metric_id=p.metric_id
WHERE g.status='final' AND g.official_counting AND m.aggregation='sum'
GROUP BY g.season_id,g.phase,p.player_id,p.metric_id;
-- recorded_total is a coverage-bounded result, never an official complete career claim.
