#!/usr/bin/env python3
"""Package score-reconciled early NHL history into a portable, indexed staging SQLite database."""
import collections,csv,gzip,hashlib,json,pathlib,sqlite3
SRC=pathlib.Path("nhl-first-thirty-five-career-staging")
OUT=pathlib.Path("nhl-first-thirty-five-query-staging")
SOURCES=("nhl-inaugural-game-staging","nhl-1922-1926-game-staging","nhl-1927-1931-game-staging","nhl-1932-1936-game-staging","nhl-1937-1941-game-staging","nhl-1942-1946-game-staging","nhl-1947-1951-game-staging")
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["sourceGames"]==5905 and m["reconciledGames"]==5903 and m["gameFacts"]==1091244 and m["aggregateRows"]==118526
    corrections=json.loads((SRC/"historical-corrections.json").read_text())
    swaps={r["gameId"]:r["correctedTeamRows"] for r in corrections if r["classification"]=="team_report_home_road_corrected"}
    assert len(swaps)==2
    audits={r["gameId"]:r for r in read(SRC/"scoring-audit.csv.gz")}
    assert len(audits)==5905
    names=set();teams=collections.defaultdict(list)
    for folder in SOURCES:
        base=pathlib.Path(folder);meta=json.loads((base/"manifest.json").read_text())
        for a in meta["assets"]:
            b=(base/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            for r in json.loads(b)["data"]:
                role=a["role"];g=str(r["gameId"]);assert g in audits
                if role=="team":
                    t=str(r["teamId"]);name=r.get("teamFullName")
                    teams[g].append(r)
                    kind="team";p=t
                else:
                    kind="player";p=str(r["playerId"]);name=r.get("skaterFullName" if role=="skater" else "goalieFullName")
                if name:names.add((kind,p,str(name),int(a["season"])))
    teams.update(swaps)
    db=OUT/"nhl-first-thirty-five.sqlite3"
    if db.exists():db.unlink()
    con=sqlite3.connect(db);con.execute("PRAGMA foreign_keys=ON")
    con.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE entity_names(kind TEXT NOT NULL,entity_id TEXT NOT NULL,name TEXT NOT NULL,season_start INTEGER NOT NULL,PRIMARY KEY(kind,entity_id,name,season_start));
    CREATE INDEX name_search ON entity_names(kind,name COLLATE NOCASE);
    CREATE TABLE games(game_id TEXT PRIMARY KEY,season_start INTEGER NOT NULL,game_type INTEGER NOT NULL,game_date TEXT NOT NULL,home_team_id TEXT NOT NULL,away_team_id TEXT NOT NULL,home_score INTEGER,away_score INTEGER,coverage_status TEXT NOT NULL);
    CREATE INDEX games_home ON games(home_team_id,season_start,game_date);
    CREATE INDEX games_away ON games(away_team_id,season_start,game_date);
    CREATE TABLE game_facts(game_id TEXT NOT NULL REFERENCES games(game_id),role TEXT NOT NULL,team_id TEXT NOT NULL,entity_id TEXT NOT NULL,metric TEXT NOT NULL,value NUMERIC NOT NULL,coverage_status TEXT NOT NULL,PRIMARY KEY(game_id,role,team_id,entity_id,metric));
    CREATE INDEX facts_player ON game_facts(role,entity_id,metric,game_id);
    CREATE INDEX facts_team ON game_facts(team_id,metric,game_id);
    CREATE TABLE observed_totals(game_type INTEGER NOT NULL,role TEXT NOT NULL,scope TEXT NOT NULL,season_start INTEGER NOT NULL,team_id TEXT NOT NULL,entity_id TEXT NOT NULL,metric TEXT NOT NULL,value NUMERIC NOT NULL,games_with_metric INTEGER NOT NULL,coverage_status TEXT NOT NULL,PRIMARY KEY(game_type,role,scope,season_start,team_id,entity_id,metric));
    CREATE INDEX total_entity ON observed_totals(role,entity_id,scope,season_start,game_type);
    CREATE INDEX total_leaders ON observed_totals(game_type,role,scope,season_start,team_id,metric,value DESC);
    CREATE TABLE corrections(game_id TEXT PRIMARY KEY REFERENCES games(game_id),evidence_json TEXT NOT NULL);
    """)
    con.executemany("INSERT INTO entity_names VALUES(?,?,?,?)",sorted(names))
    for g,r in sorted(audits.items()):
        rs=teams[g];side={t["homeRoad"]:t for t in rs};assert len(rs)==2 and set(side)=={"H","R"}
        h,v=side["H"],side["R"];assert h["gameDate"]==v["gameDate"]
        assert (r["homeScore"],r["awayScore"])==tuple("" if z.get("goalsFor") is None else str(z["goalsFor"]) for z in (h,v))
        con.execute("INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?)",(g,int(r["seasonStart"]),int(r["gameType"]),h["gameDate"],str(h["teamId"]),str(v["teamId"]),h.get("goalsFor"),v.get("goalsFor"),r["coverageStatus"]))
    con.executemany("INSERT INTO corrections VALUES(?,?)",((r["gameId"],json.dumps(r,ensure_ascii=False)) for r in corrections))
    con.executemany("INSERT INTO game_facts VALUES(?,?,?,?,?,?,?)",((r["gameId"],r["role"],r["sourceTeamId"],r["sourceEntityId"],r["metric"],r["value"],r["coverageStatus"]) for r in read(SRC/"game-facts.csv.gz")))
    con.executemany("INSERT INTO observed_totals VALUES(?,?,?,?,?,?,?,?,?,?)",((int(r["gameType"]),r["role"],r["scope"],int(r["seasonStart"]),r["sourceTeamId"],r["sourceEntityId"],r["metric"],r["observedTotal"],int(r["sourceGamesWithMetric"]),r["coverageStatus"]) for r in read(SRC/"observed-totals.csv.gz")))
    con.executescript("""
    CREATE TABLE special_teams_observations(game_id TEXT NOT NULL REFERENCES games(game_id),team_id TEXT NOT NULL,player_id TEXT NOT NULL,metric TEXT NOT NULL CHECK(metric IN ('ppGoals','shGoals')),value INTEGER NOT NULL CHECK(value>=0),coverage_status TEXT NOT NULL,PRIMARY KEY(game_id,team_id,player_id,metric));
    CREATE INDEX special_player ON special_teams_observations(player_id,metric,game_id);
    CREATE INDEX special_team ON special_teams_observations(team_id,metric,game_id);
    CREATE TABLE special_teams_coverage(season_start INTEGER NOT NULL,game_type INTEGER NOT NULL,metric TEXT NOT NULL,coverage_status TEXT NOT NULL,player_game_rows INTEGER NOT NULL,PRIMARY KEY(season_start,game_type,metric,coverage_status));
    """)
    con.executemany("INSERT INTO special_teams_observations VALUES(?,?,?,?,?,?)",((r["gameId"],r["sourceTeamId"],r["sourceEntityId"],r["metric"],int(r["value"]),r["coverageStatus"]) for r in read(SRC/"special-teams-observations.csv.gz")))
    con.executemany("INSERT INTO special_teams_coverage VALUES(?,?,?,?,?)",((int(r["seasonStart"]),int(r["gameType"]),r["metric"],r["coverageStatus"],int(r["playerGameRows"])) for r in read(SRC/"special-teams-coverage.csv.gz")))
    assert con.execute("SELECT COUNT(*) FROM special_teams_observations").fetchone()[0]==211606
    assert con.execute("SELECT COUNT(*) FROM special_teams_observations s JOIN games g USING(game_id) WHERE g.season_start<1933").fetchone()[0]==0
    assert con.execute("SELECT COUNT(*) FROM special_teams_observations s LEFT JOIN game_facts f ON s.game_id=f.game_id AND s.team_id=f.team_id AND s.player_id=f.entity_id AND f.role='skater' AND f.metric='goals' WHERE f.value IS NULL OR s.value>f.value").fetchone()[0]==0
    assert con.execute("SELECT SUM(player_game_rows) FROM special_teams_coverage WHERE coverage_status='source_reported_era_review_pending'").fetchone()[0]==211606
    con.executemany("INSERT INTO metadata VALUES(?,?)",[("sourceRun","48998549852"),("sourceManifest",json.dumps(m)),("productionPromotionAllowed","false"),("coverage","1917–18 through 1951–52 observed source reports; incomplete historical metric availability")])
    counts={t:con.execute("SELECT COUNT(*) FROM "+t).fetchone()[0] for t in ("games","entity_names","game_facts","observed_totals","corrections","special_teams_observations","special_teams_coverage")}
    assert counts["games"]==5905 and counts["game_facts"]==1091244 and counts["observed_totals"]==118526 and counts["corrections"]==4
    assert con.execute("SELECT COUNT(*) FROM games WHERE coverage_status='reconciled_scoring'").fetchone()[0]==5903
    assert con.execute("SELECT COUNT(*) FROM game_facts f JOIN games g USING(game_id) WHERE g.coverage_status='forfeit_not_played'").fetchone()[0]==0
    # Verify every recorded team goal total equals its game's recorded score and its player scoring sum.
    checks=con.execute("""SELECT g.game_id,g.home_score,g.away_score,
      SUM(CASE WHEN f.team_id=g.home_team_id THEN f.value ELSE 0 END),
      SUM(CASE WHEN f.team_id=g.away_team_id THEN f.value ELSE 0 END)
      FROM games g JOIN game_facts f USING(game_id)
      WHERE f.role='skater' AND f.metric='goals'
      GROUP BY g.game_id""").fetchall()
    assert len(checks)==5903 and all(h==hp and a==ap for _,h,a,hp,ap in checks)
    assert con.execute("PRAGMA integrity_check").fetchone()==("ok",)
    assert not con.execute("PRAGMA foreign_key_check").fetchall()
    # Exercise controller-style parameterized search, box score, team-history and leader queries.
    sample=con.execute("SELECT entity_id,name FROM entity_names WHERE kind='player' AND name LIKE ? ORDER BY name LIMIT 1",("Frank%",)).fetchone()
    assert sample
    pid,name=sample
    season_rows=con.execute("SELECT season_start,metric,value FROM observed_totals WHERE entity_id=? AND role IN ('skater','goalie') AND scope='season' ORDER BY season_start,metric",(pid,)).fetchall()
    assert season_rows
    game=con.execute("SELECT game_id,home_team_id FROM games WHERE coverage_status='reconciled_scoring' ORDER BY game_date,game_id LIMIT 1").fetchone()
    assert con.execute("SELECT COUNT(*) FROM game_facts WHERE game_id=?",(game[0],)).fetchone()[0]>0
    assert con.execute("SELECT COUNT(*) FROM games WHERE home_team_id=? OR away_team_id=?",(game[1],game[1])).fetchone()[0]>0
    leaders=con.execute("SELECT entity_id,value FROM observed_totals WHERE game_type=2 AND role='skater' AND scope='observed-period' AND metric='goals' ORDER BY value DESC,entity_id LIMIT 10").fetchall()
    assert len(leaders)==10
    con.commit();con.close()
    report={"sourceRun":48998549852,"tables":counts,"integrityCheck":"ok","foreignKeyCheck":"ok","gameScoringChecks":len(checks),"queryTests":["player-name search","player season totals","game box score","team history","observed-period goals leaders","special-teams observation and missing-era coverage checks"],"databaseBytes":db.stat().st_size,"sha256":hashlib.sha256(db.read_bytes()).hexdigest(),"productionPromotionAllowed":False,"policy":"Portable private staging database, not deployed and not a complete historical encyclopedia. Source rights and metric availability review required. Original corrections retained; no invented historical statistics."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_FIRST_THIRTY_FIVE_QUERY_DB",json.dumps(report),flush=True)
if __name__=="__main__":main()
