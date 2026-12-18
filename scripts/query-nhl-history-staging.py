#!/usr/bin/env python3
"""Read-only historical NHL query contract for staging, not a deployed service."""
import argparse,json,pathlib,sqlite3
from urllib.parse import quote
DEFAULT=pathlib.Path("nhl-first-twenty-query-staging/nhl-first-twenty.sqlite3")
def connect(path):
    p=path.resolve(strict=True)
    c=sqlite3.connect(p.as_uri()+"?mode=ro&immutable=1",uri=True)
    c.row_factory=sqlite3.Row
    c.execute("PRAGMA query_only=ON")
    return c
def rows(c,sql,params=()):
    return [dict(x) for x in c.execute(sql,params)]
def observation_rows(c,table,game_id,team_id=None,player_id=None,limit=100,offset=0):
    if table not in ("goalie_shot_observations","skater_extra_observations"):raise ValueError("Unknown observation type")
    if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone():return {"available":False,"rows":[]}
    filters=["game_id=?"];params=[game_id]
    if team_id is not None:filters.append("team_id=?");params.append(team_id)
    if player_id is not None:filters.append("player_id=?");params.append(player_id)
    result=rows(c,"SELECT team_id,player_id,metric,value,coverage_status FROM "+table+" WHERE "+" AND ".join(filters)+" ORDER BY team_id,player_id,metric LIMIT ? OFFSET ?",(*params,limit,offset))
    return {"available":True,"rows":result}
def ident(x):
    x=str(x)
    if not x.isascii() or not x.isdigit() or len(x)>20:raise ValueError("Invalid source identifier")
    return x
