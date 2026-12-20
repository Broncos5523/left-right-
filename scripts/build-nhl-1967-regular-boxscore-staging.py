#!/usr/bin/env python3
"""Bounded single-game expansion-era acquisition with raw evidence and scoring audits."""
import collections,csv,gzip,hashlib,json,pathlib,time,urllib.request,urllib.robotparser,urllib.error
SRC=pathlib.Path("nhl-1967-game-staging")
PILOT=pathlib.Path("nhl-1967-boxscore-pilot")
OUT=pathlib.Path("nhl-1967-regular-boxscore-staging")
BASE="https://api-web.nhle.com"
UA="ManCaveSportsBookHistoryAudit/1.0"
MAX_REQUESTS=439
FIELDS={"skater":("goals","assists","points","pim","plusMinus","sog","powerPlayGoals","blockedShots","faceoffWinningPctg","giveaways","hits","shifts","takeaways"),"goalie":("goalsAgainst","saves","shotsAgainst","savePctg","pim","evenStrengthGoalsAgainst","evenStrengthShotsAgainst","powerPlayGoalsAgainst","powerPlayShotsAgainst","shorthandedGoalsAgainst","shorthandedShotsAgainst","toi","starter","decision")}
def number(v):return isinstance(v,(int,float)) and not isinstance(v,bool)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["teamSourceGames"]==444 and m["sourceRows"]==888
    games=collections.defaultdict(dict)
    for a in m["assets"]:
        if a["role"]!="team":continue
        b=(SRC/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
        for r in json.loads(b)["data"]:
            g=str(r["gameId"]);assert r["homeRoad"] not in games[g];games[g][r["homeRoad"]]=r
    assert len(games)==444 and all(set(t)=={"H","R"} for t in games.values())
    pm=json.loads((PILOT/"manifest.json").read_text())
    assert not pm["halted"] and len(pm["results"])==5 and all(a["status"]=="score_reconciled_boxscore_candidate" for a in pm["results"])
    cached={a["gameId"]:a for a in pm["results"]}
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
            if g in cached:
                a=cached[g];b=(PILOT/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            else:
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
            score_ok=str(d.get("id"))==g and str(d.get("season"))=="19671968" and d.get("gameType")==2 and all(str(d.get(k,{}).get("id"))==str(expected[side]["teamId"]) and d.get(k,{}).get("score")==expected[side]["goalsFor"] for k,side in (("homeTeam","H"),("awayTeam","R")))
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
    report={"sourceTeamRun":49002296668,"pilotRun":49006318290,"expectedRegularSeasonGames":444,"acquiredGames":len(assets),"requests":requests,"halted":halted,"reusedPilotGames":sum(a["reusedPilot"] for a in assets),"counts":dict(counts),"sourcePlayerIds":len(players),"fieldCoverage":{"|".join(k):v for k,v in sorted(field_counts.items())},"assets":assets,"productionPromotionAllowed":False,"policy":"Raw source observations only; roster listing does not prove participation, especially backup goalies. Numeric zeros not era-certified. Scoring agreement is not full factual verification. No postseason acquisition, no production deployment, no access restriction retries."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_1967_REGULAR_BOXSCORES",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
if __name__=="__main__":main()
