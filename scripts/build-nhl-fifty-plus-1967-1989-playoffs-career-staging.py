#!/usr/bin/env python3
"""Audit first fifty NHL seasons plus 1967 playoffs and stage coverage-qualified early career statistics."""
import collections,csv,gzip,hashlib,json,pathlib
SOURCES=[("nhl-inaugural-game-staging",4392,216),("nhl-1922-1926-game-staging",12821,554),("nhl-1927-1931-game-staging",30774,1137),("nhl-1932-1936-game-staging",34506,1106),("nhl-1937-1941-game-staging",30334,959),("nhl-1942-1946-game-staging",26405,859),("nhl-1947-1951-game-staging",36722,1072),("nhl-1952-1956-game-staging",39050,1130),("nhl-1957-1961-game-staging",40269,1133),("nhl-1962-1966-game-staging",40667,1139),("nhl-1967-playoff-game-staging",1461,40),("nhl-1968-index-playoffs-game-staging",2113,489),("nhl-1969-index-playoffs-game-staging",2180,490),("nhl-1970-1974-index-goalie-playoffs-game-staging",20283,3266),("nhl-1975-1979-index-goalie-playoffs-game-staging",24524,3929),("nhl-1980-1984-index-goalie-playoffs-game-staging",31131,4545),("nhl-1985-1989-index-goalie-playoffs-game-staging",34053,4609)]
OUT=pathlib.Path("nhl-fifty-plus-1967-1989-playoffs-career-staging")
FIELDS={"skater":("gamesPlayed","goals","assists","points","penaltyMinutes","gameWinningGoals"),"goalie":("gamesPlayed","gamesStarted","wins","losses","ties","goalsAgainst","shutouts","timeOnIce","goals"),"team":("gamesPlayed","goalsFor","goalsAgainst","wins","losses","ties","points")}
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    games=collections.defaultdict(lambda:collections.defaultdict(list));seen=set();issues=collections.Counter()
    quarantine=json.loads(pathlib.Path("nhl-1987-playoff-identity-quarantine/quarantined-records.json").read_text())
    assert len(quarantine)==36
    excluded=collections.Counter((x["sourceFile"],json.dumps(x["record"],sort_keys=True)) for x in quarantine)
    assert sum(excluded.values())==36
    reconciliation=json.loads(pathlib.Path("nhl-1987-playoff-side-reconciliation-staging/manifest.json").read_text())
    assert reconciliation["unresolved"]==36 and reconciliation["teamScoringMismatches"]==0 and reconciliation["teamScoringChecks"]==166
    excluded_summary=collections.Counter()
    for folder,expected,paired in SOURCES:
        src=pathlib.Path(folder);m=json.loads((src/"manifest.json").read_text())
        assert m["sourceRows"]==expected and m["reciprocalScoreGames"]==paired and not m["halted"]
        if folder=="nhl-1985-1989-index-goalie-playoffs-game-staging":
            assert m["issues"]=={"invalid_identity":36}
            bad=[r for r in m["reportCoverage"] if r["status"]!="complete_report"]
            assert len(bad)==1 and (bad[0]["season"],bad[0]["gameType"],bad[0]["role"],bad[0]["reportedRows"]-bad[0]["acquiredUniqueRows"])==(1987,3,"skater",36)
        else:
            assert all(r["status"]=="complete_report" for r in m["reportCoverage"])
        before=len(seen)
        for a in m["assets"]:
            if folder in ("nhl-1968-index-playoffs-game-staging","nhl-1969-index-playoffs-game-staging","nhl-1970-1974-index-goalie-playoffs-game-staging","nhl-1975-1979-index-goalie-playoffs-game-staging","nhl-1980-1984-index-goalie-playoffs-game-staging","nhl-1985-1989-index-goalie-playoffs-game-staging") and a["gameType"]!=3:continue
            p=src/a["file"];b=p.read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            rows=json.loads(b)["data"];assert len(rows)==a["rows"]
            for r in rows:
                role=a["role"];g=str(r["gameId"]);pid=str(r["teamId" if role=="team" else "playerId"])
                if folder=="nhl-1985-1989-index-goalie-playoffs-game-staging" and r.get("homeRoad") not in ("H","R"):
                    assert (a["season"],a["gameType"],role)==(1987,3,"skater")
                    q=(a["file"],json.dumps(r,sort_keys=True));assert excluded[q]>0;excluded[q]-=1
                    excluded_summary[g]+=1;continue
                key=(a["season"],a["gameType"],g,role,pid);assert key not in seen;seen.add(key)
                games[key[:3]][role].append(r)
        assert len(seen)-before=={"nhl-1968-index-playoffs-game-staging":1201,"nhl-1969-index-playoffs-game-staging":1268,"nhl-1970-1974-index-goalie-playoffs-game-staging":7618,"nhl-1975-1979-index-goalie-playoffs-game-staging":9353,"nhl-1980-1984-index-goalie-playoffs-game-staging":13684,"nhl-1985-1989-index-goalie-playoffs-game-staging":16409}.get(folder,expected)
    assert not sum(excluded.values()) and sum(excluded_summary.values())==36
    print("NHL_PLAYOFF_SOURCE_COUNTS",json.dumps({"rows":len(seen),"games":len(games),"newGames":sum(1985<=k[0]<=1989 for k in games),"orphanKeys":[{"key":k,"roles":{r:len(v) for r,v in roles.items()}} for k,roles in games.items() if len(roles.get("team",[]))!=2 and k[0]>=1985]}),flush=True)
    assert len(seen)==346934 and len(games)==10624
    orphan_key=(1987,3,"1987030999")
    orphan=games.pop(orphan_key)
    assert {role for role,records in orphan.items() if records}=={"goalie"} and len(orphan["goalie"])==2
    assert all(str(r["gameId"])==orphan_key[2] and r.get("homeRoad") in ("H","R") for r in orphan["goalie"])
    assert len(games)==10623
    (OUT/"unpaired-game-observations.json").write_text(json.dumps({"seasonStart":1987,"gameType":3,"gameId":orphan_key[2],"status":"unpaired_goalie_observations_excluded_pending_historical_verification","sourceRun":49035903706,"records":orphan["goalie"]},indent=2)+"\n")
    # Explicit historical corrections, not a general score-based side-swap rule.
    forfeits={"1917020035","1917020036"}
    corrected={"1922030111":{"home":"8","away":"36","homeScore":0,"awayScore":2,"date":"1923-03-07"},"1922030112":{"home":"36","away":"8","homeScore":1,"awayScore":2,"date":"1923-03-09"}}
    evidence=[]
    for key,roles in games.items():
        g=key[2]
        if g in forfeits:
            assert len(roles["team"])==2 and not roles["skater"] and not roles["goalie"]
            assert all(r.get("goalsFor") is None and r.get("goalsAgainst") is None for r in roles["team"])
            evidence.append({"gameId":g,"classification":"forfeit_not_played","reference":"https://www.foxsports.com/stories/nhl/the-most-famous-fire-in-hockey-history-the-day-the-montreal-arena-burned-down","originalTeamRows":roles["team"]})
        if g in corrected:
            c=corrected[g];original=[dict(r) for r in roles["team"]]
            assert len(original)==2 and {str(r["teamId"]) for r in original}=={c["home"],c["away"]}
            for r in roles["team"]:
                assert r["gameDate"]==c["date"]
                ishome=str(r["teamId"])==c["home"]
                assert r["goalsFor"]==(c["homeScore"] if ishome else c["awayScore"])
                assert r["goalsAgainst"]==(c["awayScore"] if ishome else c["homeScore"])
                expected="H" if ishome else "R"
                assert r["homeRoad"]!=expected
                r["homeRoad"]=expected
            evidence.append({"gameId":g,"classification":"team_report_home_road_corrected","originalTeamRows":original,"correctedTeamRows":roles["team"],"references":["https://www.hockey-reference.com/boxscores/192303070MTL.html","https://www.hockey-reference.com/playoffs/NHL_1923.html","https://en.wikipedia.org/wiki/1922%E2%80%9323_Ottawa_Senators_season","https://www.quanthockey.com/nhl/team-game-by-game/old-ottawa-senators-players-1922-23-game-by-game-playoff-stats.html"]})
    assert len(evidence)==4
    (OUT/"historical-corrections.json").write_text(json.dumps(evidence,indent=2)+"\n")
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
        status="forfeit_not_played" if key[2] in forfeits else "missing_or_conflicting_team_score" if not ok else "missing_player_inputs" if not allplayers else "player_points_identity_discrepancy" if not points_ok else "player_goal_total_discrepancy" if any(goals.get(side)!=teams[side]["goalsFor"] for side in ("H","R")) else "reconciled_scoring"
        if status=="reconciled_scoring":
            eligible.add(key);sideids[key]={s:str(r["teamId"]) for s,r in teams.items()}
        counts[status]+=1
        audit.append((*key,teams.get("H",{}).get("goalsFor"),teams.get("R",{}).get("goalsFor"),goals.get("H"),goals.get("R"),status))
    assert sum(1 for k in eligible if k[0]<=1966)==9305 and counts["forfeit_not_played"]==2,dict(counts)
    assert sum(counts.values())==10623
    assert sum(1 for k in eligible if 1980<=k[0]<=1984)==345,dict(counts)
    assert sum(1 for k in eligible if 1985<=k[0]<=1989)==409,dict(counts)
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
                        if role=="goalie" and metric=="goals" and not (isinstance(v,int) and not isinstance(v,bool) and v>0):continue
                        if not isinstance(v,(int,float)) or isinstance(v,bool):continue
                        if metric!="timeOnIce" and (v<0 or int(v)!=v):
                            issues["invalid_numeric_field"]+=1;continue
                        facts[role]+=1
                        scopes=[("season",y,""),("observed-period",0,"")] if role=="team" else [("season",y,""),("observed-period",0,""),("team-season",y,t),("team-observed-period",0,t)]
                        for scope,sy,team in scopes:
                            z=totals[(typ,role,scope,sy,team,p,metric)];z[0]+=v;z[1]+=1
                        yield(y,typ,g,role,t,p,metric,v,"source_observed_goalie_goal_scoring_reconciled" if role=="goalie" and metric=="goals" else "source-observed-scoring-reconciled")
    special_coverage=collections.Counter()
    def special_rows():
        for key in sorted(eligible):
            y,typ,g=key
            for r in games[key]["skater"]:
                t=sideids[key][r["homeRoad"]];p=str(r["playerId"])
                for metric in ("ppGoals","shGoals"):
                    v=r.get(metric)
                    status="missing_or_unrecorded"
                    if isinstance(v,int) and not isinstance(v,bool) and 0<=v<=r["goals"]:
                        status="source_reported_era_review_pending"
                        yield (y,typ,g,t,p,metric,v,status)
                    elif v is not None:
                        status="invalid_source_value"
                    special_coverage[(y,typ,metric,status)]+=1
    write("special-teams-observations.csv.gz",["seasonStart","gameType","gameId","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],special_rows())
    write("special-teams-coverage.csv.gz",["seasonStart","gameType","metric","coverageStatus","playerGameRows"],((*k,v) for k,v in sorted(special_coverage.items())))
    goalie_coverage=collections.Counter()
    def goalie_observations():
        for key in sorted(eligible):
            y,typ,g=key
            for r in games[key]["goalie"]:
                t=sideids[key][r["homeRoad"]];p=str(r["playerId"])
                sv,sa,ga=(r.get(k) for k in ("saves","shotsAgainst","goalsAgainst"))
                valid=lambda v:isinstance(v,int) and not isinstance(v,bool) and v>=0
                paired=all(valid(v) for v in (sv,sa,ga))
                for metric in ("saves","shotsAgainst"):
                    v=r.get(metric)
                    if v is None:status="missing_or_unrecorded"
                    elif not valid(v):status="invalid_source_value"
                    elif paired and sv+ga!=sa:status="source_pair_conflict"
                    elif paired:status="source_pair_agrees_era_review_pending"
                    else:status="source_reported_unpaired_era_review_pending"
                    goalie_coverage[(y,typ,metric,status)]+=1
                    if valid(v):yield (y,typ,g,t,p,metric,v,status)
    write("goalie-shot-observations.csv.gz",["seasonStart","gameType","gameId","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],goalie_observations())
    write("goalie-shot-coverage.csv.gz",["seasonStart","gameType","metric","coverageStatus","playerGameRows"],((*k,v) for k,v in sorted(goalie_coverage.items())))
    skater_extra_coverage=collections.Counter()
    def skater_extra_observations():
        for key in sorted(eligible):
            y,typ,g=key
            for r in games[key]["skater"]:
                t=sideids[key][r["homeRoad"]];p=str(r["playerId"])
                for metric in ("shots","plusMinus"):
                    v=r.get(metric)
                    valid=isinstance(v,int) and not isinstance(v,bool) and (metric=="plusMinus" or v>=0)
                    if v is None:status="missing_or_unrecorded"
                    elif not valid:status="invalid_source_value"
                    elif metric=="shots" and v<r["goals"]:status="source_goals_shots_conflict"
                    else:status="source_reported_era_review_pending"
                    skater_extra_coverage[(y,typ,metric,status)]+=1
                    if valid:yield(y,typ,g,t,p,metric,v,status)
    write("skater-extra-observations.csv.gz",["seasonStart","gameType","gameId","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],skater_extra_observations())
    write("skater-extra-coverage.csv.gz",["seasonStart","gameType","metric","coverageStatus","playerGameRows"],((*k,v) for k,v in sorted(skater_extra_coverage.items())))
    write("game-facts.csv.gz",["seasonStart","gameType","gameId","role","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],factrows())
    write("observed-totals.csv.gz",["gameType","role","scope","seasonStart","sourceTeamId","sourceEntityId","metric","observedTotal","sourceGamesWithMetric","coverageStatus"],((*k,*v,"positive_source_observation_only_not_complete_career" if k[1]=="goalie" and k[-1]=="goals" else "1917-1990-partial-source-period-1967-1989-playoffs-only") for k,v in sorted(totals.items())))
    report={"sourceRuns":[48932239556,48976329533,48976843481,48987982506,48995701758,48996614447,48997621472,48998554927,48999880000,49001036863,49008112265,49008993377,49021295125,49022356604,49026402949,49034598664,49035903706,49039314439,49039439801],"quarantinedPlayerRows":36,"unpairedGoalieRows":2,"unpairedGameKeys":1,"quarantinedRowsByGame":dict(excluded_summary),"gapAuditRun":48977162756,"documentedForfeits":2,"documentedTeamSideCorrections":2,"sourceGames":len(games),"scoringStatusCounts":dict(counts),"reconciledGames":len(eligible),"playerIds":len(people),"teamIds":len(teams),"gameFacts":sum(facts.values()),"factsByRole":dict(facts),"aggregateRows":len(totals),"issues":dict(issues),"specialTeamsCoverage":{"|".join(map(str,k)):v for k,v in sorted(special_coverage.items())},"specialTeamsObservedFields":sum(v for k,v in special_coverage.items() if k[-1]=="source_reported_era_review_pending"),"goalieShotObservationStatus":{status:sum(v for k,v in goalie_coverage.items() if k[-1]==status) for status in sorted({k[-1] for k in goalie_coverage})},"skaterExtraObservationStatus":{"|".join((metric,status)):sum(v for k,v in skater_extra_coverage.items() if k[-2:]==(metric,status)) for metric,status in sorted({k[-2:] for k in skater_extra_coverage})},"coverageNote":"1967–68 through 1989–90 postseason only; 1987–88 has 36 unresolved player rows excluded; those regular seasons are not included in this artifact.","productionPromotionAllowed":False,"policy":"Two documented unplayed forfeits excluded from player calculations; two 1923 team report side labels corrected against historical venues, dates, team IDs and scores, original data preserved. Only games with paired reciprocal scores, skater goal/assist/point identity and total skater+goalie goals matching each team. Source game and player IDs, season type preserved. No unavailable shots, save rates, plus/minus or special-teams data inferred. Totals for observed period, not complete careers; source numeric values not independently era-certified. 36 explicitly quarantined source records and two goalie rows from one game key without team reports excluded; playoff player coverage remains partial despite matching scoring. No production or global count addition until reviewed."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_FIFTY_PLUS_1967_1989_PLAYOFFS",json.dumps(report),flush=True)
if __name__=="__main__":main()