def query(c,op,**p):
    limit=max(1,min(100,int(p.get("limit",25))))
    offset=int(p.get("offset",0))
    if not 0<=offset<=100000:raise ValueError("Invalid offset")
    gt=int(p.get("gameType",2))
    if gt not in (2,3):raise ValueError("Choose regular season (2) or playoffs (3)")
    y=int(p.get("seasonStart",0))
    first,last=c.execute("SELECT MIN(season_start),MAX(season_start) FROM games").fetchone()
    if first is None or last is None:raise ValueError("No staged historical coverage")
    if y and not first<=y<=last:raise ValueError("Season outside staged coverage")
    if op=="search":
        kind=p.get("kind","player")
        if kind not in ("player","team"):raise ValueError("Invalid entity type")
        q=str(p.get("q","")).strip()
        if not q or len(q)>80:raise ValueError("Search must contain 1–80 characters")
        pattern="%"+q.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%"
        out=rows(c,"""SELECT entity_id,MIN(name) AS name,MIN(season_start) AS firstObservedSeason,MAX(season_start) AS lastObservedSeason FROM entity_names WHERE kind=? AND name LIKE ? ESCAPE '\\' COLLATE NOCASE GROUP BY entity_id ORDER BY name COLLATE NOCASE,entity_id LIMIT ? OFFSET ?""",(kind,pattern,limit,offset))
    elif op=="player":
        pid=ident(p["id"])
        out=rows(c,"""SELECT role,scope,season_start,team_id,metric,value,games_with_metric,coverage_status FROM observed_totals WHERE role IN ('skater','goalie') AND entity_id=? AND game_type=? AND scope IN ('season','observed-period','team-season','team-observed-period') AND (?=0 OR season_start=?) ORDER BY scope,season_start,team_id,role,metric LIMIT ? OFFSET ?""",(pid,gt,y,y,limit,offset))
    elif op=="team":
        tid=ident(p["id"])
        out=rows(c,"""SELECT * FROM games WHERE (home_team_id=? OR away_team_id=?) AND game_type=? AND (?=0 OR season_start=?) ORDER BY game_date,game_id LIMIT ? OFFSET ?""",(tid,tid,gt,y,y,limit,offset))
    elif op=="team-stats":
        tid=ident(p["id"])
        scope="season" if y else "observed-period"
        expected=c.execute("""SELECT COUNT(*) FROM games WHERE (home_team_id=? OR away_team_id=?) AND game_type=? AND (?=0 OR season_start=?) AND coverage_status='reconciled_scoring'""",(tid,tid,gt,y,y)).fetchone()[0]
        out=rows(c,"""SELECT metric,value,games_with_metric,coverage_status FROM observed_totals WHERE role='team' AND entity_id=? AND game_type=? AND scope=? AND season_start=? ORDER BY metric LIMIT ? OFFSET ?""",(tid,gt,scope,y,limit,offset))
        for item in out:
            item["eligibleSourceGames"]=expected
            item["missingMetricGames"]=max(0,expected-item["games_with_metric"])
            item["metricCoverageComplete"]=expected>0 and expected==item["games_with_metric"]
    elif op=="player-games":
        pid=ident(p["id"])
        tid=str(p.get("teamId",""))
        if tid:ident(tid)
        out=rows(c,"""SELECT DISTINCT g.game_id,g.game_date,g.season_start,g.game_type,g.home_team_id,g.away_team_id,g.home_score,g.away_score,f.role,f.team_id FROM game_facts f JOIN games g USING(game_id) WHERE f.entity_id=? AND f.role IN ('skater','goalie') AND g.game_type=? AND (?=0 OR g.season_start=?) AND (?='' OR f.team_id=?) ORDER BY g.game_date,g.game_id,f.role,f.team_id LIMIT ? OFFSET ?""",(pid,gt,y,y,tid,tid,limit,offset))
        for item in out:
            item["facts"]=rows(c,"SELECT metric,value,coverage_status FROM game_facts WHERE game_id=? AND role=? AND team_id=? AND entity_id=? ORDER BY metric",(item["game_id"],item["role"],item["team_id"],pid))
            item["specialTeams"]=rows(c,"SELECT metric,value,coverage_status FROM special_teams_observations WHERE game_id=? AND team_id=? AND player_id=? ORDER BY metric",(item["game_id"],item["team_id"],pid)) if item["role"]=="skater" else []
            item["goalieShots"]=observation_rows(c,"goalie_shot_observations",item["game_id"],item["team_id"],pid) if item["role"]=="goalie" else {"available":False,"rows":[]}
            item["skaterExtras"]=observation_rows(c,"skater_extra_observations",item["game_id"],item["team_id"],pid) if item["role"]=="skater" else {"available":False,"rows":[]}
    elif op=="game":
        gid=ident(p["id"])
        games=rows(c,"SELECT * FROM games WHERE game_id=?",(gid,))
        if not games:return {"operation":op,"coverage":"not-found","data":[]}
        out={"game":games[0],"facts":rows(c,"SELECT role,team_id,entity_id,metric,value,coverage_status FROM game_facts WHERE game_id=? ORDER BY team_id,role,entity_id,metric LIMIT ? OFFSET ?",(gid,limit,offset)),"specialTeams":rows(c,"SELECT team_id,player_id,metric,value,coverage_status FROM special_teams_observations WHERE game_id=? ORDER BY team_id,player_id,metric LIMIT ? OFFSET ?",(gid,limit,offset))}
        out["goalieShots"]=observation_rows(c,"goalie_shot_observations",gid,limit=limit,offset=offset)
        out["skaterExtras"]=observation_rows(c,"skater_extra_observations",gid,limit=limit,offset=offset)
    elif op=="leaders":
        metric=str(p.get("metric","goals"))
        role=p.get("role","skater")
        allowed={"skater":{"goals","assists","points","penaltyMinutes","gameWinningGoals","gamesPlayed"},"goalie":{"wins","shutouts","gamesStarted","gamesPlayed"},"team":{"goalsFor","wins","points"}}
        if metric not in allowed.get(role,set()):raise ValueError("Metric not supported for ranked observed totals")
        tid=str(p.get("teamId",""))
        if tid:
            ident(tid)
            if role=="team":raise ValueError("Team filter is for player leaders only")
        scope=("team-season" if y else "team-observed-period") if tid else ("season" if y else "observed-period")
        out=rows(c,"""SELECT entity_id,metric,value,games_with_metric,coverage_status FROM observed_totals WHERE role=? AND scope=? AND game_type=? AND season_start=? AND team_id=? AND metric=? ORDER BY value DESC,entity_id LIMIT ? OFFSET ?""",(role,scope,gt,y,tid,metric,limit,offset))
    else:raise ValueError("Unknown operation")
    return {"operation":op,"coverage":f"observed source reports, {first}–{last+1}; not complete careers","firstSeasonStart":first,"lastSeasonStart":last,"productionDeployed":False,"limit":limit,"offset":offset,"data":out}
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--db",type=pathlib.Path,default=DEFAULT);ap.add_argument("--self-test",action="store_true");ap.add_argument("--request",default='{"operation":"search","q":"Frank"}');a=ap.parse_args()
    with connect(a.db) as c:
        if not a.self_test:
            p=json.loads(a.request);op=p.pop("operation");print(json.dumps(query(c,op,**p),ensure_ascii=False));return
        player=query(c,"search",q="Frank")["data"][0]
        assert query(c,"player",id=player["entity_id"])["data"]
        team=query(c,"search",kind="team",q="Boston")["data"][0]
        games=query(c,"team",id=team["entity_id"])["data"];assert games
        box=query(c,"game",id=games[0]["game_id"])["data"];assert box["facts"]
        teamstats=query(c,"team-stats",id=team["entity_id"])["data"];assert teamstats and all(x["eligibleSourceGames"]>=x["games_with_metric"] for x in teamstats)
        logs=query(c,"player-games",id=player["entity_id"],limit=2)["data"];assert logs and len(logs)<=2 and all(x["facts"] for x in logs)
        nextlogs=query(c,"player-games",id=player["entity_id"],limit=2,offset=2)["data"];assert not {(x["game_id"],x["role"],x["team_id"]) for x in logs}&{(x["game_id"],x["role"],x["team_id"]) for x in nextlogs}
        assert all(x["team_id"]==logs[0]["team_id"] for x in query(c,"player-games",id=player["entity_id"],teamId=logs[0]["team_id"])["data"])

        forfeits=query(c,"game",id="1917020035")["data"];assert forfeits["game"]["coverage_status"]=="forfeit_not_played" and not forfeits["facts"]
        leaders=query(c,"leaders",limit=10)["data"];assert len(leaders)==10 and all(leaders[i]["value"]>=leaders[i+1]["value"] for i in range(9))
        assert query(c,"search",q="%' OR 1=1 --")["data"]==[]
        assert query(c,"search",q="Frank",limit=1000)["limit"]==100
        try:c.execute("DELETE FROM games");raise AssertionError("write unexpectedly succeeded")
        except sqlite3.OperationalError:pass
        for bad in [{"id":"1;DROP TABLE games"},{"id":"1","gameType":99},{"id":"1","seasonStart":1900}]:
            try:query(c,"player",**bad);raise AssertionError("bad request accepted")
            except ValueError:pass
        for table,key,role in (("goalie_shot_observations","goalieShots","goalie"),("skater_extra_observations","skaterExtras","skater")):
            exists=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()
            if not exists:
                assert box[key]=={"available":False,"rows":[]}
                continue
            sample=c.execute("SELECT game_id,team_id,player_id,metric,value,coverage_status FROM "+table+" ORDER BY game_id,team_id,player_id,metric LIMIT 1").fetchone()
            assert sample
            result=query(c,"game",id=sample["game_id"],limit=100)["data"][key]
            assert result["available"] and any(r["player_id"]==sample["player_id"] and r["metric"]==sample["metric"] and r["value"]==sample["value"] and r["coverage_status"]==sample["coverage_status"] for r in result["rows"])
            season=c.execute("SELECT season_start,game_type FROM games WHERE game_id=?",(sample["game_id"],)).fetchone()
            logs=query(c,"player-games",id=sample["player_id"],teamId=sample["team_id"],seasonStart=season[0],gameType=season[1],limit=100)["data"]
            match=next(x for x in logs if x["game_id"]==sample["game_id"] and x["role"]==role)
            assert match[key]["available"] and any(r["metric"]==sample["metric"] and r["coverage_status"]==sample["coverage_status"] for r in match[key]["rows"])
        print("NHL_OPTIONAL_OBSERVATION_QUERIES_OK",flush=True)
        print("NHL_STAGING_QUERY_CONTRACT",json.dumps({"sourceDatabaseRun":json.loads(c.execute("SELECT value FROM metadata WHERE key='sourceRun'").fetchone()[0]),"operations":["search","player","team","game","leaders","team-stats","player-games"],"testsPassed":["player search and totals","team search and history","box score retrieval","unplayed forfeit has no facts","leader ordering","literal search escaping","pagination cap","read-only database","invalid input rejection","team statistical coverage","player game log pagination and team filter"],"productionDeployed":False}),flush=True)
if __name__=="__main__":main()
