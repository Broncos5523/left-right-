#!/usr/bin/env python3
"""Audit first-decade NHL game scoring and stage coverage-qualified early career statistics."""
import collections,csv,gzip,hashlib,json,pathlib
SOURCES=[("nhl-inaugural-game-staging",4392,216),("nhl-1922-1926-game-staging",12821,554)]
OUT=pathlib.Path("nhl-first-decade-career-staging")
FIELDS={"skater":("gamesPlayed","goals","assists","points","penaltyMinutes","gameWinningGoals"),"goalie":("gamesPlayed","gamesStarted","wins","losses","ties","goalsAgainst","shutouts","timeOnIce"),"team":("gamesPlayed","goalsFor","goalsAgainst","wins","losses","ties","points")}
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    games=collections.defaultdict(lambda:collections.defaultdict(list));seen=set();issues=collections.Counter()
    for folder,expected,paired in SOURCES:
        src=pathlib.Path(folder);m=json.loads((src/"manifest.json").read_text())
        assert m["sourceRows"]==expected and m["reciprocalScoreGames"]==paired and not m["halted"]
        assert all(r["status"]=="complete_report" for r in m["reportCoverage"])
        before=len(seen)
        for a in m["assets"]:
            p=src/a["file"];b=p.read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            rows=json.loads(b)["data"];assert len(rows)==a["rows"]
            for r in rows:
                role=a["role"];g=str(r["gameId"]);pid=str(r["teamId" if role=="team" else "playerId"])
                key=(a["season"],a["gameType"],g,role,pid);assert key not in seen;seen.add(key)
                games[key[:3]][role].append(r)
        assert len(seen)-before==expected
    assert len(seen)==17213 and len(games)==772
    eligible=set();audit=[];sideids={};counts=collections.Counter()
    for key,roles in sorted(games.items()):
        teams={r["homeRoad"]:r for r in roles["team"]}
        ok=len(roles["team"])==2 and set(teams)=={"H","R"} and all(isinstance(r.get(k),int) for r in teams.values() for k in ("goalsFor","goalsAgainst"))
        if ok:ok=teams["H"]["goalsFor"]==teams["R"]["goalsAgainst"] and teams["R"]["goalsFor"]==teams["H"]["goalsAgainst"]
        goals={};points_ok=True;allplayers=True
        for side in ("H","R"):
            sk=[r for r in roles["skater"] if r["homeRoad"]==side]
            go=[r for r in roles["goalie"] if r["homeRoad"]==side]
            valid=bool(sk) and bool(go) and all(isinstance(r.get("goals"),int) for r in sk+go)
            if valid:goals[side]=sum(r["goals"] for r in sk+go)
            else:allplayers=False
            for r in sk:
                if not all(isinstance(r.get(k),int) for k in ("goals","assists","points")) or r["goals"]+r["assists"]!=r["points"]:points_ok=False
        status="missing_or_conflicting_team_score" if not ok else "missing_player_inputs" if not allplayers else "player_points_identity_discrepancy" if not points_ok else "player_goal_total_discrepancy" if any(goals.get(side)!=teams[side]["goalsFor"] for side in ("H","R")) else "reconciled_scoring"
        if status=="reconciled_scoring":
            eligible.add(key);sideids[key]={s:str(r["teamId"]) for s,r in teams.items()}
        counts[status]+=1
        audit.append((*key,teams.get("H",{}).get("goalsFor"),teams.get("R",{}).get("goalsFor"),goals.get("H"),goals.get("R"),status))
    write("scoring-audit.csv.gz",["seasonStart","gameType","gameId","homeScore","awayScore","homePlayerGoals","awayPlayerGoals","coverageStatus"],audit)
    totals=collections.defaultdict(lambda:[0,0]);facts=collections.Counter();people=set();teams=set()
    def factrows():
        for key in sorted(eligible):
            y,typ,g=key
            for role,rs in sorted(games[key].items()):
                for r in rs:
                    t=sideids[key][r["homeRoad"]];p=str(r["teamId" if role=="team" else "playerId"])
                    teams.add(t)
                    if role!="team":people.add(p)
                    for metric in FIELDS[role]:
                        v=r.get(metric)
                        if not isinstance(v,(int,float)) or isinstance(v,bool):continue
                        if metric!="timeOnIce" and (v<0 or int(v)!=v):
                            issues["invalid_numeric_field"]+=1;continue
                        facts[role]+=1
                        scopes=[("season",y,""),("observed-period",0,"")] if role=="team" else [("season",y,""),("observed-period",0,""),("team-season",y,t),("team-observed-period",0,t)]
                        for scope,sy,team in scopes:
                            z=totals[(typ,role,scope,sy,team,p,metric)];z[0]+=v;z[1]+=1
                        yield(y,typ,g,role,t,p,metric,v,"source-observed-scoring-reconciled")
    write("game-facts.csv.gz",["seasonStart","gameType","gameId","role","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],factrows())
    write("observed-totals.csv.gz",["gameType","role","scope","seasonStart","sourceTeamId","sourceEntityId","metric","observedTotal","sourceGamesWithMetric","coverageStatus"],((*k,*v,"1917-1927-partial-source-period") for k,v in sorted(totals.items())))
    report={"sourceRuns":[48932239556,48976329533],"sourceGames":len(games),"scoringStatusCounts":dict(counts),"reconciledGames":len(eligible),"playerIds":len(people),"teamIds":len(teams),"gameFacts":sum(facts.values()),"factsByRole":dict(facts),"aggregateRows":len(totals),"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Only games with paired reciprocal scores, skater goal/assist/point identity and total skater+goalie goals matching each team. Source game and player IDs, season type preserved. No unavailable shots, save rates, plus/minus or special-teams data inferred. Totals for observed period, not complete careers; source numeric values not independently era-certified. No production or global count addition until reviewed."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_FIRST_DECADE_CAREER",json.dumps(report),flush=True)
if __name__=="__main__":main()
