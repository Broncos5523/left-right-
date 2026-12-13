#!/usr/bin/env python3
"""Bounded single-game expansion-era acquisition with raw evidence and scoring audits."""
import argparse,collections,csv,gzip,hashlib,json,pathlib,time,urllib.request,urllib.robotparser,urllib.error
SRC=pathlib.Path("nhl-1985-1989-index-goalie-playoffs-game-staging")
OUT=None
YEAR=None
BASE="https://api-web.nhle.com"
UA="ManCaveSportsBookHistoryAudit/1.0"
MAX_REQUESTS=840
FIELDS={"skater":("goals","assists","points","pim","plusMinus","sog","powerPlayGoals","blockedShots","faceoffWinningPctg","giveaways","hits","shifts","takeaways"),"goalie":("goalsAgainst","saves","shotsAgainst","savePctg","pim","evenStrengthGoalsAgainst","evenStrengthShotsAgainst","powerPlayGoalsAgainst","powerPlayShotsAgainst","shorthandedGoalsAgainst","shorthandedShotsAgainst","toi","starter","decision")}
def number(v):return isinstance(v,(int,float)) and not isinstance(v,bool)
def main():
    global YEAR,OUT
    p=argparse.ArgumentParser();p.add_argument('season',type=int,choices=range(1985,1990));YEAR=p.parse_args().season
    OUT=pathlib.Path(f'nhl-{YEAR}-regular-boxscore-staging')
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["requestedSeasons"]==[1985,1989] and not m["halted"]
    regular=[a for a in m["reportCoverage"] if a["gameType"]==2]
    assert len(m["reportCoverage"])==25 and len(regular)==10
    assert all(a["status"]=="complete_report" and a["reportedRows"]==a["acquiredUniqueRows"] for a in regular)
    assert {(a["season"],a["role"]) for a in regular}=={(y,role) for y in range(1985,1990) for role in ("team","goalie")}
    bad=[a for a in m["reportCoverage"] if a["status"]!="complete_report" or a["reportedRows"]!=a["acquiredUniqueRows"]]
    assert m["issues"]=={"invalid_identity":36} and len(bad)==1
    assert (bad[0]["season"],bad[0]["gameType"],bad[0]["role"],bad[0]["reportedRows"]-bad[0]["acquiredUniqueRows"])==(1987,3,"skater",36)
    assert m["teamSourceGames"]==m["reciprocalScoreGames"]
    matches=[a for a in m["reportCoverage"] if a["season"]==YEAR and a["gameType"]==2 and a["role"]=="team"]
    assert len(matches)==1 and matches[0]["reportedRows"]==1680 and matches[0]["acquiredUniqueRows"]==1680
    games=collections.defaultdict(dict)
    for a in m["assets"]:
        if a["role"]!="team" or a["gameType"]!=2 or a["season"]!=YEAR:continue
        b=(SRC/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
        for r in json.loads(b)["data"]:
            g=str(r["gameId"]);assert r["homeRoad"] not in games[g];games[g][r["homeRoad"]]=r
    assert len(games)==840 and all(set(t)=={"H","R"} for t in games.values())
    cached={}
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE+"/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    requests=0;halted=False;assets=[];audit=[];counts=collections.Counter();field_counts=collections.Counter();players=set()
    with gzip.open(OUT/"player-observations.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["gameId","teamId","role","playerId","name","metric","sourceValue","coverageStatus"])
        for g in sorted(games):
            expected=games[g];url=BASE+"/v1/gamecenter/"+g+"/boxscore"
            if requests>=MAX_REQUESTS or not robot.can_fetch(UA,url):
                halted=True;counts["budget_or_robots_stop"]+=1;break
            requests+=1
            try:
                with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"application/json"}),timeout=45) as r:b=r.read(8_000_001)
                assert len(b)<=8_000_000
            except urllib.error.HTTPError as e:
                counts["http_"+str(e.code)]+=1;halted=True;break
            except Exception as e:
                counts[type(e).__name__]+=1;halted=True;break
            time.sleep(1.5)
            try:d=json.loads(b)
            except Exception:
                counts["invalid_json"]+=1;halted=True;break
            name=g+".json";(OUT/name).write_bytes(b)
            assets.append({"gameId":g,"file":name,"sha256":hashlib.sha256(b).hexdigest(),"url":url,"reusedPilot":g in cached})
            score_ok=str(d.get("id"))==g and str(d.get("season"))==f"{YEAR}{YEAR+1}" and d.get("gameType")==2 and all(str(d.get(k,{}).get("id"))==str(expected[side]["teamId"]) and d.get(k,{}).get("score")==expected[side]["goalsFor"] for k,side in (("homeTeam","H"),("awayTeam","R")))
            p=d.get("playerByGameStats") or {};game_rows=[];seen=set();side_totals={};valid=score_ok
            for k,side in (("homeTeam","H"),("awayTeam","R")):
                t=p.get(k) or {};sk=(t.get("forwards") or [])+(t.get("defense") or []);go=t.get("goalies") or []
                tid=str(expected[side]["teamId"])
                valid=valid and bool(sk) and bool(go)
                goals=0
                for role,rs in (("skater",sk),("goalie",go)):
                    for r in rs:
                        pid=str(r.get("playerId") or "")
                        if not pid.isdigit() or pid in seen:valid=False;continue
                        seen.add(pid)
                        if role=="skater":
                            if not all(isinstance(r.get(m),int) and not isinstance(r.get(m),bool) and r[m]>=0 for m in ("goals","assists","points")):valid=False
                            else:
                                goals+=r["goals"];valid=valid and r["goals"]+r["assists"]==r["points"]
                        nm=r.get("name","");nm=nm.get("default","") if isinstance(nm,dict) else str(nm)
                        game_rows.append((role,tid,pid,nm,r))
                side_totals[side]=goals
                valid=valid and goals==expected[side]["goalsFor"]
            status="score_reconciled_boxscore_candidate" if valid else "unresolved_boxscore"
            counts[status]+=1
            audit.append((g,status,expected["H"]["goalsFor"],expected["R"]["goalsFor"],side_totals.get("H"),side_totals.get("R"),len(game_rows)))
            if not valid:continue
            for role,tid,pid,nm,r in game_rows:
                counts[role+"_roster_rows"]+=1;players.add(pid)
                for metric in FIELDS[role]:
                    v=r.get(metric)
                    if v is None or v=="":state="missing_or_unrecorded"
                    elif isinstance(v,bool):state="source_boolean_participation_not_certified"
                    elif number(v):state="source_numeric_era_review_pending"
                    elif isinstance(v,str):state="source_text_participation_not_certified"
                    else:state="unsupported_value"
                    field_counts[(role,metric,state)]+=1
                    if state not in ("missing_or_unrecorded","unsupported_value"):
                        w.writerow((g,tid,role,pid,nm,metric,json.dumps(v,ensure_ascii=False),state))
    with gzip.open(OUT/"game-audit.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["gameId","coverageStatus","homeScore","awayScore","homeSkaterGoals","awaySkaterGoals","rosterRows"]);w.writerows(audit)
    report={"sourceTeamRun":49035903706,"pilotRun":None,"expectedRegularSeasonGames":840,"acquiredGames":len(assets),"requests":requests,"halted":halted,"reusedPilotGames":sum(a["reusedPilot"] for a in assets),"counts":dict(counts),"sourcePlayerIds":len(players),"fieldCoverage":{"|".join(k):v for k,v in sorted(field_counts.items())},"assets":assets,"productionPromotionAllowed":False,"policy":"Raw source observations only; roster listing does not prove participation, especially backup goalies. Numeric zeros not era-certified. Scoring agreement is not full factual verification. No postseason acquisition, no production deployment, no access restriction retries."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print(f"NHL_{YEAR}_REGULAR_BOXSCORES",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
if __name__=="__main__":main()
