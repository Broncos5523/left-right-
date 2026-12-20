#!/usr/bin/env python3
"""Build a searchable staging index from validated consolidated NHL core facts."""
import collections,csv,gzip,hashlib,json,pathlib,sqlite3
SRC=pathlib.Path("nhl-consolidated-through-1976-regular-1989-playoffs-goalie-goal-staging")
BASE=pathlib.Path("nhl-first-fifty-query-staging")
POST=pathlib.Path("nhl-fifty-plus-1967-1989-playoffs-career-staging")
REPORTS=("nhl-1967-game-staging","nhl-1967-playoff-game-staging","nhl-1968-index-playoffs-game-staging","nhl-1969-index-playoffs-game-staging","nhl-1970-1974-index-goalie-playoffs-game-staging","nhl-1975-1979-index-goalie-playoffs-game-staging","nhl-1980-1984-index-goalie-playoffs-game-staging","nhl-1985-1989-index-goalie-playoffs-game-staging")
OUT=pathlib.Path("nhl-consolidated-1976-regular-1989-query-staging")
def manifest(p):return json.loads((pathlib.Path(p)/"manifest.json").read_text())
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def main():
    OUT.mkdir(exist_ok=True)
    m=manifest(SRC)
    assert m["playedGames"]==16477 and m["coreFacts"]==3091370
    coverage={(r["seasonStart"],r["gameType"]):r["games"] for r in m["seasonGameTypeCoverage"]}
    assert all((y,2) in coverage and (y,3) in coverage for y in range(1967,1977))
    assert all((y,2) not in coverage and (y,3) in coverage for y in range(1977,1990))
    old=sqlite3.connect(str(BASE/"nhl-first-fifty.sqlite3"));old.row_factory=sqlite3.Row
    assert old.execute("SELECT COUNT(*) FROM games").fetchone()[0]==9307
    db=OUT/"nhl-consolidated.sqlite3"
    if db.exists():db.unlink()
    con=sqlite3.connect(db);con.execute("PRAGMA foreign_keys=ON")
    for table in ("metadata","entity_names","games","game_facts","observed_totals","corrections"):
        sql=old.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()[0]
        con.execute(sql)
    con.executemany("INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?)",old.execute("SELECT * FROM games"))
    con.executemany("INSERT INTO entity_names VALUES(?,?,?,?)",old.execute("SELECT * FROM entity_names"))
    con.executemany("INSERT INTO corrections VALUES(?,?)",old.execute("SELECT * FROM corrections"))
    old.close()
    teams=collections.defaultdict(dict);names=set()
    for folder in REPORTS:
        p=pathlib.Path(folder);meta=manifest(p)
        for a in meta["assets"]:
            y,typ,role=a["season"],a["gameType"],a["role"]
            if (y,typ) not in coverage:continue
            b=(p/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            for r in json.loads(b)["data"]:
                g=str(r["gameId"])
                if role=="team":
                    t=str(r["teamId"]);side=r["homeRoad"];assert side not in teams[g];teams[g][side]=(y,typ,r)
                    if r.get("teamFullName"):names.add(("team",t,r["teamFullName"],y))
                else:
                    if r.get("homeRoad") not in ("H","R") or g=="1987030999":
                        assert folder=="nhl-1985-1989-index-goalie-playoffs-game-staging";continue
                    name=r.get("skaterFullName" if role=="skater" else "goalieFullName")
                    if name:names.add(("player",str(r["playerId"]),name,y))
    for y in range(1967,1977):
        p=pathlib.Path(f"nhl-{y}-regular-boxscore-staging")
        for r in read(p/"player-observations.csv.gz"):
            if r["name"]:names.add(("player",r["playerId"],r["name"],y))
    assert len(teams)==7172
    for g,sides in sorted(teams.items()):
        assert set(sides)=={"H","R"}
        y,typ,h=sides["H"];ay,atyp,a=sides["R"]
        assert (y,typ)==(ay,atyp) and h["gameDate"]==a["gameDate"]
        assert h["goalsFor"]==a["goalsAgainst"] and a["goalsFor"]==h["goalsAgainst"]
        con.execute("INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?)",(g,y,typ,h["gameDate"],str(h["teamId"]),str(a["teamId"]),h["goalsFor"],a["goalsFor"],"reconciled_scoring"))
    con.executemany("INSERT OR IGNORE INTO entity_names VALUES(?,?,?,?)",sorted(names))
    con.executemany("INSERT INTO game_facts VALUES(?,?,?,?,?,?,?)",((r["gameId"],r["role"],r["sourceTeamId"],r["sourceEntityId"],r["metric"],r["value"],r["coverageStatus"]) for r in read(SRC/"game-facts.csv.gz")))
    con.executemany("INSERT INTO observed_totals VALUES(?,?,?,?,?,?,?,?,?,?)",((r["gameType"],r["role"],r["scope"],r["seasonStart"],r["sourceTeamId"],r["sourceEntityId"],r["metric"],r["observedTotal"],r["sourceGamesWithMetric"],r["coverageStatus"]) for r in read(SRC/"observed-totals.csv.gz")))
    assert con.execute("SELECT value FROM game_facts WHERE game_id=? AND role=? AND entity_id=? AND metric=?",("1988030135","goalie","8447775","goals")).fetchone()==(1,)
    con.executescript("""
    CREATE INDEX name_search ON entity_names(kind,name COLLATE NOCASE);
    CREATE INDEX games_home ON games(home_team_id,season_start,game_date);
    CREATE INDEX games_away ON games(away_team_id,season_start,game_date);
    CREATE INDEX facts_player ON game_facts(role,entity_id,metric,game_id);
    CREATE INDEX facts_team ON game_facts(team_id,metric,game_id);
    CREATE INDEX total_entity ON observed_totals(role,entity_id,scope,season_start,game_type);
    CREATE INDEX total_leaders ON observed_totals(game_type,role,scope,season_start,team_id,metric,value DESC);
    CREATE TABLE season_game_type_coverage(season_start INTEGER,game_type INTEGER,played_games INTEGER,PRIMARY KEY(season_start,game_type));
    CREATE TABLE metric_coverage(season_start INTEGER,game_type INTEGER,role TEXT,metric TEXT,coverage_status TEXT,fact_rows INTEGER,PRIMARY KEY(season_start,game_type,role,metric,coverage_status));
    """)
    con.executemany("INSERT INTO season_game_type_coverage VALUES(?,?,?)",((y,t,v) for (y,t),v in sorted(coverage.items())))
    con.executemany("INSERT INTO metric_coverage VALUES(?,?,?,?,?,?)",((r["seasonStart"],r["gameType"],r["role"],r["metric"],r["coverageStatus"],r["factRows"]) for r in read(SRC/"metric-coverage.csv.gz")))
    checks=con.execute("""SELECT g.game_id,g.home_score,g.away_score,
    SUM(CASE WHEN f.team_id=g.home_team_id THEN f.value ELSE 0 END),
    SUM(CASE WHEN f.team_id=g.away_team_id THEN f.value ELSE 0 END)
    FROM games g JOIN game_facts f USING(game_id)
    WHERE f.role IN ('skater','goalie') AND f.metric='goals' GROUP BY g.game_id""").fetchall()
    mismatches=[{"gameId":g,"homeScore":h,"awayScore":a,"observedHomeGoals":hp,"observedAwayGoals":ap} for g,h,a,hp,ap in checks if h!=hp or a!=ap]
    print("NHL_QUERY_SCORING_AUDIT",json.dumps({"checked":len(checks),"mismatches":mismatches[:30],"mismatchCount":len(mismatches)}),flush=True)
    assert len(checks)==16477 and not mismatches
    assert con.execute("SELECT COUNT(*) FROM games").fetchone()[0]==16479
    assert con.execute("SELECT COUNT(*) FROM game_facts").fetchone()[0]==m["coreFacts"]
    assert con.execute("SELECT COUNT(*) FROM observed_totals").fetchone()[0]==m["aggregateRows"]
    assert con.execute("SELECT COUNT(*) FROM games WHERE coverage_status='forfeit_not_played'").fetchone()[0]==2
    assert con.execute("SELECT COUNT(*) FROM game_facts f JOIN games g USING(game_id) WHERE g.season_start>=1967 AND g.game_type=2 AND f.role='skater' AND f.metric='gamesPlayed'").fetchone()[0]==0
    assert con.execute("PRAGMA integrity_check").fetchone()==("ok",)
    assert not con.execute("PRAGMA foreign_key_check").fetchall()
    # This is a core-only query index; preserve optional observation artifacts separately.
    con.executemany("INSERT INTO metadata VALUES(?,?)",[("coverage","Regular seasons through 1976–77 and playoffs through 1989–90; 38 unresolved source rows excluded; incomplete historical metric availability"),("sourceManifest",json.dumps(m)),("goalieGoalCorrection",json.dumps(m["goalieGoalCorrection"])),("productionPromotionAllowed","false"),("optionalObservations","Separate source artifacts; not part of this core index")])
    sample=con.execute("SELECT entity_id FROM entity_names WHERE kind='player' AND season_start=1976 LIMIT 1").fetchone();assert sample
    assert con.execute("SELECT COUNT(*) FROM observed_totals WHERE entity_id=? AND scope='season' AND season_start=1976",(sample[0],)).fetchone()[0]>0
    assert con.execute("SELECT COUNT(*) FROM observed_totals WHERE game_type=3 AND season_start=1989 AND scope='season' AND metric='goals'").fetchone()[0]>0
    counts={t:con.execute("SELECT COUNT(*) FROM "+t).fetchone()[0] for t in ("games","entity_names","game_facts","observed_totals","corrections","season_game_type_coverage","metric_coverage")}
    con.commit();con.close()
    h=hashlib.sha256()
    with db.open("rb") as f:
        for b in iter(lambda:f.read(1048576),b""):h.update(b)
    report={"tables":counts,"integrityCheck":"ok","foreignKeyCheck":"ok","scoringChecks":len(checks),"databaseBytes":db.stat().st_size,"sha256":h.hexdigest(),"productionPromotionAllowed":False,"optionalObservations":"Separate artifacts; core index only"}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_CONSOLIDATED_QUERY",json.dumps(report),flush=True)
if __name__=="__main__":main()
